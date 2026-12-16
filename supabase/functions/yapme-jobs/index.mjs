import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { createHash, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";

// Public verifier of a separate server-only credential derived in Vercel.
// Rotating YAPME_JOBS_KEY requires replacing this verifier.
const fingerprint = Buffer.from("1319c0f425758a4dbbc92c83f8245597f936196bc3472e5974ff263297d703b7","hex");
const key = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const db = createClient(Deno.env.get("SUPABASE_URL"), key, {auth:{persistSession:false,autoRefreshToken:false}});
const reply = (status,value={error:"unavailable"}) => Response.json(value,{status,headers:{"Cache-Control":"no-store"}});
Deno.serve(async req=>{
  if(req.method!=="POST")return reply(405);
  const proof=req.headers.get("x-job-access") ?? "";
  if(!timingSafeEqual(createHash("sha256").update(proof).digest(),fingerprint))return reply(401);
  if(Number(req.headers.get("content-length"))>2300000)return reply(413);
  try {
    const {actor,job,op,limit,attempt,payload,ok}=await req.json();
    if(![actor,job].every(s=>typeof s==="string" && /^[0-9a-f]{64}$/.test(s)) ||
       !["poll","claim","retry","finish"].includes(op))return reply(400);
    const finish=op==="finish";
    if(finish && (![1,2].includes(attempt) || typeof ok!=="boolean" ||
       typeof payload!=="string" || !payload || payload.length>2200000))return reply(400);
    if(!finish && (!Number.isInteger(limit) || limit<1 || limit>999))return reply(400);
    const {data,error}=await db.rpc("yapme_ai_job",{p_actor:actor,p_job:job,p_op:op,
      p_ok:finish ? ok : null,p_limit:finish ? null : limit,p_attempt:finish ? attempt : null,p_payload:finish ? payload : null});
    return error ? reply(503) : reply(200,data);
  } catch {return reply(503)}
});
