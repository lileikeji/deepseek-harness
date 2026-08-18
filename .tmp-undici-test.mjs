import fs from "node:fs";
import crypto from "node:crypto";
import { fetch } from "file:///C:/Users/15294/.dsh/profiles/web/node_modules/undici/index.js";
const auth = JSON.parse(fs.readFileSync("C:/Users/15294/.dsh-wechat/auth/token.json", "utf-8"));
let buf = "";
try { const d = JSON.parse(fs.readFileSync("C:/Users/15294/.dsh-wechat/sync-buf.json", "utf-8")); buf = d.get_updates_buf ?? ""; } catch {}
function randomWechatUin() { const n = crypto.randomBytes(4).readUInt32BE(0); return Buffer.from(String(n), "utf-8").toString("base64"); }
const headers = { "Content-Type": "application/json", AuthorizationType: "ilink_bot_token", "X-WECHAT-UIN": randomWechatUin() };
const payload = { get_updates_buf: buf, base_info: { channel_version: "1.0.2" } };
const bodyStr = JSON.stringify(payload);
headers["Content-Length"] = String(Buffer.byteLength(bodyStr, "utf-8"));
headers["Authorization"] = `Bearer ${auth.token.trim()}`;
const url = `${auth.baseUrl.replace(/\/$/, "")}/ilink/bot/getupdates`;
console.log("undici fetch type:", typeof fetch, "bodyLen:", bodyStr.length, "header:", headers["Content-Length"]);
try {
  const res = await fetch(url, { method: "POST", headers, body: bodyStr, signal: AbortSignal.timeout(20000) });
  const text = await res.text();
  console.log("HTTP", res.status, "len", text.length, "head", text.slice(0, 120));
} catch (err) {
  console.log("ERR", String(err));
  console.log("cause", err.cause?.name, err.cause?.message);
  console.log("stack", (err.stack||"").split("\n").slice(0,8).join("\n"));
}
