// 엑셀에서 학생 명단을 읽는다. 파일은 브라우저 안에서만 열고, 고른 칸만 서버로 보낸다.
export const FIELDS = [
  { key: "name", label: "이름", need: true, guess: /^(학생)?(이름|성명)$/ },
  { key: "birth", label: "생년월일", need: true, guess: /^(생년월일|생일)/ },
  { key: "cls", label: "새 반", need: true, guess: /^(새|배정|진급|신|신입)?(반|학급)$/ },
  { key: "num", label: "새 번호", need: true, guess: /^(새|배정|진급|신)?(번호|번)$/ },
  { key: "grade", label: "새 학년", guess: /^(새|배정|진급|신)?학년$/ },
  { key: "now1", label: "지금 학번 또는 반", guess: /^((지금|현재|이전|현|구|전)?학번|(지금|현재|이전|현|구|전)(반|학급))$/ },
  { key: "now2", label: "지금 번호", guess: /^(지금|현재|이전|현|구|전)번호?$/ },
];

const squash = (v) => String(v ?? "").replace(/[\s_()]/g, "");
const isBlank = (c) => !c || c.v == null || String(c.v).trim() === "";

export function readBook(XLSX, data) {
  const wb = XLSX.read(data, { type: "array", cellNF: true });
  const sheets = [], skipped = [], columns = new Map();
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws?.["!ref"]) continue;
    const range = XLSX.utils.decode_range(ws["!ref"]);
    let head = -1;
    for (let r = range.s.r; r <= Math.min(range.e.r, range.s.r + 15) && head < 0; r++) {
      for (let c = range.s.c; c <= range.e.c; c++) {
        if (FIELDS[0].guess.test(squash(ws[XLSX.utils.encode_cell({ r, c })]?.v))) { head = r; break; }
      }
    }
    if (head < 0) { skipped.push(sheetName); continue; }
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r: head, c })];
      if (isBlank(cell)) continue;
      const id = `${XLSX.utils.encode_col(c)}|${squash(cell.v)}`;
      if (!columns.has(id)) columns.set(id, { id, col: c, title: squash(cell.v), label: `${XLSX.utils.encode_col(c)}열 ${String(cell.v).trim()}` });
    }
    sheets.push({ sheetName, ws, head, last: range.e.r });
  }
  return { sheets, skipped, columns: [...columns.values()] };
}

export function guessColumns(columns) {
  const map = {};
  for (const f of FIELDS) map[f.key] = columns.find((c) => f.guess.test(c.title))?.id || "";
  return map;
}

const pad = (n, w) => String(n).padStart(w, "0");

export function parseBirth(XLSX, cell) {
  if (isBlank(cell)) return "";
  if (cell.t === "n" && cell.z && XLSX.SSF.is_date(cell.z)) {
    const d = XLSX.SSF.parse_date_code(cell.v);
    return d ? pad(d.y, 4) + pad(d.m, 2) + pad(d.d, 2) : "";
  }
  const s = String(cell.v).trim();
  const parts = s.match(/^(\d{2}|\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*[.일]?$/);
  if (parts) return (parts[1].length === 2 ? "20" : "") + parts[1] + pad(parts[2], 2) + pad(parts[3], 2);
  if (/^\d{8}$/.test(s)) return s;
  if (/^\d{6}$/.test(s)) return "20" + s;
  return s;
}

const plain = (cell) => (isBlank(cell) ? "" : String(cell.v).trim());
const unit = (v, u) => v.replace(new RegExp(`\\s*${u}$`), "");

export function readRows(XLSX, book, map) {
  const rows = [];
  for (const { ws, head, last } of book.sheets) {
    const at = (r, key) => {
      const col = book.columns.find((c) => c.id === map[key]);
      return col ? ws[XLSX.utils.encode_cell({ r, c: col.col })] : undefined;
    };
    for (let r = head + 1; r <= last; r++) {
      const name = plain(at(r, "name"));
      const birthCell = at(r, "birth");
      if (!name && isBlank(birthCell)) continue;                       // 빈 줄, 합계 줄
      if (FIELDS[0].guess.test(squash(name))) continue;                // 쪽마다 되풀이되는 머리줄
      const a = plain(at(r, "now1")), b = plain(at(r, "now2"));
      rows.push({
        name, birth: parseBirth(XLSX, birthCell),
        cls: unit(plain(at(r, "cls")), "반"), num: unit(plain(at(r, "num")), "번"), grade: unit(plain(at(r, "grade")), "학년"),
        now: a && b ? `${unit(a, "반")}반 ${unit(b, "번")}번` : a || b,
      });
    }
  }
  return rows;
}
