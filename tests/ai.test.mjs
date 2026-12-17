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
  .replace('../lib/telegram.mjs',moduleURL(telegram))
  .replace('../lib/ai-jobs.mjs',new URL('../lib/ai-jobs.mjs',import.meta.url).href)
  .replace('../lib/polza-stream.mjs',new URL('../lib/polza-stream.mjs',import.meta.url).href)
  .replace('../lib/assembly.mjs',new URL('../lib/assembly.mjs',import.meta.url).href)
  .replace('../lib/editorial.mjs',new URL('../lib/editorial.mjs',import.meta.url).href)
  .replace('../lib/director.mjs',new URL('../lib/director.mjs',import.meta.url).href)
  .replace('../lib/public-media.mjs',new URL('../lib/public-media.mjs',import.meta.url).href);
const {default:handler} = await import(moduleURL(ai));
const bot = '999888777';
function launch(id,age=0) {
  const params = new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)-age),user:JSON.stringify({id})});
  const payload = bot+':WebAppData\n'+[...params.entries()].map(([k,v])=>k+'='+v).join('\n');
  params.append('signature',sign(null,Buffer.from(payload),privateKey).toString('base64url'));
  return params.toString();
}
async function call(action, data={}, initData=launch(101),headers={},serve=handler) {
  const response = {
    setHeader(name,value) { assert.equal(name,'Cache-Control'); assert.match(value,/no-store/); },
    status(code){this.code=code;return this;},
    json(body){this.data=body;},
  };
  await serve({method:'POST',headers:{'content-type':'application/json',...headers},body:{initData,action,...data}},response);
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
  assert.deepEqual((await call('asr',speech)).data,output.data);
  assert.equal(calls.length,1);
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

// Synthetic 16×16 red JPEG with APP0 + encoder comment, no user media.
const jpg = Buffer.from('/9j/4AAQSkZJRgABAgAAAQABAAD//gAQTGF2YzYxLjE5LjEwMQD/2wBDAAgEBAQEBAUFBQUFBQYGBgYGBgYGBgYGBgYHBwcICAgHBwcGBgcHCAgICAkJCQgICAgJCQoKCgwMCwsODg4RERT/xABMAAEBAAAAAAAAAAAAAAAAAAAABgEBAQAAAAAAAAAAAAAAAAAABgcQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAAQABADASIAAhEAAxEA/9oADAMBAAIRAxEAPwCLAFF/f//Z','base64');
const asImage = buf => 'data:image/jpeg;base64,'+buf.toString('base64');
const cuePlan = (assets,id=701) => call('plan',{
  style:'story',cues:['Привет','Расскажу про цвет','Пока'],assets,
},launch(id));

function mockPlan(t,id) {
  const orig = process.env;
  t.after(()=>{process.env=orig;});
  process.env={TELEGRAM_BOT_ID:bot,POLZA_API_KEY:'fixture',PILOT_TELEGRAM_IDS:String(id)};
  const state={calls:[],result:{fact:[],question:[],reaction:[],point:[]}};
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    state.calls.push({url,body:JSON.parse(options.body)});
    return Response.json({choices:[{message:{content:JSON.stringify(state.result)}}]});
  });
  return state;
}

test('Plan uses only selected thumbnails, labels and cues in one request. Cached revisions account for images and labels',async t=>{
  const state=mockPlan(t,701);
  const assets=[{label:'Без изображения'},{label:'Красный',image:asImage(jpg),filename:'PRIVATE.jpg',id:'PRIVATE-id'}];
  state.result.placements=[{asset:1,cue:1}];
  const result=await cuePlan(assets);
  assert.equal(result.code,200);
  assert.deepEqual(result.data.placements,[{asset:1,cue:1}]);
  assert.equal(result.data.scores.length,3);
  assert.equal(state.calls.length,1);
  const {url,body}=state.calls[0];
  assert.equal(url,'https://polza.ai/api/v1/chat/completions');
  assert.doesNotMatch(JSON.stringify(body),/PRIVATE|signature/);
  const parts=body.messages[1].content;
  assert.deepEqual(JSON.parse(parts[0].text).assets,[
    {label:'Без изображения',asset:0,hasImage:false},{label:'Красный',asset:1,hasImage:true},
  ]);
  assert.equal(parts[2].type,'image_url');
  const sent=Buffer.from(parts[2].image_url.url.split(',')[1],'base64');
  assert.equal(sent.includes('Lavc'),false);
  assert.equal(sent.readUInt16BE(0),0xffd8);
  assert.deepEqual((await cuePlan(assets)).data,result.data);
  assert.equal(state.calls.length,1);
  state.result.placements=[];
  assets[1].label='Не подходит';
  assert.deepEqual((await cuePlan(assets)).data.placements,[]);
  assert.equal(state.calls.length,2);
  const changed=Buffer.from(jpg);
  changed[changed.length-5]^=1;
  assets[1].image=asImage(changed);
  assert.equal((await cuePlan(assets)).code,200);
  assert.equal(state.calls.length,3);
});

test('Reject large, malformed or external plan assets before invoking a model',async t=>{
  const state=mockPlan(t,702);
  const oversized=Buffer.from(jpg);
  oversized.writeUInt16BE(321,oversized.indexOf(Buffer.from([0xff,0xc0]))+7);
  for (const image of ['https://example.test/clip.jpg','data:image/png;base64,AAAA',
    asImage(Buffer.alloc(96*1024+1)),asImage(oversized),asImage(jpg.subarray(0,-2)),
    asImage(Buffer.concat([jpg,jpg])),asImage(Buffer.from('not a jpeg'))])
    assert.equal((await cuePlan([{label:'Фото',image}],702)).code,400);
  for (const assets of [null,[null],[{label:'x'.repeat(181)}],Array(13).fill({label:'Фото'})])
    assert.equal((await cuePlan(assets,702)).code,400);
  assert.equal((await cuePlan([{label:'Фото',image:'x'.repeat(860000)}],702)).code,413);
  assert.equal(state.calls.length,0);
});

test('Labels only, omitted, duplicate and out-of-bounds placements retain scoring and local fallback',async t=>{
  const state=mockPlan(t,703);
  state.result.point=[0];
  let rev=0;
  for (const rows of [undefined, [{asset:0,cue:2},{asset:0,cue:1}],[{asset:0,cue:2},{asset:1,cue:2}],
    [{asset:2,cue:0}],[{asset:0,cue:3}],[{asset:'0',cue:1}],[{asset:-1,cue:1}],[{asset:1,cue:1.5}]]) {
    state.result.placements=rows;
    const result=await cuePlan([{label:'Фото '+rev++},{label:'Видео'}],703);
    assert.equal(result.code,200);
    assert.equal(result.data.scores[0].point,1);
    if (rows?.length===2) assert.deepEqual(result.data.placements,rows[1].asset===0 ? [rows[0]] : rows);
    else assert.equal('placements' in result.data,false);
  }
  assert.equal(typeof state.calls[0].body.messages[1].content,'string');
  state.result.placements=[{asset:0,cue:0},{asset:1,cue:2}];
  assert.deepEqual((await cuePlan([{label:'А'},{label:'Б'}],703)).data.placements,state.result.placements);
  assert.equal('placements' in (await cuePlan([],703)).data,false);
});

function fixture(t,id,limit=20) {
  const orig = process.env;
  t.after(()=>{process.env=orig;});
  process.env={TELEGRAM_BOT_ID:bot,POLZA_API_KEY:'fixture',PILOT_TELEGRAM_IDS:String(id),POLZA_DAILY_CALLS:String(limit)};
  const state = {calls:[],diagnostics:[]};
  const go = (action,input)=>call(action,input,launch(id));
  state.plan = data=>go('plan',{style:'clean',cues:['PRIVATE'],...data});
  state.asr = n=>{
    const bytes=Buffer.alloc(n*144);
    for (let i=0;i<bytes.length;i+=144) bytes.writeUInt32BE(0xfff348c4,i);
    return go('asr',{duration:bytes.length/4000,audio:bytes.toString('base64')});
  };
  t.mock.method(globalThis,'fetch',async (_url,opts)=>{
    state.calls.push(JSON.parse(opts.body));
    return state.response();
  });
  t.mock.method(console,'warn',(...args)=>state.diagnostics.push(...args));
  return state;
}
const message = (content,finish_reason='stop')=>Response.json({choices:[{message:{content},finish_reason}]});

