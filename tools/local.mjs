// 내 컴퓨터에서 가짜 자료로 돌려 보기: npm run local
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fakeStudents } from "./fake.mjs";

const ROOT = new URL("..", import.meta.url).pathname, PORT = 4173;
const API = "http://127.0.0.1:5001/demo-class-finder/asia-northeast3/classFinder";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
createServer(async (req, res) => {
  const path = normalize(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html");
  try {
    if (!TYPES[extname(path)]) throw 0;
    const body = await readFile(join(ROOT, path));
    res.writeHead(200, { "Content-Type": TYPES[extname(path)] + "; charset=utf-8", "Cache-Control": "no-store" }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(PORT, "127.0.0.1");

const account = { email: "teacher@example.com", password: "test1234", returnSecureToken: true };
const { idToken } = await (await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(account) })).json();
const call = async (action, data = {}) => (await fetch(API, {
  method: "POST", headers: { "Content-Type": "application/json", Origin: `http://localhost:${PORT}`, Authorization: `Bearer ${idToken}` },
  body: JSON.stringify({ action, ...data }) })).json();
if (process.env.EMPTY !== "1") {
  await call("adminUpload", { rows: fakeStudents().map((s) => ({ ...s, cls: String(s.cls), num: String(s.num), now: `${s.oldCls}반 ${s.oldNum}번` })) });
  await call("adminPeriod", { openAt: Date.now() - 6e4, closeAt: Date.now() + 7 * 864e5 });
  const s = (await call("adminGet")).students[0];
  console.log(`시험용 학생: ${s.birth} ${s.name} ${s.code}`);
}
console.log(`학생 화면   http://localhost:${PORT}/`);
console.log(`관리자 화면 http://localhost:${PORT}/admin.html  (${account.email} / ${account.password})`);
setInterval(() => {}, 1e6);
