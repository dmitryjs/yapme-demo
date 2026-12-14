import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { createHash, randomBytes } from "node:crypto";
import { Buffer } from "node:buffer";
import { verifyTelegram } from "./telegram.mjs";

const botId = "9211458283";
const key = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const db = createClient(Deno.env.get("SUPABASE_URL"), key, {auth:{persistSession:false,autoRefreshToken:false}});
const storage = db.storage.from("yapme-private");
const sha = data => createHash("sha256").update(data).digest("hex");
const headers = {
  "Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"content-type, x-yapme-session",
  "Access-Control-Allow-Methods":"POST, OPTIONS", "Cache-Control":"private, no-store"
};
const reply = (value, status=200) => Response.json(value, {status, headers});
const deny = (status=400) => reply({error:"unavailable"},status);
function result({error,data}) { if (error) throw Error(error.code || "storage"); return data; }

async function login(input) {
  let id;
  try { id = verifyTelegram(input, botId, 600); } catch { return deny(401); }
  const proof = sha(Buffer.from(new URLSearchParams(input).get("signature"), "base64url"));
  const token = randomBytes(32).toString("hex");
  result(await db.from("yapme_accounts").upsert({telegram_id:id},{ignoreDuplicates:true}));
  result(await db.from("yapme_sessions").delete().lt("expires_at",new Date().toISOString()));
  const saved = await db.from("yapme_sessions").insert({owner_id:id, token_hash:sha(token), proof_hash:proof});
  if (saved.error?.code === "23505") return deny(409);
  result(saved);
  return reply({uid:id,token});
}

async function handle(req) {
  if (req.method === "OPTIONS") return new Response(null,{status:204,headers});
  if (req.method !== "POST") return deny(405);
  if (!req.headers.get("content-type")?.startsWith("application/json")) return deny(415);
  if (Number(req.headers.get("content-length")) > 3600000) return deny(413);
  const input = await req.json().catch(() => null);
  if (!input || typeof input !== "object") return deny();
  const {action,kind,id,updated,meta,payload,hashes} = input;
  if (action === "login") return login(input.initData);
  const token = req.headers.get("x-yapme-session");
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return deny(401);
  const auth = result(await db.from("yapme_sessions").select("owner_id")
    .eq("token_hash",sha(token)).gt("expires_at",new Date().toISOString()).maybeSingle());
  if (!auth) return deny(401);
  const uid = auth.owner_id;
  if (action === "session") return reply({uid});
  // Object paths are always server constructed, including for signed downloads.
  if (action === "upload" || action === "download") {
    if (!Array.isArray(hashes) || hashes.length < 1 || hashes.length > 8 ||
      !hashes.every(h=>typeof h==="string" && /^[a-f0-9]{64}$/.test(h))) return deny();
    const urls = await Promise.all(hashes.map(async hash => {
      const path = uid+"/"+hash;
      if (action === "download") return result(await storage.createSignedUrl(path, 300)).signedUrl;
      const check = await storage.exists(path);
      if (check.data) return null;
      return result(await storage.createSignedUploadUrl(path, {upsert:false})).signedUrl;
    }));
    return reply({urls});
  }
  if (!["project","material","profile","export"].includes(kind)) return deny();
  if (action === "index") {
    const start = input.start ?? 0;
    if (!Number.isSafeInteger(start) || start < 0 || start>100000) return deny();
    return reply(result(await db.from("yapme_items").select("id,updated,meta")
      .eq("owner_id",uid).eq("kind",kind).order("updated",{ascending:false}).order("id").range(start,start+19)));
  }
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(id)) return deny();
  if (action === "read") {
    return reply(result(await db.from("yapme_items").select("payload,updated")
      .eq("owner_id",uid).eq("kind",kind).eq("id",id).maybeSingle()));
  }
  if (action === "write") {
    if (!Number.isSafeInteger(updated) || updated <= 0 || updated > Date.now()+86400000 ||
        !meta || !payload || typeof meta!=="object" || typeof payload!=="object" ||
        JSON.stringify(meta).length>95000 || JSON.stringify(payload).length>3200000) return deny();
    const written = result(await db.rpc("yapme_write",{p_owner:uid,p_kind:kind,p_id:id,p_updated:updated,p_meta:meta,p_payload:payload}));
    return written ? reply({ok:true}) : deny(409);
  }
  return deny();
}
Deno.serve(async req => {
  try { return await handle(req); }
  catch { return deny(503); }
});
