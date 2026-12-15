// Temporary integration test, locked to one exact request and one private client.
// No stored footage, user identifiers, service access or general-purpose requests.
import { createHash } from 'node:crypto';
import {prepare,invoke,decode} from './ai.mjs';
let used=false;
const sha=s=>createHash('sha256').update(s).digest('hex');
export default async function test(req,res){
  res.setHeader('Cache-Control','private, no-store');
  const body=typeof req.body==='string'?req.body:JSON.stringify(req.body);
  if(used||Date.now()>Date.parse('2026-12-15T17:28:24.543Z')||req.method!=='POST'||
    sha(String(req.headers['x-yapme-verification']))!=='d89cd488d69fd9caef15921610f8434fe41bdafb96f3daf2e770d5b1990cd9be'||sha(body??'')!=='57a8b90c4da903fc2df4be72885a6d6af0e792e575de596442a9f1eafb50f56c')
    return res.status(404).end();
  used=true;
  const start=Date.now();
  try{
    const input=JSON.parse(body);
    const {path,body:payload}=prepare('plan',input.model,input);
    const result=await invoke(path,JSON.stringify(payload),process.env.POLZA_API_KEY.trim(),'plan',true);
    const plan=decode('plan',input.model,input,result);
    res.status(200).json({plan,ms:Date.now()-start,rub:result.usage?.cost_rub});
  }catch(e){res.status(502).json({error:/^[a-z_]{1,28}$/.test(e?.code)?e.code:'probe_error'});}
}