test('A 3000-cue revision and 12 thumbnails fit a single bounded request, highlights span the whole video',async t=>{
  const state=fixture(t,801);
  const cues=Array.from({length:3000},(_,i)=>'Текст '+i);
  const assets=Array.from({length:12},(_,i)=>({label:'Кадр '+i,image:asImage(jpg)}));
  const brief='Оставь 2 мема.\n'+'с'.repeat(5400)+'.\nТеперь без мемов';
  const placements=assets.map((_,asset)=>({asset,cue:asset*251}));
  state.response=()=>message(JSON.stringify({
    point:cues.map((_,i)=>String(i)),fact:[2999,3000],question:[],reaction:[-1],placements,
    direction:{textColor:'#0000ee',memes:0,facts:false,accentColor:'not a color',cameraZoom:36,textScale:'1.2',extra:'PRIVATE'},
  }));
  const r=await state.plan({assets,cues,brief});
  assert.equal(r.code,200);
  assert.equal(r.data.scores.length,3000);
  assert.equal(r.data.scores.filter(s=>s.relevance).length,80);
  assert.equal(r.data.scores[0].point,1);
  assert.equal(r.data.scores[2999].fact,1);
  assert.deepEqual(r.data.direction,{textColor:'#0000ee',memes:0,facts:false,textScale:1.2});
  assert.deepEqual(r.data.placements,placements);
  assert.equal(state.calls.length,1);
  const body=state.calls[0];
  assert.equal(body.response_format.json_schema.strict,true);
  assert.deepEqual(body.reasoning,{effort:'low',exclude:true});
  assert.equal('reasoning_effort' in body,false);
  assert.equal(body.max_tokens,6144);
  const content=body.messages[1].content;
  assert.equal(content.filter(row=>row.type==='image_url').length,12);
  assert.equal(JSON.parse(content[0].text).brief,brief);
  assert.equal((await state.plan({cues:[...cues,'Ещё']})).data.error,'invalid_cues');
  assert.equal((await state.plan({cues:Array(100).fill('а'.repeat(451))})).data.error,'invalid_cues');
  assert.equal((await state.plan({brief:'а'.repeat(6001)})).data.error,'invalid_brief');
  const app = Buffer.alloc(43000);
  app.writeUInt16BE(0xffef);
  app.writeUInt16BE(app.length-2,2);
  const large = asImage(Buffer.concat([jpg.subarray(0,2),app,jpg.subarray(2)]));
  assert.equal((await state.plan({assets:Array(12).fill({label:'',image:large})})).data.error,'invalid_assets');
  assert.equal(state.calls.length,1);
});

test('Structured output accepts text chunks and parsed JSON, rejects invalid, empty, refused or truncated plans',async t=>{
  const state=fixture(t,802);
  const model='google/gemini-3.8-flash';
  state.response=()=>message([{type:'text',text:'{"poi'},{type:'output_text',text:'nt":[0]}'}]);
  assert.equal((await state.plan({model})).data.scores[0].point,1);
  assert.equal(state.calls[0].reasoning.effort,'low');
  state.response=()=>Response.json({choices:[{message:{parsed:{question:[0]}}}]});
  assert.equal((await state.plan({})).data.scores[0].question,1);
  const examples=[
    [()=>message({point:[0]},'length'),'plan_truncated'],
    [()=>message('', 'content_filter'),'plan_refused'],
    [()=>message([{type:'refusal',refusal:'PRIVATE'}]),'plan_refused'],
    [()=>message('{"point":[0]'),'plan_json'],
    [()=>message(''),'plan_empty'],
    [()=>message({point:[4]}),'plan_invalid'],
    [()=>message({point:[],question:[],fact:[],reaction:[]}),'plan_empty'],
    [()=>Response.json({error:{code:'INSUFFICIENT_BALANCE',details:'PRIVATE'}}),'provider_balance'],
    [()=>new Response('PRIVATE',{status:401}),'provider_auth'],
    [()=>new Response('PRIVATE',{status:422}),'provider_rejected'],
    [()=>new Response('PRIVATE',{status:429}),'provider_busy'],
    [()=>new Response('PRIVATE',{status:503}),'provider_unavailable'],
    [()=>{throw new DOMException('PRIVATE','TimeoutError');},'provider_timeout'],
  ];
  for (const [i,[respond,code]] of examples.entries()) {
    state.response=respond;
    const r=await state.plan({brief:'PRIVATE '+i});
    assert.equal(r.code,code==='provider_timeout' ? 504 : 502);
    assert.equal(r.data.error,code);
    assert.equal(!!r.data.retryable,!['provider_auth','provider_balance','provider_rejected','plan_refused'].includes(code));
    assert.doesNotMatch(JSON.stringify(r.data),/PRIVATE|fixture|signature/);
  }
  assert.equal(state.calls.length,examples.length+2);
  assert.equal(state.diagnostics.length,examples.length+2);
  assert.doesNotMatch(JSON.stringify(state.diagnostics),/PRIVATE|fixture|signature|802/);
  for (const line of state.diagnostics)
    assert.deepEqual(Object.keys(JSON.parse(line)),['event','action','code','status']);
});

test('Manual plan retry needs a matching failure, is locked in flight and counts twice toward quota',async t=>{
  const state=fixture(t,803,2);
  const retry={retry:true};
  assert.equal((await state.plan(retry)).code,429);
  assert.equal(state.calls.length,0);
  let release;
  state.response=()=>new Promise(resolve=>{ release=resolve; });
  const first=state.plan({});
  assert.equal((await state.plan(retry)).code,429);
  assert.equal(state.calls.length,1);
  release(message('','length'));
  assert.deepEqual((await first).data,{error:'plan_truncated',retryable:true});
  assert.deepEqual((await state.plan({})).data,{error:'repeat',retryable:true});
  assert.equal((await state.plan({...retry,brief:'Другой план'})).code,429);
  const second=state.plan(retry);
  assert.equal((await state.plan(retry)).code,429);
  release(message({point:[0]}));
  const output=await second;
  assert.equal(output.code,200);
  assert.deepEqual((await state.plan(retry)).data,output.data);
  assert.deepEqual((await state.plan({brief:'Новый монтаж'})).data,{error:'limit'});
  assert.equal(state.calls.length,2);
  assert.deepEqual(state.calls[0],state.calls[1]);
  assert.equal('retry' in state.calls[0],false);
});

test('No third paid attempt after two failed plans, even when quota remains',async t=>{
  const state=fixture(t,804);
  state.response=()=>message('invalid');
  assert.deepEqual((await state.plan({})).data,{error:'plan_json',retryable:true});
  assert.deepEqual((await state.plan({retry:true})).data,{error:'plan_json'});
  assert.deepEqual((await state.plan({retry:true})).data,{error:'repeat'});
  assert.equal(state.calls.length,2);
});

test('Scribe and Whisper word formats, bounded synchronization and no repeat ASR charges',async t=>{
  const state=fixture(t,805);
  state.response=()=>Response.json({words:[
    {type:'word',text:'Раз',start:'0.3',end:'0.7',logprob:-.1},
    {type:'spacing',text:' ',start:.7,end:.71},
    {type:'word',text:'Два',start:.69,end:.99,confidence:.85},
    {type:'word',text:'...',start:.99,end:.99},
    {type:'word',text:'Три',start:1.1,end:1.45,probability:.94},
  ]});
  const result=await state.asr(3400);
  assert.equal(result.code,200);
  assert.equal(result.data.words.length,3);
  assert.equal(result.data.words[1].start,.7);
  assert.equal(state.calls[0].model,'elevenlabs/speech-to-text');
  assert.equal(state.calls[0].response_format,'verbose_json');
  assert.ok(!('timestamps_granularity' in state.calls[0]));
  assert.deepEqual((await state.asr(3400)).data,result.data);
  assert.equal(state.calls.length,1);
  process.env.POLZA_ASR_MODEL='openai/whisper-1';
  state.response=()=>Response.json({segments:[{words:[{word:'Раз',start:.03,end:.4}]}]});
  assert.equal((await state.asr(3400)).data.words[0].text,'Раз');
  assert.deepEqual(state.calls[1].timestamp_granularities,['word']);
  assert.equal(state.calls[1].response_format,'verbose_json');
  state.response=()=>Response.json({words:[{word:'Опоздал',start:1000,end:1100}]});
  assert.deepEqual((await state.asr(3401)).data,{error:'asr_invalid'});
  assert.equal(state.calls.length,3);
});

