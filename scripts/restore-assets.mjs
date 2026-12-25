// Binary brand assets are stored base64-encoded (assets-b64/) so the repo
// snapshot stays text-only; this restores them into public/ before dev/build.
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
mkdirSync("public", { recursive: true });
for (const name of readdirSync("assets-b64")) {
  if (!name.endsWith(".png.b64")) continue;
  const b64 = readFileSync(`assets-b64/${name}`, "utf8").replace(/\s/g, "");
  writeFileSync(`public/${name.slice(0, -4)}`, Buffer.from(b64, "base64"));
}
console.log("brand assets restored to public/");
