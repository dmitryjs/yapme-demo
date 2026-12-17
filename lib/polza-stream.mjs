// Adapt Polza's OpenAI-compatible SSE to the same completion checked by
// decode(). This layer never repeats a request or logs prompts and deltas.
const jsonLimit=2*1024*1024;
// A single output token can arrive in a 300+ byte envelope. Budget the
// repeated wire metadata separately from the answer retained in memory.
const wireLimit=8*1024*1024;

class StreamFailure extends Error {
  constructor(code) { super(code); this.code=code; }
}
function parse(text) {
  let obj;
  try { obj=JSON.parse(text); }
  catch { throw new StreamFailure('plan_json'); }
  if (!obj || typeof obj!=='object' || Array.isArray(obj)) throw new StreamFailure('plan_json');
  return obj;
}

function providerError(err) {
  return {error:{code:err?.code}};
}

export async function readStream(response, recover) {
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let bytes=0, json=false, detected=false, tail='', skipLF=false;
  let fields=[], size=0, model, id, usage, reason, content='', refusal='';
  const protocol=()=>{throw new StreamFailure('plan_json');};
  function result() {
    if (!content && !refusal && (!reason || reason==='stop')) protocol();
    const message={role:'assistant',content};
    if (refusal) message.refusal=refusal;
    return {
      object:'chat.completion',id,model,usage,
      choices:[{index:0,finish_reason:reason ?? 'stop',message}],
    };
  }
  function disconnected() {
    // Opt in only for the assembly protocol. Never recover a refusal,
    // a provider error, an unknown model or a malformed event.
    if (recover) console.warn(JSON.stringify({event:'assembly_disconnect',bytes,characters:content.length,hasModel:!!model}));
    if (recover && model && content && !refusal) {
      const parsed=recover(model,content);
      if (parsed) return {model,partial:true,choices:[{message:{parsed}}]};
    }
    throw new StreamFailure('provider_unavailable');
  }
  function dispatch() {
    if (!fields.length) return;
    const data=fields.join('\n').trim();
    fields=[];
    size=0;
    if (!data) return;
    if (data==='[DONE]') return result();
    const row=parse(data);
    // Polza may emit an error within an HTTP 200 response.
    if (row.error) return providerError(row.error);
    const choice=row.choices?.[0];
    if (choice?.error || choice?.finish_reason==='error') return providerError(choice.error);
    if (row.model) {
      if (typeof row.model!=='string' || (model && row.model!==model)) protocol();
      model=row.model;
    }
    id ??= row.id;
    if (row.usage) usage=row.usage;
    if (!choice) return; // Usage-only chunk, not another answer.
    if (choice.index!=null && choice.index!==0) protocol();
    const delta=choice.delta ?? {};
    if (reason && (delta.content || delta.refusal)) protocol();
    if (typeof delta.content==='string') content+=delta.content;
    else if (Array.isArray(delta.content)) {
      for (const part of delta.content) {
        if (part?.type==='refusal') refusal+=part.refusal || 'refusal';
        else if (['text','output_text'].includes(part?.type) && typeof part.text==='string') content+=part.text;
      }
    } else if (delta.content!=null) protocol();
    if (typeof delta.refusal==='string') refusal+=delta.refusal;
    if (content.length+refusal.length>jsonLimit) throw new StreamFailure('plan_truncated');
    if (choice.finish_reason!=null) {
      if (typeof choice.finish_reason!=='string' || (reason && reason!==choice.finish_reason)) protocol();
      reason=choice.finish_reason;
    }
  }
  function line(s) {
    if (!s) return dispatch();
    if (!s.startsWith('data:')) return; // SSE comments, event type, id and retry.
    if ((size+=s.length)>jsonLimit) throw new StreamFailure('plan_truncated');
    fields.push(s.slice(s[5]===' ' ? 6 : 5));
  }
  function consume(chunk) {
    if (!detected) {
      chunk=chunk.trimStart();
      if (!chunk) return;
      detected=true;
      json=chunk.startsWith('{'); // Non-streaming fallback, even if mislabelled.
    }
    if (json) {
      if (bytes>jsonLimit) throw new StreamFailure('plan_truncated');
      tail+=chunk;
      return;
    }
    let start=0;
    for (let i=0;i<chunk.length;i++) {
      const c=chunk[i];
      if (skipLF) {
        skipLF=false;
        if (c==='\n') { start=i+1; continue; }
      }
      if (c!=='\n' && c!=='\r') continue;
      skipLF=c==='\r';
      const done=line(tail+chunk.slice(start,i));
      tail='';
      if (done) return done;
      start=i+1;
    }
    tail+=chunk.slice(start);
    if (tail.length>jsonLimit) throw new StreamFailure('plan_truncated');
  }
  try {
    for await (const chunk of response.body ?? []) {
      if ((bytes+=chunk.byteLength)>wireLimit) throw new StreamFailure('plan_truncated');
      const done=consume(decoder.decode(chunk,{stream:true}));
      if (done) return done;
    }
    consume(decoder.decode());
  } catch (e) {
    if (e instanceof StreamFailure) throw e;
    if (e?.code==='ERR_ENCODING_INVALID_ENCODED_DATA') protocol();
    // A disconnect after finish_reason only loses optional accounting data.
    // The usual JSON, model and plan validators still run on the answer.
    if (reason) return result();
    return disconnected();
  }
  if (json) {
    const obj=parse(tail);
    return obj.error ? providerError(obj.error) : obj;
  }
  const done=line(tail) ?? dispatch();
  if (done) return done;
  if (reason) return result();
  return disconnected();
}