test('Proofreading uses the existing plan request, protects numbers and only accepts a grounded word',async t=>{
  const state=fixture(t,806);
  const cues=['Доход от ментерства,','про Япми.','Было 66 тысяч','Шесть декабря','Никогда','Привет привет','слово слово','Я ничего не платил','Обсуждение'];
  const glossary=['YAPme','Продуктовый дизайн'];
  const fixes=[{cue:0,from:'ментерства',to:'менторства'},{cue:1,from:'Япми',to:'YAPme'}];
  state.response=()=>message({point:[0],question:[],reaction:[],fact:[],corrections:[
    ...fixes,{cue:2,from:'66',to:'11'}, {cue:3,from:'Шесть',to:'Лесть'},
    {cue:3,from:'декабря',to:'декабрь'}, {cue:4,from:'Никогда',to:'Некогда'},
    {cue:5,from:'Привет',to:'Привет всем'}, {cue:6,from:'слово',to:'слава'},
    {cue:7,from:'не',to:'он'}, {cue:8,from:'Обсуждение',to:'YAPme'},
    {cue:8,from:'Обсуждения',to:'Обсуждению'}, {cue:8,from:'Обсуждение',to:'<b>привет</b>'},
    {cue:9,from:'автор',to:'автора'}, null,
  ]});
  const first=await state.plan({cues,glossary});
  assert.equal(first.code,200);
  assert.deepEqual(first.data.corrections,fixes);
  assert.deepEqual((await state.plan({cues,glossary})).data,first.data);
  assert.equal(state.calls.length,1);
  assert.deepEqual(JSON.parse(state.calls[0].messages[1].content).glossary,glossary);
  assert.equal(state.calls[0].response_format.json_schema.schema.properties.corrections.type,'array');
  assert.deepEqual((await state.plan({cues})).data.corrections,[fixes[0]]);
  assert.equal(state.calls.length,2);
  assert.doesNotMatch(JSON.stringify(state.diagnostics),/YAPme|ментерства/);
  for (const bad of [null,2,[{}],['a'.repeat(49)],['test\n'],Array(25).fill('a')])
    assert.equal((await state.plan({cues,glossary:bad})).code,400);
  assert.equal(state.calls.length,2);
});

test('Higher speech bitrate still rejects malformed frames, mixed rates and excessive duration', async t=>{
  const state=fixture(t,807);
  state.response=()=>Response.json({words:[{text:'слово',start:.1,end:.5}]});
  const bytes=Buffer.alloc(58*216);
  for (let i=0;i<bytes.length;i+=216) bytes.writeUInt32BE(0xfff368c4,i);
  bytes.write('Info',13);
  const asr=(data,duration=2)=>call('asr',{duration,audio:data.toString('base64')},launch(807));
  assert.equal((await asr(bytes)).code,200);
  bytes[218]=0x48;
  assert.equal((await asr(bytes)).code,400);
  bytes[218]=0x68;
  assert.equal((await asr(bytes.subarray(0,-1))).code,400);
  assert.equal((await asr(bytes,3)).code,400);
  const long=Buffer.alloc(11000*216);
  for (let i=0;i<long.length;i+=216) long.writeUInt32BE(0xfff368c4,i);
  assert.equal((await asr(long,396)).code,400);
  assert.equal(state.calls.length,1);
});

test('Visual defaults are allowlisted in the existing plan and a direct brief takes precedence',async t=>{
  const state=fixture(t,808);
  const caption={x:49.9,y:77.2,width:84.4,animated:false,textColor:'#AAbbCC',accentColor:'#2299AA',
    background:'transparent',font:'PRIVATE font',file:{url:'PRIVATE asset'},name:'PRIVATE name'};
  const insert={x:0,y:100,width:40,src:'PRIVATE photo'};
  const visualStyle={caption,insert,note:'PRIVATE instruction'};
  const brief='Сделай белые субтитры';
  const base={cues:['Привет'],brief,glossary:['YAPme'],assets:[{label:'Пример',image:asImage(jpg)}]};
  state.response=()=>message({point:[0],question:[],reaction:[],fact:[],direction:{textColor:'#ffffff'}});
  const first=await state.plan({...base,visualStyle});
  assert.equal(first.code,200);
  assert.deepEqual(first.data.direction,{textColor:'#ffffff'});
  assert.equal(state.calls.length,1);
  const {messages}=state.calls[0];
  const payload=JSON.parse(messages[1].content[0].text);
  assert.deepEqual(payload.visualStyle,{
    caption:{x:50,y:77,width:84,animated:false,textColor:'#aabbcc',accentColor:'#2299aa',background:'transparent'},
    insert:{x:0,y:100,width:40},
  });
  assert.equal(payload.brief,brief);
  assert.deepEqual(payload.glossary,base.glossary);
  assert.match(messages[0].content,/brief всегда важнее/);
  assert.doesNotMatch(JSON.stringify(state.calls),/PRIVATE/);

  // Local-only details and equivalent fractional positions must hit the same plan.
  const same=await state.plan({...base,visualStyle:{insert,caption:{...caption,font:'other',y:77,textColor:'#aabbcc'}}});
  assert.deepEqual(same.data,first.data);
  assert.equal(state.calls.length,1);
  await state.plan({...base,visualStyle:{caption:{...caption,animated:true},insert}});
  await state.plan({...base,visualStyle:{caption,insert:{...insert,x:10}}});
  assert.equal(state.calls.length,3);
  assert.doesNotMatch(JSON.stringify(state.diagnostics),/PRIVATE/);
});

test('No visual profile leaves the previous request intact, invalid fields cannot become instructions',async t=>{
  const state=fixture(t,809);
  const base={cues:['Экран']};
  state.response=()=>message({point:[0],question:[],reaction:[],fact:[]});
  const plain=await state.plan(base);
  assert.equal(plain.code,200);
  assert.deepEqual(JSON.parse(state.calls[0].messages[1].content),{cues:{0:'Экран'},brief:''});
  assert.doesNotMatch(state.calls[0].messages[0].content,/visualStyle/);
  for (const visualStyle of [null,{},'PRIVATE', {caption:{x:101,y:2,width:55}}, {insert:{x:'0',y:1,width:55}},
      {caption:{x:0,y:0,width:0}}, {insert:{x:30,y:-1,width:50}}, {name:'PRIVATE'}]) {
    assert.deepEqual((await state.plan({...base,visualStyle})).data,plain.data);
  }
  assert.equal(state.calls.length,1);
  await state.plan({...base,visualStyle:{caption:{x:50,y:80,width:90,animated:'PRIVATE',
    textColor:'PRIVATE',accentColor:['#112233'],background:'url(PRIVATE)'}}});
  assert.deepEqual(JSON.parse(state.calls[1].messages[1].content).visualStyle,{caption:{x:50,y:80,width:90}});
  await state.plan({...base,visualStyle:{insert:{x:75,y:25,width:29.9,src:'PRIVATE'}}});
  assert.deepEqual(JSON.parse(state.calls[2].messages[1].content).visualStyle,{insert:{x:75,y:25,width:30}});
  assert.doesNotMatch(JSON.stringify(state.calls),/PRIVATE/);
  assert.equal(state.calls.length,3);
});

test('Director selects real words only, accepts deliberate empty scenes and rejects invented titles',async t=>{
  const state=fixture(t,839);
  const cues=['Новая рубрика','Дневник','дизайнера','Сегодня говорим про Figma'];
  const series={cue:1,role:'series',text:'Дневник дизайнера'};
  const term={cue:3,role:'term',text:'Figma'};
  const empty={point:[],question:[],reaction:[],fact:[]};
  state.response=()=>message({...empty,scenes:[series,term,series,{...term,text:'Figma Pro'},
    {...series,cue:0},{...series,text:'Дневник <b>дизайнера</b>'},{...term,role:'ad'},{...term,cue:-1}]});
  const result=await state.plan({cues,director:true});
  assert.equal(result.code,200);
  assert.deepEqual(result.data.scenes,[series,term]);
  assert.ok(state.calls[0].response_format.json_schema.schema.properties.scenes);
  assert.equal(state.calls[0].response_format.json_schema.schema.properties.illustrations,undefined);
  state.response=()=>message({...empty,scenes:[]});
  assert.deepEqual((await state.plan({cues,director:true,brief:'Без вставок'})).data.scenes,[]);
  assert.equal((await state.plan({cues})).data.error,'plan_empty');
});

