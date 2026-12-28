// 가짜 반편성 명단. 이름과 생년월일은 모두 지어낸 것이다. 언제 돌려도 같은 명단이 나온다.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { writeFileSync } from "node:fs";
const XLSX = createRequire(import.meta.url)("../vendor/xlsx.full.min.js");

export function fakeStudents(classes = 6, perClass = 28) {
  let seed = 20270302;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const pick = (s) => { const a = s.split(" "); return a[rnd(a.length)]; };
  const out = [];
  for (let i = 0; i < classes * perClass; i++) {
    out.push({
      name: pick("김 이 박 최 정 강 조 윤 장 임 한 오 서 신 권") + pick("가 나 다 도 라 마 보 새 소 아 온 유 지 태 하") + pick("람 늘 온 빛 솔 울 별 윤 린 결 준 슬 찬 봄 율"),
      birth: `2012${String(1 + rnd(12)).padStart(2, "0")}${String(1 + rnd(28)).padStart(2, "0")}`,
      oldCls: 1 + Math.floor(i / perClass), oldNum: 1 + (i % perClass),
    });
  }
  // 이름과 생년월일이 모두 같은 두 학생
  out[40] = { ...out[40], name: "김하늘", birth: "20120305" };
  out[90] = { ...out[90], name: "김하늘", birth: "20120305" };
  const order = out.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = rnd(i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  order.forEach((who, i) => { out[who].cls = 1 + (i % classes); out[who].num = 1 + Math.floor(i / classes); });
  return out;
}

export function fakeBook(students = fakeStudents()) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["2027학년도 반편성 결과(가짜 자료)"], [],
    ["현재 반", "현재 번호", "이름", "생년월일", "새 반", "새 번호"],
    ...students.map((s) => [s.oldCls, s.oldNum, s.name, s.birth, s.cls, s.num]),
  ]), "전체");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync("가짜명단.xlsx", fakeBook());
  console.log("가짜명단.xlsx 를 만들었습니다(168명).");
}
