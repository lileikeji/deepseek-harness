import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
const auth = JSON.parse(fs.readFileSync("C:/Users/15294/.dsh-wechat/auth/token.json", "utf-8"));
const storageDir = "C:/Users/15294/.dsh-wechat";
let getUpdatesBuf = "";
try { const d = JSON.parse(fs.readFileSync(path.join(storageDir, "sync-buf.json"), "utf-8")); getUpdatesBuf = d.get_updates_buf ?? ""; } catch {}
console.log("buf length:", getUpdatesBuf.length);
function randomWechatUin() { const n = crypto.randomBytes(4).readUInt32BE(0); return Buffer.from(String(n), "utf-8").toString("base64"); }
function buildHeaders(opts) {
  const headers = { "Content-Type": "application/json", AuthorizationType: "ilink_bot_token", "X-WECHAT-UIN": randomWechatUin() };
  if (opts.body) headers["Content-Length"] = String(Buffer.byteLength(opts.body, "utf-8"));
  if (opts.token?.trim()) headers["Authorization"] = `Bearer ${opts.token.trim()}`;
  return headers;
}
const url = `${auth.baseUrl.replace(/\/$/, "")}/ilink/bot/getupdates`;
const payload = { get_updates_buf: getUpdatesBuf, base_info: { channel_version: "1.0.2" } };
const bodyStr = JSON.stringify(payload);
console.log("body bytes:", Buffer.byteLength(bodyStr, "utf-8"));
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 38_000);
try {
  const res = await fetch(url, { method: "POST", headers: buildHeaders({ token: auth.token, body: bodyStr }), body: bodyStr, signal: controller.signal });
  clearTimeout(timer);
  const text = await res.text();
  console.log("HTTP", res.status, "len", text.length, "head", text.slice(0, 200));
} catch (err) {
  clearTimeout(timer);
  console.log("ERR name:", err.name, "code:", err.code);
  console.log("ERR msg:", String(err));
  console.log("cause name:", err.cause?.name, "code:", err.cause?.code, "msg:", err.cause?.message);
  console.log("cause stack:", err.cause?.stack?.split("\n").slice(0, 6).join("\n"));
}
