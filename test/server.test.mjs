// 에뮬레이터(가짜 서버)에서 돈다: npm run test:server
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fakeStudents } from "../tools/fake.mjs";
const API = "http://127.0.0.1:5001/demo-class-finder/asia-northeast3/classFinder";
const signUp = async (email) => (await (await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "test1234", returnSecureToken: true }) })).json()).idToken;
const call = async (action, data = {}, token = "", origin = "http://localhost:4173") => {
  const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin, Authorization: `Bearer ${token}` }, body: JSON.stringify({ action, ...data }) });
  return { status: r.status, ...(await r.json()) };
};
const rows = fakeStudents().map((s) => ({ ...s, cls: String(s.cls), num: String(s.num), now: `${s.oldCls}반 ${s.oldNum}번` }));
let T, list;
const wrong = (c) => String((+c + 1) % 1000000).padStart(6, "0");

test("선생님 계정만 관리자 기능을 쓴다", async () => {
  T = await signUp("teacher@example.com");
  const other = await signUp("student@example.com");
  for (const a of ["adminGet", "adminUpload", "adminPeriod", "adminDelete"]) {
    assert.equal((await call(a)).status, 401, a);
    assert.equal((await call(a, {}, other)).status, 403, a);
  }
  assert.equal((await call("constructor", {}, T)).status, 400);
  assert.equal((await call("status", {}, "", "https://evil.example")).status, 403);
});

test("명단을 올려도 기간 전에는 맞는 정보로도 조회되지 않는다", async () => {
  assert.equal((await call("adminUpload", { rows }, T)).count, 168);
  list = (await call("adminGet", {}, T)).students;
  assert.equal(list.length, 168);
  assert.equal((await call("status")).phase, "none");
  await call("adminPeriod", { openAt: Date.now() + 1e6, closeAt: Date.now() + 2e6 }, T);
  const r = await call("lookup", list[0]);
  assert.deepEqual([r.status, r.phase, r.cls], [403, "before", undefined]);
  assert.equal((await call("adminPeriod", { openAt: Date.now() - 1e6, closeAt: Date.now() + 1e8 }, T)).ok, true);
});

test("전교생이 한꺼번에 조회해도 모두 자기 반 번호만 받는다", async () => {
  const src = new Map(rows.map((r) => [`${r.now}`, r]));
  const res = await Promise.all(list.map((s) => call("lookup", { birth: s.birth, name: s.name, code: s.code })));
  res.forEach((r, i) => {
    const want = src.get(list[i].now);
    assert.deepEqual(r, { status: 200, ok: true, name: want.name, grade: "", cls: want.cls, num: want.num });
  });
  assert.ok((await call("adminGet", {}, T)).students.every((s) => s.viewedAt && s.views === 1));
});

test("틀린 까닭을 알려 주지 않고, 한꺼번에 보내도 다섯 번에서 잠긴다", async () => {
  const s = list[3];
  const a = await call("lookup", { ...s, code: wrong(s.code) });
  const b = await call("lookup", { birth: "20120101", name: "없는학생", code: "123456" });
  assert.deepEqual([a.status, a.message], [b.status, b.message]);
  const many = await Promise.all(Array.from({ length: 12 }, (_, i) => call("lookup", { ...s, code: String(100000 + i) })));
  assert.equal(many.filter((r) => r.status === 404).length, 4);
  assert.equal(many.filter((r) => r.status === 429).length, 8);
  assert.equal((await call("lookup", s)).status, 429);
  assert.equal((await call("lookup", list[4])).status, 200);
});

test("데이터베이스를 직접 읽거나 쓸 수 없다", async () => {
  const base = "http://127.0.0.1:8080/v1/projects/demo-class-finder/databases/class-finder/documents/";
  for (const h of [{}, { Authorization: `Bearer ${T}` }]) {
    for (const p of ["settings/config", "attempts", "rosters"]) assert.equal((await fetch(base + p, { headers: h })).status, 403);
    assert.equal((await fetch(base + "settings?documentId=x", { method: "POST", headers: h, body: "{}" })).status, 403);
  }
});

test("다시 올려도 코드가 살아 있고, 지우면 조회되지 않는다", async () => {
  await call("adminUpload", { rows }, T);
  const again = (await call("adminGet", {}, T)).students;
  const code = new Map(again.map((s) => [s.now, s.code]));
  assert.equal(again.length, 168);
  assert.equal(list.filter((s) => code.get(s.now) !== s.code).length, 2); // 이름과 생년월일이 같은 두 명
  assert.equal((await call("adminDelete", {}, T)).ok, true);
  assert.equal((await call("lookup", list[5])).status, 403);
  assert.equal((await call("adminGet", {}, T)).students.length, 0);
});

test("조회가 끝나고 7일이 지나야 명단이 저절로 지워진다", async () => {
  const require = createRequire(import.meta.url);
  const { classFinderCleanup } = require("../functions/index.js");
  const { getFirestore } = require("../functions/node_modules/firebase-admin/lib/firestore");
  const config = getFirestore("class-finder").doc("settings/config");
  const ended = (days) => config.set({ closeAt: Date.now() - days * 864e5 }, { merge: true });
  await call("adminUpload", { rows }, T);
  await ended(6.9); await classFinderCleanup.run({});
  assert.equal((await call("adminGet", {}, T)).students.length, 168);
  await ended(7.1); await classFinderCleanup.run({});
  assert.equal((await config.get()).exists, false);
  assert.equal((await getFirestore("class-finder").collectionGroup("students").get()).size, 0);
});