test('Proofreader repairs adjacent speech fragments only for a grounded phonetic match',async t=>{
  const state=fixture(t,840);
  const cues=['Факт на ли еще нескольких','работ на времена,','не было никаких встреч','один день','праект ментерства'];
  const fixes=[{cue:0,from:'на ли еще',to:'наличия'},{cue:1,from:'на времена',to:'одновременно'},
    {cue:4,from:'праект',to:'проект'},{cue:4,from:'ментерства',to:'менторства'}];
  state.response=()=>message({point:[0],question:[],reaction:[],fact:[],corrections:[
    ...fixes,{cue:2,from:'не было',to:'небыло'},{cue:3,from:'один день',to:'одиндень'},
    {cue:1,from:'на времена',to:'начальник'},{cue:0,from:'на ли ещё',to:'наличия'}]});
  assert.deepEqual((await state.plan({cues})).data.corrections,fixes);
});

test('Public illustrations require a request, exact topic and spoken object, never arbitrary URLs',async t=>{
  const state=fixture(t,841);
  const cues=['Покажу этапы работы'];
  state.response=()=>message({point:[0],question:[],reaction:[],fact:[],illustrations:[
    {cue:0,subject:'laptop'}, {cue:0,subject:'http://example.test/a.jpg'}, {cue:-1,subject:'smartphone'}]});
  const brief='Добавь фото из интернета';
  assert.deepEqual((await state.plan({cues,brief})).data.pictures,[]);
  assert.ok(state.calls[0].response_format.json_schema.schema.properties.illustrations);
  assert.equal((await state.plan({cues,brief:brief+'. Нет, только мои материалы'})).data.pictures,undefined);
  assert.equal(state.calls[1].response_format.json_schema.schema.properties.illustrations,undefined);
  state.response=()=>message({point:[],question:[],reaction:[],fact:[],illustrations:[]});
  assert.deepEqual((await state.plan({cues,brief})).data.pictures,[]);
  assert.equal((await state.plan({cues})).data.error,'plan_empty');
});

test('Verified solo status, final-cut clock, grouped uploads and sparse scenes in one provider call',async t=>{
  const state=fixture(t,917);
  assert.equal((await call('status',{includePlanModels:true},launch(917))).data.soloTest,true);
  assert.equal((await call('status',{includePlanModels:true,soloTest:true},launch(918))).data.soloTest,undefined);
  const cues=['Восемь лет','Покажу экраны','Финал'];
  const placements=[{asset:0,cue:1},{asset:1,cue:1}];
  const clock=[[0,820],[1150,2010],[3900,4700]];
  const scenes=[{cue:0,role:'fact',text:'Восемь лет'}];
  state.response=()=>message({point:[],question:[],reaction:[],fact:[0],placements,scenes,illustrations:[]});
  const args={style:'note',cues,clock,assets:[{label:'Один'},{label:'Два'}],director:true,autoMedia:true};
  const first=await state.plan(args);
  assert.equal(first.code,200);
  assert.deepEqual(first.data.placements,placements);
  assert.deepEqual(first.data.scenes,scenes);
  assert.deepEqual(JSON.parse(state.calls[0].messages[1].content).clock,clock);
  assert.equal((await state.plan(args)).code,200);
  assert.equal(state.calls.length,1);
  assert.equal((await state.plan({...args,clock:[clock[0],[1310,2400],clock[2]]})).code,200);
  assert.equal(state.calls.length,2);
  for (const bad of [null,[clock[0]],[[1,0],...clock.slice(1)],[[1300,1400],...clock.slice(1)],
    [['0',100],...clock.slice(1)], [clock[0],clock[1],[3900,1e15]]]) {
    assert.equal((await state.plan({...args,clock:bad})).code,400);
  }
  assert.equal(state.calls.length,2);
});

test('One multimodal Astra plan binds camera, contrast, retakes and title zone to real cues',async t=>{
  const state=fixture(t,1129);
  const model='openai/gpt-6.3-astra';
  const cues=['Я сначала хотел','Я сначала хотел','написать сам','Затем решил','позвать команду','Тогда мы запустили проект'];
  const options={model,cutPlan:true,clock:cues.map((_,i)=>[i*1200,(i+1)*1200]),cues,director:true,allowRetakes:true,
    frames:[{cue:2,image:asImage(jpg),location:'private'}]};
  const camera={cue:1,through:3,move:'push',zoom:11};
  const first={cue:2,text:'написать сам'}, second={cue:4,text:'позвать команду'};
  const pair={kind:'contrast',first,second,zone:'top'};
  const retake={cue:0,through:0,repeat:1};
  const scene={role:'thesis',cue:5,text:'мы запустили проект',zone:'lower'};
  const data={point:[1],fact:[],reaction:[],question:[],scenes:[scene],
    pairs:[pair,{...pair,first:{cue:1,text:'придуманная фраза'}}],retakes:[retake,{...retake,repeat:2}],
    camera:[{...camera,move:'unknown'},camera,{...camera,zoom:25},{...camera,through:8}]};
  const reply=actual=>Response.json({model:actual,choices:[{message:{content:JSON.stringify(data)}}]});
  state.response=()=>reply('gpt-6.3-astra');
  const r=await state.plan(options);
  assert.equal(r.code,200);
  assert.equal(r.data.modelVerified,true);
  assert.deepEqual(r.data.camera,[camera]);
  assert.deepEqual(r.data.pairs,[pair]);
  assert.deepEqual(r.data.retakes,[retake]);
  assert.deepEqual(r.data.scenes,[scene]);
  assert.equal(r.data.frameCount,1);
  const req=state.calls[0];
  assert.equal(req.reasoning.effort,'medium');
  assert.equal(req.model,model);
  assert.equal(req.messages[1].content.length,3);
  assert.equal(req.messages[1].content[2].type,'image_url');
  assert.ok(!JSON.stringify(req).includes('private'));
  assert.ok(!('placements' in req.response_format.json_schema.schema.properties));
  assert.deepEqual((await state.plan(options)).data,r.data);
  for(const frames of [[{cue:0,image:'https://example.com/image.jpg'}],[{cue:31,image:asImage(jpg)}],Array(7).fill(options.frames[0])])
    assert.equal((await state.plan({...options,frames})).data.error,'invalid_frames');
  assert.equal(state.calls.length,1);
  state.response=()=>reply('other/model');
  assert.equal((await state.plan({...options,brief:'Другой план'})).data.error,'plan_model');
  state.response=()=>message({...data,pairs:[],camera:[],retakes:[],scenes:[],point:[]});
  assert.equal((await state.plan({...options,clock:cues.map((_,i)=>[i*2500,(i+1)*2500])})).data.error,'plan_empty');
});

