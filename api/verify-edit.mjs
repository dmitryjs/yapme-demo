// Temporary 27s private fixture. No stored sample media or text.
import { createHash, createHmac } from 'node:crypto';
import {prepare,invoke,decode,models} from './ai.mjs';
import { illustrate } from '../lib/director.mjs';
import { publicImageSubjects, findPublicImage } from '../lib/public-media.mjs';
const used=new Set();
const sha=s=>createHash('sha256').update(s).digest('hex');
const tokens=['5935bf1f67cf02f58bc57cd875c44b82ca1d3d01a6d3eca149cf81fe3102058c','b93106d1532896f3161679d3b340a6b755f4dd4dff7039088dada9db084dcad5'];
const fingerprint=words=>createHmac('sha256',process.env.POLZA_API_KEY).update('test-27s-'+words.join('').toLowerCase().replace(/[^a-zа-яё0-9]/gu,'')).digest('hex');
export default async function integration(req,res){
  res.setHeader('Cache-Control','private, no-store');
  const id=tokens.indexOf(sha(String(req.headers['x-yapme-verification'])));
  if(id<0||used.has(id)||Date.now()>Date.parse('2026-12-15T17:49:12.478Z')||req.method!=='POST')
    return res.status(404).end();
  const input=typeof req.body==='string'?JSON.parse(req.body):req.body;
  if(!id && sha(JSON.stringify(input))!=='1ed2f61ae1024e4ee5f044fe0c494e8d3aa7c5a795e2196fe4392890b4d1b1ed')return res.status(404).end();
  if(id && (input?.editorial!==true || input?.astraOnly!==true || !Array.isArray(input?.cues) ||
     input?.clock?.at(-1)?.[1]>28000 || input.proof!==fingerprint(input.cues))) return res.status(404).end();
  used.add(id);
  const start=Date.now();
  try{
    const action=id?'plan':'asr', model=id?'openai/gpt-6.3-astra':'openai/whisper-1';
    const {path,body}=prepare(action,model,input);
    let result;
    if(id) result=await invoke(path,JSON.stringify(body),process.env.POLZA_API_KEY.trim(),action,true);
    else {
      const resp=await fetch('https://polza.ai/api/v1/audio/transcriptions',{method:'POST',headers:{Authorization:'Bearer '+process.env.POLZA_API_KEY.trim(),'Content-Type':'application/json'},body:JSON.stringify({...body,file:input.audio}),signal:AbortSignal.timeout(32000),redirect:'error'});
      result=await resp.json();
      if(!resp.ok||result.error)return res.status(502).json({status:resp.status,ms:Date.now()-start,kind:result?.error?.code?.match?.(/^[A-Z_]{1,28}$/)?.[0]});
    }
    const plan=decode(action,model,input,result);
    if(id)await illustrate(plan,{...input,autoMedia:true,brief:''},publicImageSubjects,findPublicImage);
    res.status(200).json({plan,proof:id?undefined:fingerprint(plan.words.map(w=>w.text)),ms:Date.now()-start,rub:result.usage?.cost_rub});
  }catch(e){res.status(502).json({error:/^[a-z_]{1,28}$/.test(e?.code)?e.code:'probe_error'});}
}
