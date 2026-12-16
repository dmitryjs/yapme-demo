import test from 'node:test';
import assert from 'node:assert/strict';
import {readStream} from '../lib/polza-stream.mjs';

const model='openai/gpt-6.3-astra';
const event=data=>'data: '+JSON.stringify(data)+'\n\n';
const chunk=(delta,finish_reason=null)=>event({id:'gen_test',model,choices:[{index:0,delta,finish_reason}]});
const done='data: [DONE]\n\n';
const text='{"text":"Привет 🌍"}';
const usage={cost_rub:3.26,total_tokens:101};
function stream(...parts) {
  return {body:(async function*(){
    for (const part of parts) {
      if (part instanceof Error) throw part;
      yield Buffer.from(part);
    }
  })()};
}

test('Polza SSE handles single byte packets, Cyrillic, CRLF, comments, blank choices and usage before DONE',async()=>{
  const body='\ufeff: keepalive\n\n' + chunk({role:'assistant',content:null}) +
    chunk({content:'{"text":"При'})+chunk({content:'вет 🌍"}'})+
    event({choices:[],usage})+done;
  const bytes=Buffer.from(body.replaceAll('\n','\r\n'));
  const r=await readStream(stream(...Array.from(bytes,b=>[b])));
  assert.equal(r.model,model);
  assert.equal(r.id,'gen_test');
  assert.deepEqual(r.usage,usage);
  assert.deepEqual(r.choices,[{index:0,message:{role:'assistant',content:text},finish_reason:'stop'}]);
});

test('Finish and usage are separate events; ignore reasoning and stop at DONE even when socket stays open',async()=>{
  let closed=false;
  async function* body(){
    try {
      yield Buffer.from(chunk({reasoning:'unneeded',content:''})+chunk({content:text})+chunk({},'stop'));
      yield Buffer.from(event({choices:[],usage})+done);
      assert.fail('must not keep reading');
    } finally {closed=true;}
  }
  const r=await readStream({body:body()});
  assert.equal(closed,true);
  assert.deepEqual(r.usage,usage);
  assert.equal(r.choices[0].message.content,text);
  assert.ok(!JSON.stringify(r).includes('unneeded'));
});

test('Accept multiline data and CR-only framing, including an unterminated final DONE',async()=>{
  const body='event: message\rid: z\rdata: {"model":"'+model+'",\rdata:"choices":[{"delta":{"content":"{}"}}]}\r\rdata:[DONE]';
  assert.equal((await readStream(stream(body))).choices[0].message.content,'{}');
});

test('An interrupted response is never accepted on syntactically valid text alone',async()=>{
  const partial=chunk({content:text});
  const failure=Error('private request failed');
  for (const r of [stream(),stream(partial),stream(partial,failure),stream(': ping\n\n',failure)]) {
    await assert.rejects(readStream(r),{code:'provider_unavailable',message:'provider_unavailable'});
  }
  for (const r of [stream(partial,chunk({},'stop')),stream(partial,chunk({},'stop'),failure)]) {
    assert.equal((await readStream(r)).choices[0].message.content,text);
  }
});

test('No result on a provider error even when it follows text inside an HTTP 200 response',async()=>{
  const error={code:'TOO_MANY_REQUESTS',message:'private'};
  for (const row of [{error,choices:[{delta:{},finish_reason:'error'}]},{choices:[{error}]}]) {
    const r=await readStream(stream(chunk({content:text}),event(row),done));
    assert.deepEqual(r,{error:{code:error.code}});
  }
});

test('Forward refusals, token limits and content filter to the plan validator',async()=>{
  const no=await readStream(stream(chunk({refusal:'no'}),chunk({refusal:'pe'},'stop'),done));
  assert.equal(no.choices[0].message.refusal,'nope');
  const arr=await readStream(stream(chunk({content:[{type:'text',text:'{'},{type:'output_text',text:'}'}]}),done));
  assert.equal(arr.choices[0].message.content,'{}');
  for (const reason of ['length','max_tokens','content_filter']) {
    assert.equal((await readStream(stream(chunk({},reason),done))).choices[0].finish_reason,reason);
  }
});

test('Plain JSON responses with missing or incorrect content type still work',async()=>{
  const answer={model,choices:[{message:{parsed:{cuts:[]}},finish_reason:'stop'}],usage};
  const json=JSON.stringify(answer);
  assert.deepEqual(await readStream(stream('  \n',json.slice(0,2),json.slice(2))),answer);
  assert.deepEqual(await readStream(new Response(json,{headers:{'content-type':'text/event-stream'}})),answer);
  assert.deepEqual(await readStream(Response.json({error:{code:'BAD_REQUEST',message:'private'}})),{error:{code:'BAD_REQUEST'}});
});

test('Malformed envelope, swapped model and oversized answers are rejected without private excerpts',async()=>{
  for (const body of ['data: {"private":\n\n','{"private":',done,
    chunk({content:'{'})+event({model:'other',choices:[{delta:{content:'}'}}]})+done]) {
    await assert.rejects(readStream(stream(body)),{code:'plan_json',message:'plan_json'});
  }
  await assert.rejects(readStream(stream('{',' '.repeat(2*1024*1024))),{code:'plan_truncated'});
  await assert.rejects(readStream(stream('data: ',' '.repeat(2*1024*1024))),{code:'plan_truncated'});
});
