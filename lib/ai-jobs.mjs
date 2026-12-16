import {createHmac,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {waitUntil} from '@vercel/functions';

const mac=(secret,text)=>createHmac('sha256',secret).update('yapme:jobs:'+text).digest('hex');
export const validTicket=value=>typeof value==='string' && /^[a-f0-9]{64}$/.test(value);

// Hash the client request, not server-side prompt text which can change
// between submitting and reopening a project. No Telegram launch/session data.
export function ticketFor(uid,model,input) {
  const {initData,retry,retryToken,background,...fields}=input;
  const data=input.action==='asr' ? input.audio : JSON.stringify(fields,(_k,v)=>
    v && typeof v==='object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
  return mac(process.env.YAPME_JOBS_KEY,JSON.stringify([uid,model,input.action,data]));
}
export function jobStore(uid,job,limit) {
  const base=process.env.SUPABASE_URL;
  const secret=process.env.YAPME_JOBS_KEY;
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(base) || !validTicket(secret) || !validTicket(job)) throw Error('job_config');
  const actor=mac(secret,'user:'+uid);
  const access=mac(secret,'access');
  const key=attempt=>Buffer.from(mac(secret,'result:'+actor+':'+job+':'+attempt),'hex');
  async function rpc(op,fields={}) {
    const response=await fetch(base+'/functions/v1/yapme-jobs',{
      method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6500),
      headers:{'content-type':'application/json','x-job-access':access},
      body:JSON.stringify({op,actor,job,limit,...fields})
    });
    if(!response.ok) throw Error('job_store');
    const data=await response.json();
    if(!data?.state) throw Error('job_store');
    return data;
  }
  async function finish(attempt,reply) {
    const iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',key(attempt),iv);
    const bytes=Buffer.concat([cipher.update(JSON.stringify(reply)),cipher.final()]);
    const payload=Buffer.concat([iv,cipher.getAuthTag(),bytes]).toString('base64');
    // Only the result write is retried, never the billable generation.
    for(const pause of [0,500,1800,4200]) {
      if(pause) await delay(pause);
      try {
        const saved=await rpc('finish',{ok:reply.status===200,attempt,payload});
        if(saved.state==='saved')return;
      } catch {}
    }
    throw Error('job_persistence');
  }
  function open({payload,attempt}) {
    const bytes=Buffer.from(payload,'base64');
    const cipher=createDecipheriv('aes-256-gcm',key(attempt),bytes.subarray(0,12));
    cipher.setAuthTag(bytes.subarray(12,28));
    return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString());
  }
  return {rpc,open,finish};
}

// Only a successful atomic claim gets to run. The server may finish even
// when Telegram suspends the webview or the first 202 response is lost.
export async function serveJob({uid,job,limit,op,work,expired},res) {
  const send=(status,body)=>res.status(status).json(body);
  try {
    const store=jobStore(uid,job,limit);
    const record=await store.rpc(op);
    switch (record.state) {
      case 'claimed': {
        if(!work || op==='poll' || ![1,2].includes(record.attempt)) throw Error();
        const task=Promise.resolve().then(()=>work(record.attempt))
          .then(reply=>store.finish(record.attempt,reply))
          .catch(()=>console.warn(JSON.stringify({event:'job',code:'job_persistence'})));
        waitUntil(task);
        return send(202,{job});
      }
      case 'running':return send(202,{job});
      case 'failed':
      case 'done': {
        const {status,body}=store.open(record);
        return send(status,body);
      }
      case 'expired':return send(504,expired(record.attempt));
      case 'missing':return send(410,{error:'job_missing'});
      case 'limit':return send(429,{error:'limit'});
      default:throw Error();
    }
  } catch {
    console.warn(JSON.stringify({event:'job',code:'job_busy',op}));
    return send(503,{error:'job_busy'});
  }
}
