import { Buffer } from "node:buffer";
import { createPublicKey, verify } from "node:crypto";

// Telegram's production key from https://core.telegram.org/bots/webapps#validating-data-for-third-party-use
const publicKey = createPublicKey({
  key: Buffer.from("302a300506032b6570032100e7bf03a2fa4602af4580703d88dda5bb59f32ed8b02a56c187fe7d34caed242d", "hex"),
  type: "spki", format: "der"
});
export function verifyTelegram(raw, botId, maxAge = 3600) {
  function check(condition) { if (!condition) throw Error("Invalid Telegram launch"); }
  check(typeof raw === "string" && raw.length < 16384 && /^\d{5,16}$/.test(botId));
  const params = new URLSearchParams(raw);
  const fields = [...params.keys()];
  check(fields.length === new Set(fields).size && fields.every(k => /^[a-z0-9_]+$/.test(k) && !/[\r\n]/.test(params.get(k))));
  const stamp = Number(params.get("auth_date"));
  const age = Date.now()/1000 - stamp;
  check(Number.isSafeInteger(stamp) && age >= -30 && age < maxAge);
  const signature = params.get("signature");
  check(typeof signature === "string" && /^[\w-]{86}(==)?$/.test(signature));
  const data = fields.filter(k => k !== "signature" && k !== "hash").sort()
    .map(k => k + "=" + params.get(k)).join("\n");
  check(verify(null, Buffer.from(botId + ":WebAppData\n" + data), publicKey, Buffer.from(signature, "base64url")));
  const id = JSON.parse(params.get("user"))?.id;
  check(Number.isSafeInteger(id) && id > 0);
  return id;
}
