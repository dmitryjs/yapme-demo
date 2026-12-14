import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { createHmac } from "node:crypto";

const key = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const db = createClient(Deno.env.get("SUPABASE_URL"), key, {auth:{persistSession:false,autoRefreshToken:false}});
const origins = ["https://yapme-studio.vercel.app", "https://dmitryjs.github.io"];
const path = ["open","upload","selected","setup","start","ready","export_start","export_done"];
const allowed = [...path,"upload_error","edit_error","export_error","chat_revision","revision_error","ai_fallback",
  "draft_ready","draft_edit","draft_confirm","suggestion","materials"];

Deno.serve(async req => {
  const origin = req.headers.get("origin");
  if (!origins.includes(origin)) return new Response(null, {status:403});
  const headers = {
    "Access-Control-Allow-Origin":origin, "Access-Control-Allow-Headers":"content-type",
    "Access-Control-Allow-Methods":"POST, OPTIONS", "Cache-Control":"private, no-store", Vary:"Origin",
  };
  const reply = status => new Response(null, {status, headers});
  if (req.method === "OPTIONS") return reply(204);
  if (req.method !== "POST") return reply(405);
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json") return reply(415);
  if (Number(req.headers.get("content-length")) > 1024) return reply(413);
  try {
    let n = 0;
    const decoder = new TextDecoder();
    let raw = "";
    for await (const chunk of req.body) {
      if ((n += chunk.length) > 1024) return reply(413);
      raw += decoder.decode(chunk, {stream:true});
    }
    const input = JSON.parse(raw + decoder.decode());
    if (!input || Object.keys(input).some(k => !["proof","mode","events","reached"].includes(k))) return reply(400);
    const {proof,mode,events,reached} = input;
    if (typeof proof !== "string" || !/^[0-9a-f]{64}$/.test(proof)) return reply(401);
    if (!Array.isArray(events) || events.length > allowed.length || new Set(events).size !== events.length ||
        !events.every(e => allowed.includes(e)) || ![null,"template","chat","grade"].includes(mode) ||
        (mode && !events.includes("start")) || !Number.isInteger(reached) || reached < 1 || reached > path.length ||
        !path.slice(0,reached).every(s => events.includes(s))) return reply(400);
    // Session only issued by yapme-sync after verifying Telegram's Ed25519
    // signature. RPC checks its lifetime atomically. No token, ID or proof is
    // persisted in analytics; one opaque HMAC per verified launch.
    const fingerprint = createHmac("sha256",key).update("yapme-funnel:v1:"+proof).digest("hex");
    const {error,data} = await db.rpc("yapme_track",{
      p_proof:proof, p_session:fingerprint, p_mode:mode, p_steps:events, p_reached:reached,
    });
    return reply(error ? 503 : data === true ? 204 : 401);
  } catch (e) {
    return reply(e instanceof SyntaxError ? 400 : 503);
  }
});