test('Astra only receives the source clock and cut options, never saved styles, stock or a brief',async t=>{
  const state=fixture(t,1027);
  const model='openai/gpt-6.3-astra';
  const input={style:undefined,astraOnly:true,model,runId:'abc-run-1',director:true,allowRetakes:true,cutPlan:true,
    candidates:[['pause',1500,2200]],cues:['Мой новый проект','Два часа','а теперь пять минут'],
    frames:[{cue:1,image:asImage(jpg)}],clock:[[0,1300],[2300,3700],[7900,9410]]};
  const appearance={size:7.5,y:72,font:'Georgia',textColor:'#ffffff',accentColor:'#ffffaa',animation:'words',background:'none'};
  const answer={cuts:[0],appearance,camera:[{cue:1,through:1,move:'push',zoom:14}],pairs:[],scenes:[],retakes:[],
    emphasis:[{cue:2,through:2,animation:'rise'}],corrections:[]};
  const respond=(answer,id=model)=>Response.json({model:id,choices:[{message:{parsed:answer}}]});
  state.response=()=>respond(answer);
  for (const bad of [{style:'clean'},{brief:'Не делай зумы'},{assets:[]},{glossary:['Личное']},{frames:[]},
    {visualStyle:{}},{approach:'punchy'},{autoMedia:true},{model:'google/gemini-3.8-flash'},{runId:null},{candidates:[['pause',10,1]]}])
    assert.equal((await state.plan({...input,...bad})).code,400);
  assert.equal(state.calls.length,0);
  const {data,code}=await state.plan(input);
  assert.equal(code,200);
  assert.equal(data.astraOnly,true);
  assert.equal(data.modelVerified,true);
  for (const k of Object.keys(answer)) assert.deepEqual(data[k],answer[k]);
  const body=state.calls[0];
  assert.equal(body.model,model);
  assert.deepEqual(body.provider,{only:['openai'],allow_fallbacks:false});
  assert.equal(JSON.stringify(body).includes(input.runId),false);
  assert.deepEqual(JSON.parse(body.messages[1].content[0].text),{speech:input.cues.map((s,i)=>[i,...input.clock[i],s]),edits:[[0,'pause',1500,2200]]});
  assert.equal(body.messages[1].content.at(-1).type,'image_url');
  assert.equal((await state.plan(input)).code,200);
  assert.equal(state.calls.length,1);
  let i=2;
  for (const [result,error] of [[respond(answer,''),'plan_model'],[respond(answer,'openai/other'),'plan_model'],
    [respond({...answer,cuts:[9]}),'plan_invalid'],[respond({...answer,appearance:{...appearance,size:100}}),'plan_invalid'],
    [respond({...answer,camera:[]}), 'plan_empty']]){
    state.response=()=>result;
    const run={...input,runId:'abc-run-'+i++};
    const failure=(await state.plan(run)).data;
    assert.equal(failure.error,error);
    assert.equal(failure.retryable,true);
    assert.match(failure.retryToken,/^\d{13}\.[a-f0-9]{64}$/);
    state.response=()=>respond(answer);
    assert.equal((await state.plan({...run,retry:true})).code,200);
  }
  assert.equal(state.calls.length,11);
});

test('Editorial requests include graphic tools, distinct frames, a verified source and no private profile',async t=>{
  const state=fixture(t,1028);
  const model='openai/gpt-6.3-astra';
  const cues=['Открыл статистику','Первый месяц','Было 50 заявок','В этом месяце','Стало 70 заявок','Поэтому мы снова','запустили проект'];
  const input={style:undefined,editorial:true,astraOnly:true,model,runId:'editorial-1',director:true,
    allowRetakes:true,cutPlan:true,candidates:[],cues,frames:cues.map((_,cue)=>({cue,image:asImage(jpg)})),
    clock:cues.map((_,i)=>[i*2100,i*2100+2000])};
  const appearance={size:7,y:70,font:'Inter',textColor:'#ffffff',accentColor:'#ffffaa',animation:'words',background:'none'};
  const chart={cue:2,through:4,trigger:'Было',kind:'chart',zone:'full',theme:'light',
    lines:['Было 50 заявок','Стало 70 заявок'],values:[50,70]};
  const camera=[{cue:0,through:1,move:'push',zoom:12},{cue:5,through:6,move:'release',zoom:8}];
  const answer={cuts:[],appearance,camera,pairs:[],scenes:[],retakes:[],emphasis:[],corrections:[],graphics:[chart],illustrations:[]};
  const reply=patch=>Response.json({model,choices:[{message:{parsed:{...answer,...patch}}}]});
  state.response=()=>reply({});
  const {code,data}=await state.plan(input);
  assert.equal(code,200);
  assert.equal(data.editorial,true);
  assert.deepEqual(data.graphics,[chart]);
  assert.equal(data.frameCount,7);
  const schema=state.calls[0].response_format.json_schema.schema;
  assert.ok(schema.required.includes('graphics'));
  assert.ok(schema.required.includes('illustrations'));
  assert.equal(JSON.stringify(state.calls[0]).includes(input.runId),false);
  assert.equal(state.calls.length,1);
  state.response=()=>reply({camera:camera.slice(0,1),graphics:[]});
  assert.equal((await state.plan({...input,runId:'editorial-2'})).data.error,'plan_thin');
  state.response=()=>reply({graphics:[{...chart,values:[50,90]}]});
  assert.equal((await state.plan({...input,runId:'editorial-3'})).data.error,'plan_thin');
  assert.equal((await state.plan({...input,frames:Array(17).fill(input.frames[0])})).code,400);
});

test('Short speech clips stop waiting early without retrying, long uploads retain the full deadline',async t=>{
  const state=fixture(t,917);
  const timers=[];
  t.mock.method(AbortSignal,'timeout',ms=>{timers.push(ms);return new AbortController().signal;});
  state.response=()=>Response.json({error:{code:'REQUEST_TIMEOUT'}},{status:504});
  for (const n of [750,3400,16650]) {
    const r=await state.asr(n);
    assert.deepEqual([r.code,r.data.error],[504,'provider_timeout']);
  }
  assert.deepEqual(timers,[37000,51000,98000]);
  assert.equal(state.calls.length,3);
});

test('Astra v2 routes user instructions, style and timed footage together with graphics, with strict attachment boundaries',async t=>{
  const state=fixture(t,1145);
  const model='openai/gpt-6.3-astra';
  const cues=['Захожу в настройки','Открываю стиль','Меняю цвет','Вот результат','Первая версия','Вторая версия'];
  const video={label:'На слове стиль',durationMs:40000,framesMs:[0,17600,18000,21000],image:asImage(jpg),id:'PERSONAL'};
  const input={style:undefined,editorial:true,astraOnly:true,model,runId:'editorial-v2',director:true,
    sceneVersion:2,brief:'Покажи сначала экран, потом оба скрина',reference:'текст внизу',glossary:['YAPme'],
    visualStyle:{caption:{x:50,y:68,width:78,font:'PERSONAL'}},autoMedia:false,graphics:true,
    allowRetakes:true,cutPlan:true,candidates:[],cues,frames:[{cue:0,image:asImage(jpg)}],
    assets:[video,{label:'До',image:asImage(jpg)},{label:'После',image:asImage(jpg)}],
    clock:cues.map((_,i)=>[i*2300,i*2300+2200])};
  const appearance={size:7,y:70,font:'Inter',textColor:'#ffffff',accentColor:'#ffffaa',animation:'words',background:'none'};
  const first={asset:0,cue:1,offsetMs:17600,holdMs:2400,phrase:'стиль'};
  const second={asset:0,cue:2,offsetMs:20700,holdMs:2100,phrase:'цвет'};
  const answer={cuts:[],appearance,camera:[],pairs:[],scenes:[],retakes:[],emphasis:[],corrections:[],graphics:[],illustrations:[],
    placements:[first,second,second,{asset:1,cue:4,offsetMs:999,phrase:'XX'},
      {asset:1,cue:2,phrase:'версия'},{asset:2,cue:4,phrase:'Вторая версия'},{asset:8,cue:1},{asset:0,cue:6}]};
  state.response=()=>Response.json({model,choices:[{message:{parsed:answer}}]});
  for (const bad of [{assets:[{...video,framesMs:[5,4]}]},{assets:[{...video,framesMs:[40001]}]},
      {reference:'x'.repeat(401)},{glossary:['\n']},{autoMedia:'true'},{brief:'a'.repeat(6001)}]) {
    assert.equal((await state.plan({...input,...bad})).code,400);
  }
  assert.equal(state.calls.length,0);
  const r=await state.plan(input);
  assert.equal(r.code,200);
  assert.deepEqual(r.data.placements,[first,second,{asset:2,cue:5,phrase:"Вторая версия"}]);
  const payload=state.calls[0];
  const choices=payload.response_format.json_schema.schema;
  assert.ok(choices.required.includes('placements') && choices.required.includes('graphics'));
  assert.ok(payload.messages[0].content.includes("zone=inset"));
  assert.deepEqual(choices.properties.graphics.items.properties.zone.enum,['top','full','split','inset']);
  const [message]=payload.messages[1].content;
  const data=JSON.parse(message.text);
  assert.equal(data.brief,input.brief);
  assert.deepEqual(data.materials[0].framesMs,video.framesMs);
  assert.equal(payload.messages[1].content.filter(p=>p.type==='image_url').length,4);
  assert.doesNotMatch(JSON.stringify(payload),/PERSONAL/);
  const clean=await state.plan({...input,graphics:false,assets:[],brief:'Только субтитры'});
  assert.equal(clean.code,200);
  assert.deepEqual(clean.data.placements,[]);
});

