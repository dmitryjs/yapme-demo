// node --test tests/ai.test.mjs. Local fixtures only, no live provider calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {readFileSync} from 'node:fs';

// Exercise the exact signing rules with a throwaway Telegram key in memory.
const {publicKey, privateKey} = generateKeyPairSync('ed25519');
const spki = publicKey.export({format:'der',type:'spki'}).toString('hex');
const telegram = readFileSync(new URL('../lib/telegram.mjs',import.meta.url),'utf8')
  .replace(/302a300506032b6570032100[\da-f]{64}/,spki);
const moduleURL = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const ai = readFileSync(new URL('../api/ai.mjs',import.meta.url),'utf8')
  .replace('../lib/telegram.mjs',moduleURL(telegram));
const {default:handler} = await import(moduleURL(ai));
const bot = '999888777';
function launch(id) {
  const params = new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id})});
  const payload = bot+':WebAppData\n'+[...params.entries()].map(([k,v])=>k+'='+v).join('\n');
  params.append('signature',sign(null,Buffer.from(payload),privateKey).toString('base64url'));
  return params.toString();
}
async function call(action, data={}, initData=launch(101)) {
  const response = {
    setHeader(name,value) { assert.equal(name,'Cache-Control'); assert.match(value,/no-store/); },
    status(code){this.code=code;return this;},
    json(body){this.data=body;},
  };
  await handler({method:'POST',headers:{'content-type':'application/json'},body:{initData,action,...data}},response);
  return response;
}
const stats = {low:.2,mid:.4,high:.73,neutrals:.4,saturation:.23,redGreen:1,blueGreen:1,
  deepShadows:0,brightHighlights:0};
const grade = {warmth:.02,contrast:0,exposure:.13,saturation:.02};

test('Telegram verification, pilot access and explicit model configuration',async t=>{
  const orig = process.env;
  t.after(()=>{process.env=orig;});
  process.env={TELEGRAM_BOT_ID:bot};
  const fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('Network disabled');});
  assert.equal((await call('status',{},'invalid')).code,401);
  assert.deepEqual((await call('status')).data,{asr:false,grade:false,plan:false});
  assert.equal((await call('grade',{stats})).code,403);
  process.env.POLZA_API_KEY='fixture';
  assert.equal((await call('grade',{stats})).code,403);
  process.env.PILOT_TELEGRAM_IDS='101';
  assert.equal((await call('grade',{stats},launch(102))).code,403);
  assert.deepEqual((await call('status')).data,{asr:true,grade:true,plan:true});
  process.env.POLZA_ASR_MODEL='';
  assert.equal((await call('status')).data.asr,false);
  process.env.POLZA_DAILY_CALLS='0';
  assert.equal((await call('grade',{stats})).code,403);
  assert.equal(fetch.mock.callCount(),0);
});

