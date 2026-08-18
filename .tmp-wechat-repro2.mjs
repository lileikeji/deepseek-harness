import fs from "node:fs";
import { getUpdates } from "file:///C:/Users/15294/.dsh/profiles/web/node_modules/dsh-wechat/dist/weixin/api.js";
const auth = JSON.parse(fs.readFileSync("C:/Users/15294/.dsh-wechat/auth/token.json", "utf-8"));
let buf = "";
try { const d = JSON.parse(fs.readFileSync("C:/Users/15294/.dsh-wechat/sync-buf.json", "utf-8")); buf = d.get_updates_buf ?? ""; } catch {}
console.log("bufLen", buf.length);
const started = Date.now();
try {
  const r = await getUpdates({ baseUrl: auth.baseUrl, token: auth.token, get_updates_buf: buf, timeoutMs: 38000 });
  console.log("OK", Date.now() - started, "ret", r.ret, "msgs", (r.msgs || []).length, "bufLen", String(r.get_updates_buf || "").length);
} catch (e) {
  console.log("ERR", Date.now() - started, String(e));
  console.log("cause", e.cause?.name, e.cause?.message, e.cause?.code);
}