test('Astra v2 picks one optional direction per edit while keeping the author palette and cache boundaries',async t=>{
  const state=fixture(t,1147);
  const model='openai/gpt-6.3-astra';
  const caption={x:50,y:68,width:78,textColor:'#ffffff',accentColor:'#304bff'};
  const input={style:undefined,editorial:true,astraOnly:true,model,runId:'same-run-1',director:true,
    sceneVersion:2,brief:'Сохрани паузу в начале',reference:'Жёлтый акцент',visualStyle:{caption},
    autoMedia:false,allowRetakes:true,cutPlan:true,candidates:[],cues:['Привет'],clock:[[0,2200]],
    frames:[{cue:0,image:asImage(jpg)}]};
  const appearance={size:7,y:70,font:'Inter',textColor:'#ffffff',accentColor:'#304bff',animation:'words',background:'none'};
  const answer={cuts:[],appearance,camera:[],pairs:[],scenes:[],retakes:[],emphasis:[],corrections:[],graphics:[],illustrations:[]};
  state.response=()=>Response.json({model,choices:[{message:{parsed:answer}}]});
  for (const approach of [null,false,'','auto','punchy\nPRIVATE','__proto__','toString',['calm'],{name:'explain'}]) {
    const r=await state.plan({...input,approach});
    assert.equal(r.code,400);
    assert.equal(r.data.error,'invalid_brief');
  }
  assert.equal((await state.plan({...input,editorial:'true',approach:'calm'})).code,400);
  assert.equal(state.calls.length,0);
  for (const [approach,name] of [[undefined],['calm','Спокойно'],['punchy','Динамично'],['explain','Наглядно']]) {
    const before=state.calls.length;
    for (let i=0;i<2;i++) assert.equal((await state.plan({...input,approach})).code,200);
    assert.equal(state.calls.length,before+1);
    const [system,user]=state.calls.at(-1).messages;
    const data=JSON.parse(user.content[0].text);
    assert.equal(data.approach,approach);
    assert.deepEqual(data.visualStyle.caption,caption);
    assert.equal(data.brief,input.brief);
    assert.match(system.content,/textColor и accentColor из visualStyle\.caption/);
    assert.doesNotMatch(system.content,/Жёлтый акцент|Сохрани паузу в начале/);
    for (const label of ['Спокойно','Динамично','Наглядно'])
      assert.equal(system.content.includes(label+'.'),label===name);
  }
  const cues=Array(6).fill('Говорю спокойно');
  const calm=await state.plan({...input,approach:'calm',graphics:false,cues,clock:cues.map((_,i)=>[i*2300,i*2300+2200])});
  assert.equal(calm.code,200);
  assert.deepEqual(calm.data.graphics,[]);
});

test('Legacy Scribe setting requests word timecodes once through the tested verbose endpoint',async t=>{
  const state=fixture(t,1146);
  process.env.POLZA_ASR_MODEL='elevenlabs/scribe-v2';
  state.response=()=>Response.json({text:'Пример',words:[{text:'Пример',start:0.11,end:0.52}]});
  const result=await state.asr(3400);
  assert.equal(result.data.words[0].start,0.11);
  assert.equal(result.data.model,'elevenlabs/speech-to-text');
  assert.equal(state.calls[0].response_format,'verbose_json');
  assert.equal(state.calls.length,1);
});

test('Long draft sessions require signed launch, same owner and an active Supabase session',async t=>{
  const orig=process.env;
  t.after(()=>{process.env=orig});
  process.env={TELEGRAM_BOT_ID:bot,SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co'};
  const headers={'x-yapme-session':'b'.repeat(64)};
  let uid=101;
  const fetch=t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,process.env.SUPABASE_URL+'/functions/v1/yapme-sync');
    assert.equal(options.headers['x-yapme-session'],headers['x-yapme-session']);
    assert.deepEqual(JSON.parse(options.body),{action:'session'});
    return Response.json({uid},{status:uid?200:401});
  });
  const old=launch(101,4000);
  assert.equal((await call('status',{},old)).code,401);
  assert.equal((await call('status',{},launch(101,30000),headers)).code,401);
  assert.equal((await call('status',{},'invalid',headers)).code,401);
  assert.equal((await call('status',{},launch(101),headers)).code,200);
  assert.equal(fetch.mock.callCount(),0);
  assert.equal((await call('status',{},old,headers)).code,200);
  uid=102;
  assert.equal((await call('status',{},old,headers)).code,401);
  uid=null;
  assert.equal((await call('status',{},old,headers)).code,401);
  assert.equal(fetch.mock.callCount(),3);
});

test('Auto accepts different compositions, including no reference layouts, with the same blog and reference',async t=>{
  const state=fixture(t,1148);
  const model='openai/gpt-6.3-astra';
  const cues=['Открыл статистику','Первый месяц','Было 50 заявок','В этом месяце','Стало 70 заявок','Разберём причины'];
  const caption={x:50,y:68,width:78,textColor:'#ffffff',accentColor:'#304bff'};
  const input={style:undefined,editorial:true,astraOnly:true,model,director:true,sceneVersion:2,
    brief:'',reference:'Ведущий над схемой',visualStyle:{caption},autoMedia:false,graphics:true,
    allowRetakes:true,cutPlan:true,candidates:[],cues,frames:[{cue:0,image:asImage(jpg)}],
    clock:cues.map((_,i)=>[i*2300,i*2300+2200])};
  for (const zone of ['top','full','split','inset']) {
    const row={cue:2,through:4,trigger:'Было',kind:'compare',zone,theme:'light',
      lines:['Было 50 заявок','Стало 70 заявок'],values:[]};
    const answer={cuts:[],camera:[],pairs:[],scenes:[],retakes:[],emphasis:[],corrections:[],graphics:[row],illustrations:[],
      appearance:{size:7,y:68,font:'Inter',textColor:caption.textColor,accentColor:caption.accentColor,animation:'words',background:'none'}};
    state.response=()=>Response.json({model,choices:[{message:{parsed:answer}}]});
    const result=await state.plan({...input,runId:'auto-blog-'+zone});
    assert.equal(result.code,200);
    assert.deepEqual(result.data.graphics,[row]);
    assert.equal(result.data.appearance.accentColor,caption.accentColor);
    assert.match(state.calls.at(-1).messages[0].content,/Обе композиции необязательны/);
  }
});

test('Astra retry can cross instances only with proof of this failed run',async t=>{
  const state=fixture(t,1177);
  const model='openai/gpt-6.3-astra';
  const input={style:undefined,astraOnly:true,model,runId:'cold-run-1',director:true,allowRetakes:true,cutPlan:true,
    candidates:[],cues:['Результат'],frames:[{cue:0,image:asImage(jpg)}],clock:[[0,1800]]};
  state.response=()=>{throw Error('connection reset')};
  const first=await state.plan(input);
  assert.equal(first.data.error,'provider_unavailable');
  const cold=(await import(moduleURL(ai+'\n// cold worker'))).default;
  const retry=patch=>call('plan',{...input,retry:true,retryToken:first.data.retryToken,...patch},launch(1177),{},cold);
  for(const patch of [{retryToken:undefined},{retryToken:'bad'},{runId:'cold-run-2'},{cues:['Другой текст']}])
    assert.equal((await retry(patch)).code,429);
  assert.equal(state.calls.length,1);
  assert.equal((await retry({})).data.error,'provider_unavailable');
  assert.equal((await retry({})).code,429);
  assert.equal(state.calls.length,2);
  assert.deepEqual(state.calls[0],state.calls[1]);
});