test('Local-only video, bounded provider data, validated output, attempt quota',async t=>{
  const orig=process.env;
  t.after(()=>{process.env=orig;});
  process.env={TELEGRAM_BOT_ID:bot,POLZA_API_KEY:'fixture',PILOT_TELEGRAM_IDS:'101',POLZA_DAILY_CALLS:'5'};
  let result;
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    calls.push({url,body:JSON.parse(options.body),key:options.headers.Authorization});
    if (result==='error') throw Error('private upstream details');
    return Response.json(url.endsWith('transcriptions')? result:
      {choices:[{message:{content:JSON.stringify(result)}}]});
  });
  assert.equal((await call('asr',{duration:2,audio:'https://example.test/actual.mp3'})).code,400);
  const bytes=Buffer.alloc(58*144);
  for (let i=0;i<bytes.length;i+=144) bytes.writeUInt32BE(0xfff348c4,i);
  const speech={duration:2,audio:bytes.toString('base64')};
  assert.equal((await call('asr',{...speech,duration:4})).code,400);
  assert.equal((await call('plan',{style:'malicious',cues:['Привет']})).code,400);
  assert.equal((await call('grade',{stats:{...stats,high:2}})).code,400);
  assert.equal(calls.length,0);
  result={words:[{text:'YAPme',start:.3,end:.7,logprob:-.1},{type:'spacing'}]};
  const output=await call('asr',{...speech,user:'private',projectId:'private',video:'secret'});
  assert.equal(output.data.words.length,1);
  assert.equal(output.data.words[0].text,'YAPme');
  assert.equal(calls[0].body.file,'data:audio/mp3;base64,'+speech.audio);
  assert.equal(calls[0].key,'Bearer fixture');
  assert.equal(calls[0].url,'https://polza.ai/api/v1/audio/transcriptions');
  assert.doesNotMatch(JSON.stringify(calls[0].body),/private|signature|secret/);
  assert.equal((await call('asr',speech)).code,429);
  result=grade;
  const color=await call('grade',{stats:{...stats,face:12,extra:'private'}});
  assert.deepEqual(color.data.adjustments,grade);
  assert.deepEqual(JSON.parse(calls[1].body.messages[1].content),stats);
  result={...grade,exposure:1};
  assert.equal((await call('grade',{stats:{...stats,low:.18}})).code,502);
  result={fact:[0],question:[],reaction:[],point:[],direction:{memes:0,textColor:'#aa11bb'}};
  const edit = await call('plan',{style:'facts',cues:['Факт'],brief:'Не добавляй мемы'});
  assert.equal(edit.data.scores[0].fact,1);
  assert.equal(edit.data.direction.memes,0);
  result='error';
  const failed=await call('plan',{style:'facts',cues:['Повтор']});
  assert.equal(failed.code,502);
  assert.doesNotMatch(JSON.stringify(failed.data),/private|upstream|fixture|signature/);
  assert.equal((await call('plan',{style:'facts',cues:['Ещё один']})).code,429);
  assert.equal(calls.length,5);
});

test('Solo Max by default, explicit server-side tiers, no client upgrade', async t=>{
  const orig=process.env;
  t.after(()=>{process.env=orig;});
  process.env={TELEGRAM_BOT_ID:bot,POLZA_API_KEY:'fixture',PILOT_TELEGRAM_IDS:'201',
    POLZA_TIERS_JSON:'{"102":"plus","103":"max","104":"unknown"}'};
  const seen=[];
  t.mock.method(globalThis,'fetch',async (_url,opts)=>{
    seen.push(JSON.parse(opts.body).model);
    return Response.json({choices:[{message:{content:JSON.stringify(grade)}}]});
  });
  const run=id=>call('grade',{stats,tier:'max',model:'untrusted',uid:201},launch(id));
  assert.equal((await run(102)).code,403);
  assert.equal((await run(201)).code,200);
  process.env.POLZA_MODE='tiers';
  assert.equal((await run(102)).code,200);
  process.env.POLZA_MAX_GRADE_MODEL='openai/custom-test';
  assert.equal((await run(103)).code,200);
  assert.equal((await run(104)).code,403);
  process.env.POLZA_TIERS_JSON='{';
  assert.equal((await run(102)).code,403);
  assert.deepEqual(seen,['openai/gpt-6.3-astra','google/gemini-3.8-flash','openai/custom-test']);
});

