export default async function health(req,res) {
  res.setHeader("Cache-Control","no-store");
  if (req.method !== "GET") return res.status(405).end();
  const url = process.env.SUPABASE_URL;
  const configured = /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) && /^\d{5,16}$/.test(process.env.TELEGRAM_BOT_ID);
  let live = false;
  try {
    if (configured) {
      // Only a functioning, protected endpoint should reject the missing session with 401.
      const reply = await fetch(url+"/functions/v1/yapme-sync", {
        method:"POST", headers:{"content-type":"application/json"}, body:'{"action":"session"}',
        redirect:"error", signal:AbortSignal.timeout(6000)
      });
      live = reply.status===401 && (await reply.json()).error==="unavailable";
    }
  } catch { /* do not expose credentials or vendor logs */ }
  return res.status(live ? 200 : 503).json({studio:"YAPme",sync:live});
}