test('Direct clients opt in to composable art and paired photos without a second plan request',async t=>{
  const state=fixture(t,1251);
  const model='openai/gpt-6.3-astra';
  const cues=['Мой новый проект','Вот две фотографии','Мы открыли студию','Новый этап','Заходим в приложение','Шаг за шагом'];
  const input={style:undefined,editorial:true,astraOnly:true,model,director:true,sceneVersion:2,artDirection:1,
    brief:'Покажи две фотографии рядом',reference:'',autoMedia:false,graphics:true,
    visualStyle:{caption:{x:50,y:70,width:64,size:6.25,asset:'PRIVATE'}},
    allowRetakes:true,cutPlan:true,candidates:[],cues,frames:[{cue:0,image:asImage(jpg)}],
    assets:[{label:'Фото слева',image:asImage(jpg)},{label:'Фото справа',image:asImage(jpg)}],
    clock:cues.map((_,i)=>[i*2300,i*2300+2200])};
  const intro={role:'thesis',zone:'top',cue:0,text:'Мой новый проект',treatment:'cover'};
  const quote={cue:2,through:2,trigger:'Мы',kind:'quote',zone:'top',theme:'light',lines:[cues[2]],values:[],treatment:'paper'};
  const photos=[0,1].map(asset=>({cue:1,asset,pair:true,phrase:'фотографии',holdMs:2000}));
  const answer={cuts:[],camera:[],pairs:[],scenes:[intro],retakes:[],emphasis:[],corrections:[],graphics:[quote],illustrations:[],
    placements:photos,appearance:{size:7,y:70,font:'Inter',textColor:'#ffffff',accentColor:'#3344ff',animation:'words',background:'none'}};
  state.response=()=>Response.json({model,choices:[{message:{parsed:answer}}]});
  const first=await state.plan({...input,runId:'press-run-01'});
  assert.equal(first.code,200);
  assert.equal(state.calls.length,1);
  const {messages,response_format}=state.calls[0];
  const schema=response_format.json_schema.schema.properties;
  assert.ok(schema.placements.items.required.includes('pair'));
  for (const k of ['graphics','scenes']) {
    assert.ok(schema[k].items.required.includes('treatment'));
    for (const option of ['plain','cover','strip','mark','note','paper'])
      assert.ok(schema[k].items.properties.treatment.enum.includes(option));
  }
  assert.match(messages[0].content,/Журнальный коллаж/);
  assert.doesNotMatch(JSON.stringify(messages),/PRIVATE/);
  assert.equal(JSON.parse(messages[1].content[0].text).visualStyle.caption.size,6.3);
  assert.deepEqual(first.data.placements,photos);
  assert.deepEqual(first.data.graphics,[quote]);
  assert.deepEqual(first.data.scenes,[intro]);
  assert.equal(first.data.artDirection,1);
  answer.placements[1].cue=2;
  answer.placements[1].phrase='';
  const other=await state.plan({...input,runId:'press-run-02'});
  assert.ok(other.data.placements.every(p=>!p.pair));
  const illustrated=await state.plan({...input,storyVersion:1,runId:'story-run-01'});
  assert.equal(illustrated.data.storyVersion,1);
  const schemaV2=state.calls.at(-1).response_format.json_schema.schema.properties;
  assert.ok(schemaV2.graphics.items.properties.prop.enum.includes('applications'));
  assert.ok(!schema.graphics.items.properties.prop);
  assert.match(state.calls.at(-1).messages[0].content,/склейку видеодорожки/);
  const quiet=await state.plan({...input,storyVersion:1,graphics:false,runId:'press-run-03'});
  assert.equal(quiet.data.storyVersion,undefined);
  assert.deepEqual(quiet.data.scenes,[]);
  assert.deepEqual(quiet.data.graphics,[]);
  assert.doesNotMatch(state.calls.at(-1).messages[0].content,/Журнальный коллаж/);
});

