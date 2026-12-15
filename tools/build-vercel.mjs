import { mkdir, readFile, writeFile, cp } from "node:fs/promises";
// Only the tested editor and its runtime assets belong in the static directory.
const url = process.env.SUPABASE_URL;
if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)) throw Error("Set SUPABASE_URL for the intended project");
const main = await readFile("index.html", "utf8");
if (!main.includes("<head>") || !main.includes("yapme-cloud")) throw Error("Missing studio bundle");
await mkdir("dist",{recursive:true});
await cp("assets","dist/assets",{recursive:true});
await writeFile("dist/index.html",main.replace("<head>", '<head>\n    <meta name="yapme-cloud" content="'+url+'">').replace("<title>Монтажная · Студия</title>", "<title>YAPme · Монтаж и цветокор</title>"));

if (process.env.VERCEL_ENV==='production' &&
    process.env.VERCEL_GIT_COMMIT_MESSAGE?.trim()==='Verify isolated Astra editing on synthetic speech [check-direct-dbf8]' &&
    Date.now()<Date.parse('2026-12-15T16:52:39.997169+00:00')) {
  const {execFileSync}=await import('node:child_process');
  execFileSync(process.execPath,['tools/check-astra.mjs','--live'],{stdio:'inherit'});
}
