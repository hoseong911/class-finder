import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readBook, guessColumns, readRows, parseBirth } from "../sheet.js";
import { fakeStudents, fakeBook } from "../tools/fake.mjs";
const require = createRequire(import.meta.url);
const XLSX = require("../vendor/xlsx.full.min.js");
const C = require("../functions/core.js");

const row = (o = {}) => ({ name: "김가람", birth: "20120305", cls: "2", num: "15", grade: "", now: "", ...o });
const book = (...sheets) => {
  const wb = XLSX.utils.book_new();
  sheets.forEach((a, i) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a, { cellDates: false }), "s" + i));
  return readBook(XLSX, XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
};

test("가짜 엑셀을 읽으면 원래 명단이 그대로 나온다", () => {
  const src = fakeStudents(), b = readBook(XLSX, fakeBook(src));
  const rows = readRows(XLSX, b, guessColumns(b.columns));
  assert.deepEqual(rows.map((r) => [r.name, r.birth, r.cls, r.num, r.now]),
    src.map((s) => [s.name, s.birth, String(s.cls), String(s.num), `${s.oldCls}반 ${s.oldNum}번`]));
  assert.deepEqual(C.buildRoster(rows).errors, []);
});

test("반마다 시트가 나뉘고, 단위가 붙고, 빈 줄과 되풀이된 머리줄이 있어도 읽는다", () => {
  const h = ["학년", "반", "번호", "성명", "생년월일"];
  const b = book([h, ["2학년", "1반", "3번", "김가람", "2012.3.5"], [], h, ["2", "1", "4", "이나온", "120406"]],
    [h, [2, 2, 1, "박다솔", 20120507]], [["안내문"]]);
  assert.deepEqual(b.skipped, ["s2"]);
  assert.deepEqual(readRows(XLSX, b, guessColumns(b.columns)).map((r) => [r.grade, r.cls, r.num, r.name, r.birth]), [
    ["2", "1", "3", "김가람", "20120305"], ["2", "1", "4", "이나온", "20120406"], ["2", "2", "1", "박다솔", "20120507"]]);
});

test("생년월일 모양", () => {
  const t = (v) => parseBirth(XLSX, { t: "s", v });
  for (const v of ["20120305", "2012-03-05", "2012. 3. 5.", "2012/3/5", "2012년 3월 5일", "120305", "12.3.5"]) assert.equal(t(v), "20120305", v);
  assert.equal(parseBirth(XLSX, { t: "n", v: 40973, z: "yyyy-mm-dd" }), "20120305");
  assert.equal(C.validBirth("20120230"), false);
  assert.equal(C.validBirth("40973"), false);
});

test("이름 견주기", () => {
  assert.equal(C.matchName("김 가람"), C.matchName("김가람"));
  assert.equal(C.matchName("김가람A"), C.matchName("김가람"));
  assert.equal(C.matchName("김가람".normalize("NFD")), C.matchName("김가람"));
  assert.notEqual(C.matchName("김가람"), C.matchName("김가온"));
});

test("같은 자리 두 명, 빈칸, 잘못된 날짜는 막는다", () => {
  assert.match(C.buildRoster([row(), row({ name: "이나온" })]).errors[0], /두 명/);
  assert.equal(C.buildRoster([row({ birth: "2012" }), row({ num: "" }), row({ name: "", num: "7" })]).errors.length, 3);
  assert.equal(C.buildRoster([]).errors.length, 1);
});

test("다시 올리면 코드가 유지되고, 구별할 수 없는 동명이인만 새 코드를 받는다", () => {
  const a = C.buildRoster([row(), row({ name: "이나온", num: "1" })]).students.map((s) => ({ ...s, viewedAt: 5, views: 1 }));
  const b = C.buildRoster([row({ num: "16" }), row({ name: "이나온", num: "1" })], a).students;
  assert.deepEqual(b.map((s) => s.code), a.map((s) => s.code));
  assert.deepEqual(b.map((s) => s.viewedAt), [null, 5]);
  const twins = C.buildRoster([row(), row({ num: "3" })], a).students;
  assert.equal(new Set([...twins.map((s) => s.code), a[0].code]).size, 3);
});

test("조회 기간", () => {
  const c = { rosterId: "r", openAt: 10, closeAt: 20 };
  assert.deepEqual([5, 10, 19, 20].map((t) => C.phaseOf(c, t)), ["before", "open", "open", "closed"]);
  assert.equal(C.phaseOf({ openAt: 1, closeAt: 20 }, 10), "none");
});