// Capture Vercel's background task and simulate shared storage across
// separate imports of the handler. No network or real launch signatures.
function jobFixture(t,id) {
  const prior=process.env;
  const symbol=Symbol.for('@vercel/request-context'), old=globalThis[symbol];
  t.after(()=>{process.env=prior;if(old)globalThis[symbol]=old;else delete globalThis[symbol]});
  process.env={TELEGRAM_BOT_ID:bot,POLZA_API_KEY:'fixture',PILOT_TELEGRAM_IDS:String(id),
    SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',YAPME_JOBS_KEY:'d'.repeat(64)};
  const tasks=[],calls=[],storage=[],records=new Map();
  globalThis[symbol]={get:()=>({waitUntil(task){tasks.push(task)}})};
  const state={tasks,calls,storage,records};
  t.mock.method(globalThis,'fetch',async(url,params)=>{
    const row=JSON.parse(params.body);
    if(url.endsWith('/functions/v1/yapme-jobs')){
      storage.push(row);
      assert.match(params.headers['x-job-access'],/^[0-9a-f]{64}$/);
      const key=row.actor+row.job;
      const record=records.get(key);
      if(row.op==='finish') {
        if(state.failSave){state.failSave=false;throw Error('lost write')}
        Object.assign(record,{state:row.ok?'done':'failed',payload:row.payload});
        return Response.json({state:'saved'});
      }
      if(!record && row.op==='claim'||record?.state==='failed' && row.op==='retry' && record.attempt===1){
        const attempt=row.op==='retry'?2:1;
        records.set(key,{state:'running',attempt});
        return Response.json({state:'claimed',attempt});
      }
      return Response.json(record??{state:'missing'});
    }
    assert.ok(url.startsWith('https://polza.ai/api/v1/'));
    calls.push(row);
    return state.response();
  });
  const direct={model:'openai/gpt-6.3-astra',sceneVersion:2,artDirection:1,astraOnly:true,editorial:true,
    runId:'synthetic-run',director:true,allowRetakes:true,cutPlan:true,candidates:[],cues:['PRIVATE'],
    clock:[[0,2200]],frames:[{cue:0,image:asImage(jpg)}],background:1};
  state.plan=(changes={},fn)=>call('plan',{...direct,...changes},launch(id),{},fn);
  state.poll=(job,fn)=>call('poll',{job},launch(id),{},fn);
  return state;
}
test('Cold-start replay, lost write and concurrent polls reuse the same streamed Astra result',async t=>{
  const state=jobFixture(t,1341);
  let release;
  state.response=()=>new Promise(resolve=>{release=resolve});
  const first=await state.plan();
  assert.equal(first.code,202);
  const job=first.data.job;
  const cold=(await import(moduleURL(ai+'\n// reconnect worker'))).default;
  assert.equal((await state.poll(job,cold)).code,202);
  assert.deepEqual((await state.plan({},cold)).data,{job});
  assert.equal(state.tasks.length,1);
  assert.equal(state.calls.length,1);
  assert.equal(state.calls[0].stream,true);
  assert.equal(state.calls[0].stream_options.include_usage,true);
  const answer={cuts:[],camera:[],pairs:[],scenes:[],retakes:[],emphasis:[],corrections:[],graphics:[],illustrations:[],
    appearance:{size:7,y:70,font:'Inter',textColor:'#ffffff',accentColor:'#3344ff',animation:'words',background:'none'}};
  state.failSave=true;
  const chunk={model:'openai/gpt-6.3-astra',choices:[{delta:{content:JSON.stringify(answer)},finish_reason:'stop'}]};
  release(new Response('data: '+JSON.stringify(chunk)+'\n\ndata: [DONE]\n\n'));
  await state.tasks[0];
  const final=await state.poll(job,cold);
  assert.equal(final.code,200);
  assert.equal(final.data.modelVerified,true);
  assert.deepEqual((await state.plan()).data,final.data);
  assert.equal(state.calls.length,1);
  assert.doesNotMatch(JSON.stringify(state.storage),/PRIVATE|signature|appearance|data:image|initData|modelVerified/);
  assert.equal((await state.poll('8'.repeat(64))).code,410);
  assert.equal((await call('poll',{job},launch(1342))).code,403);
  const row=state.records.values().next().value;
  row.payload='AA'+row.payload.slice(3);
  assert.equal((await state.poll(job)).code,503);
  assert.equal(state.calls.length,1);
});
test('Disconnected upstream does not run twice. Only one explicit failed-plan retry can be claimed',async t=>{
  const state=jobFixture(t,1343);
  state.response=()=>new Response('data: {"choices":[{"delta":{"content":"{}"}}]}\n\n');
  const first=await state.plan();
  await state.tasks[0];
  const failure=await state.poll(first.data.job);
  assert.equal(failure.data.error,'provider_interrupted');
  assert.equal(failure.data.retryable,true);
  assert.deepEqual((await state.plan()).data,failure.data);
  const changes={retry:true,retryToken:failure.data.retryToken};
  assert.equal((await state.plan({...changes,runId:'different-case'})).code,429);
  assert.equal(state.calls.length,1);
  const repeated=await Promise.all([state.plan(changes),state.plan(changes)]);
  await Promise.all(state.tasks);
  assert.ok(repeated.every(r=>[202,502].includes(r.code)));
  assert.equal((await state.poll(first.data.job)).data.retryable,undefined);
  await state.plan(changes);
  assert.equal(state.calls.length,2);
});
test('105 second recording gets more than 44s. ASR result can be read from a new launch',async t=>{
  const state=jobFixture(t,1345);
  const timers=[];
  t.mock.method(AbortSignal,'timeout',ms=>{timers.push(ms);return new AbortController().signal});
  const bytes=Buffer.alloc(2917*144);
  for(let i=0;i<bytes.length;i+=144)bytes.writeUInt32BE(0xfff348c4,i);
  const input={audio:bytes.toString('base64'),duration:bytes.length/4000,background:1};
  state.response=()=>Response.json({words:[{text:'PRIVATE',start:1,end:1.55,logprob:-.1}]});
  const first=await call('asr',input,launch(1345));
  assert.equal(first.code,202);
  await state.tasks[0];
  assert.ok(timers.includes(117000));
  assert.equal((await call('asr',input,launch(1345,100))).data.words[0].text,'PRIVATE');
  assert.equal(state.calls.length,1);
  assert.doesNotMatch(JSON.stringify(state.storage),/PRIVATE|base64/);
});

test('Assembly has a separate bounded proof pass, grounded trims and real asset framing',async t=>{
  const state=fixture(t,3601);
  const model='openai/gpt-6.3-astra';
  const cues=['Всем привет.','Обычный вторник.','На экране корзина.','Товаров стало на 25% больше.','Но скидок не было.'];
  const input={style:undefined,model,runId:'assembly-01',editorial:true,astraOnly:true,director:true,
    storyVersion:1,artDirection:1,sceneVersion:2,cutPlan:true,allowRetakes:true,engine:2,autoMedia:false,
    cues,clock:cues.map((_,i)=>[i*3000, i*3000+2600]),edges:[0,1,2,3,5],locked:[2],candidates:[],
    frames:[{cue:1,image:asImage(jpg)}],assets:[{label:'Корзина',image:asImage(jpg)}]};
  const appearance={size:7,y:68,font:'Inter',textColor:'#ffffff',accentColor:'#3344ff',animation:'still',background:'none'};
  const valid={cue:0,through:1,reason:'lead'};
  const answer={omit:[valid,{cue:2,through:2,reason:'digression'},{cue:3,through:3,reason:'tail'}],
    graphics:[],appearance,emphasis:[],cuts:[],camera:[],pairs:[],scenes:[],retakes:[],corrections:[],
    placements:[{asset:0,cue:2,phrase:'корзина',zoom:175,focusX:27,focusY:32,sound:'touch',entry:'wipe'}]};
  const reply=(a,id=model)=>Response.json({model:id,choices:[{message:{parsed:a}}]});
  state.response=()=>reply(answer);
  assert.equal((await state.plan({...input,edges:[0,2,1,5]})).code,400);
  const first=await state.plan(input);
  assert.equal(first.code,200);
  assert.equal(first.data.engine,2);
  assert.deepEqual(first.data.omit,[valid]);
  assert.equal(first.data.placements[0].entry,'wipe');
  assert.equal(first.data.placements[0].sound,'touch');
  assert.deepEqual(first.data.placements[0].focus,{x:.27,y:.32,zoom:1.75});
  const schema=state.calls[0].response_format.json_schema.schema.properties;
  assert.ok(schema.omit && schema.graphics.items.properties.sound);
  assert.equal(schema.illustrations,undefined);
  assert.match(state.calls[0].messages[0].content,/референс/iu);
  assert.doesNotMatch(JSON.stringify(state.calls[0]),/assembly-01/u);
  const review={draft:[null,null,[0,2600],[3000,5600],[6000,8600]],events:[['asset',2,45,'']],duration:8950};
  const proof={...input,review,assets:undefined,frames:[{at:50,image:asImage(jpg)}]};
  const stat={cue:3,through:3,trigger:'25%',lines:['25%','больше товаров'],theme:'dark',zone:'full',kind:'stat',values:[],sound:'change'};
  const notes={graphics:[stat,{...stat,lines:['82%']}],clear:[-1,0,3,4,8],restore:[0,2,4,8],camera:[],still:[],omit:[],corrections:[],captions:'higher'};
  state.response=()=>reply(notes);
  for(const bad of [{draft:[]},{duration:70},{events:[['evil',2,50,'']]}])
    assert.equal((await state.plan({...proof,review:{...review,...bad}})).code,400);
  for(const frames of [[],[{at:0,image:'http://example.org/a'}],Array.from({length:13},(_,at)=>({at,image:asImage(jpg)}))])
    assert.equal((await state.plan({...proof,frames})).code,400);
  assert.equal(state.calls.length,1);
  const second=await state.plan(proof);
  assert.equal(second.code,200);
  assert.deepEqual(second.data.review.restore,[0]);
  assert.deepEqual(second.data.review.clear,[3,4]);
  assert.equal(second.data.review.graphics.length,1);
  assert.equal(second.data.review.graphics[0].sound,'change');
  assert.equal(state.calls[1].messages[1].content.filter(x=>x.type==='image_url').length,1);
  assert.equal(state.calls[1].messages[1].content[1].text,'Черновик, мс 50');
  assert.equal((await state.plan(proof)).code,200);
  assert.equal(state.calls.length,2);
  state.response=()=>reply(notes,'wrong/model');
  assert.equal((await state.plan({...proof,runId:'assembly-02'})).data.error,'plan_model');
});

test('A speech-only assembly is valid without a decorative quota',async t=>{
  const state=fixture(t,3602);
  const model='openai/gpt-6.3-astra',cues=['Открыл письмо.','Долго сидел.','Прочитал ещё раз.','Меня взяли.','Мама плакала.'];
  const input={style:undefined,model,runId:'assembly-03',editorial:true,astraOnly:true,director:true,
    storyVersion:1,artDirection:1,sceneVersion:2,cutPlan:true,allowRetakes:true,engine:2,
    cues,clock:cues.map((_,i)=>[i*3200,i*3200+2600]),edges:[],locked:[],candidates:[],frames:[{cue:1,image:asImage(jpg)}]};
  const appearance={size:7,y:68,font:'Inter',textColor:'#ffffff',accentColor:'#3344ff',animation:'still',background:'none'};
  const answer={omit:[{cue:1,through:2,reason:'digression'}],appearance,graphics:[],emphasis:[],cuts:[],camera:[],pairs:[],scenes:[],retakes:[],corrections:[]};
  state.response=()=>Response.json({model,choices:[{message:{parsed:answer}}]});
  const {code,data}=await state.plan(input);
  assert.equal(code,200);
  assert.deepEqual(data.omit,[]);
  assert.deepEqual(data.graphics,[]);
});

test('Assembly transport interruption preserves only closed decisions, never starts a second request',async t=>{
  const state=jobFixture(t,1844);
  const model='openai/gpt-6.3-astra';
  const base={engine:2,storyVersion:1,edges:[0,1],locked:[],candidates:[['pause',500,750]]};
  const appearance={size:7,y:70,font:'Inter',textColor:'#ffffff',accentColor:'#3344ff',animation:'words',background:'none'};
  const complete={appearance,cuts:[0],omit:[],camera:[]};
  const stream=content=>new Response('data: '+JSON.stringify({model,choices:[{delta:{content}}]})+'\n\n');
  state.response=()=>stream(JSON.stringify(complete).slice(0,-1)+',"graphics":[{"lines":["interrupted');
  const first=await state.plan(base);
  await state.tasks[0];
  const output=await state.poll(first.data.job);
  assert.equal(output.code,200);
  assert.equal(output.data.partial,true);
  assert.deepEqual(output.data.cuts,[0]);
  assert.deepEqual(output.data.graphics,[]);
  assert.equal(state.calls.length,1);
  assert.deepEqual(state.calls[0].response_format.json_schema.schema.required.slice(0,3),['appearance','cuts','omit']);
  const next={...base,runId:'second-run'};
  state.response=()=>stream('{"appearance":{');
  const failed=await state.plan(next);
  await state.tasks[1];
  const {data}=await state.poll(failed.data.job);
  assert.equal(data.error,'provider_interrupted');
  state.response=()=>Response.json({model,choices:[{message:{parsed:{...complete,graphics:[],retakes:[],corrections:[]}}}]});
  const repeated=await state.plan({...next,retry:true,retryToken:data.retryToken});
  await state.tasks[2];
  assert.equal((await state.poll(repeated.data.job)).code,200);
  assert.equal(state.calls.length,3);
  assert.equal(state.calls[2].response_format.json_schema.schema.properties.pairs,undefined);
});