test('Plan selector is opt-in and follows server tier configuration',async t=>{
  const orig=process.env;
  t.after(()=>{process.env=orig;});
  process.env={TELEGRAM_BOT_ID:bot,POLZA_API_KEY:'fixture',POLZA_MODE:'tiers',
    POLZA_TIERS_JSON:'{"302":"plus","303":"max"}'};
  const noCalls=t.mock.method(globalThis,'fetch',async()=>{throw Error('Network disabled');});
  const plus='google/gemini-3.8-flash', max='openai/gpt-6.3-astra';
  const base={asr:true,grade:true,plan:true};
  const status=async id=>(await call('status',{includePlanModels:true,tier:'max',planModels:['injected']},launch(id))).data;
  assert.deepEqual((await call('status',{},launch(303))).data,base);
  assert.deepEqual(await status(301),{asr:false,grade:false,plan:false,planModels:[]});
  assert.deepEqual(await status(302),{...base,planModels:[plus]});
  assert.deepEqual(await status(303),{...base,planModels:[max,plus],maxPlanModel:max});
  process.env.POLZA_PLAN_MODEL='openai/legacy';
  assert.deepEqual(await status(302),{...base,planModels:[plus]});
  assert.deepEqual(await status(303),{...base,planModels:['openai/legacy',plus],maxPlanModel:'openai/legacy'});
  process.env.POLZA_MAX_PLAN_MODEL=plus;
  assert.deepEqual(await status(303),{...base,planModels:[plus]});
  process.env.POLZA_PLUS_PLAN_MODEL='google/custom';
  assert.deepEqual(await status(302),{...base,planModels:['google/custom']});
  assert.deepEqual(await status(303),{...base,planModels:[plus,'google/custom'],maxPlanModel:plus});
  process.env.POLZA_MAX_PLAN_MODEL='';
  assert.deepEqual(await status(303),{...base,plan:false,planModels:[]});
  process.env.POLZA_API_KEY='';
  assert.deepEqual(await status(302),{asr:false,grade:false,plan:false,planModels:[]});
  assert.equal(noCalls.mock.callCount(),0);
});

test('Model, brief and user isolate plan revisions, exact cached retries do not charge',async t=>{
  const orig=process.env;
  t.after(()=>{process.env=orig;});
  process.env={TELEGRAM_BOT_ID:bot,POLZA_API_KEY:'fixture',POLZA_MODE:'tiers',POLZA_DAILY_CALLS:'3',
    POLZA_TIERS_JSON:'{"402":"plus","403":"max","404":"plus"}'};
  const plus='google/gemini-3.8-flash', max='openai/gpt-6.3-astra';
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    const payload=JSON.parse(options.body);
    calls.push({model:payload.model,brief:JSON.parse(payload.messages[1].content).brief});
    const result={fact:[0],question:[],reaction:[],point:[0],direction:{textColor:'#ffffff',facts:true}};
    const content='\x60\x60\x60json\n'+JSON.stringify(result)+'\n\x60\x60\x60';
    return Response.json({choices:[{message:{content}}]});
  });
  const plan=(id,model,brief='Белые буквы')=>call('plan',{style:'facts',cues:['Привет'],brief,tier:'max',
    ...(model===undefined?{}:{model})},launch(id));
  assert.equal((await plan(401,plus)).code,403);
  assert.equal((await plan(402,max)).code,403);
  for (const model of ['unknown/model','',null,[plus],{model:plus},'__proto__',plus+' '])
    assert.equal((await plan(403,model)).code,403);
  assert.equal(calls.length,0);
  const automatic=await plan(403);
  assert.equal(automatic.data.model,max);
  assert.equal(automatic.data.scores[0].point,1);
  assert.equal(automatic.data.scores[0].fact,1);
  assert.deepEqual((await plan(403,max)).data,automatic.data);
  assert.equal((await plan(403,plus)).data.model,plus);
  assert.equal((await plan(403,plus,'Синие буквы')).code,200);
  assert.equal((await plan(403,plus,'Золотые буквы')).code,429);
  assert.equal((await plan(403,plus,'Синие буквы')).code,200);
  assert.equal((await plan(402,plus)).code,200);
  assert.equal((await plan(404)).code,200);
  assert.deepEqual(calls,[
    {model:max,brief:'Белые буквы'},{model:plus,brief:'Белые буквы'},
    {model:plus,brief:'Синие буквы'},{model:plus,brief:'Белые буквы'},{model:plus,brief:'Белые буквы'},
  ]);
  process.env.POLZA_TIERS_JSON='{"403":"plus"}';
  assert.equal((await plan(403,max)).code,403);
});
