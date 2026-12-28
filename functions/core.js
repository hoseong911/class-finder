// 입력 다듬기와 검사. Firebase 없이 도는 순수 함수만 둔다.
const crypto = require("crypto");

const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const text = (v, max = 30) => String(v ?? "").normalize("NFC").trim().slice(0, max);

// 이름 견주기: 빈칸을 빼고, 동명이인 표시(김민준A, 김민준(2))를 뗀다.
function matchName(v) {
  const s = String(v ?? "").normalize("NFC").replace(/\s+/g, "").toLowerCase();
  return s.replace(/^([가-힣]{2,})(?:\([a-z0-9]\)|[a-z0-9])$/, "$1");
}

function validBirth(v) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(v ?? ""));
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3]));
  return +m[1] >= 1950 && d.getUTCMonth() === m[2] - 1 && d.getUTCDate() === +m[3] && d.getTime() < Date.now();
}

const personKey = (birth, name) => sha(`${birth}|${matchName(name)}`);
const studentId = (birth, name, code) => sha(`${birth}|${matchName(name)}|${code}`);

function newCode(used) {
  for (;;) {
    const c = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
    if (!used.has(c)) { used.add(c); return c; }
  }
}

// 다시 올릴 때 같은 학생은 예전 코드를 그대로 쓴다(이미 나눠 준 쪽지가 살아 있게).
// 이름과 생년월일이 둘 다 같은 학생이 있으면 누구 코드인지 알 수 없으므로 새로 만든다.
function buildRoster(rows, previous = []) {
  const errors = [];
  if (!Array.isArray(rows) || !rows.length) return { errors: ["올릴 학생이 없습니다."], students: [] };
  if (rows.length > 3000) return { errors: ["한 번에 3000명까지 올릴 수 있습니다."], students: [] };

  const clean = rows.map((r, i) => {
    const s = {
      name: text(r?.name), birth: text(r?.birth, 8), grade: text(r?.grade, 10),
      cls: text(r?.cls, 10), num: text(r?.num, 10), now: text(r?.now, 30),
    };
    const at = `${i + 1}번째 학생${s.name ? `(${s.name})` : ""}`;
    if (!matchName(s.name)) errors.push(`${at}: 이름이 비어 있습니다.`);
    if (!validBirth(s.birth)) errors.push(`${at}: 생년월일이 올바르지 않습니다.`);
    if (!s.cls || !s.num) errors.push(`${at}: 반 또는 번호가 비어 있습니다.`);
    return s;
  });

  const seat = new Map();
  for (const s of clean) {
    if (!s.cls || !s.num) continue;
    const k = `${s.grade}|${s.cls}|${s.num}`;
    if (seat.has(k)) errors.push(`${s.cls}반 ${s.num}번에 ${seat.get(k)}, ${s.name} 두 명이 있습니다.`);
    else seat.set(k, s.name);
  }
  if (errors.length) return { errors, students: [] };

  const count = (list) => list.reduce((m, s) => {
    const k = personKey(s.birth, s.name);
    return m.set(k, (m.get(k) || 0) + 1);
  }, new Map());
  const nowCount = count(clean), oldCount = count(previous);
  const oldBy = new Map(previous.map((s) => [personKey(s.birth, s.name), s]));
  const used = new Set(previous.map((s) => s.code));

  const students = clean.map((s) => {
    const k = personKey(s.birth, s.name);
    const keep = nowCount.get(k) === 1 && oldCount.get(k) === 1 ? oldBy.get(k).code : null;
    const code = keep || newCode(used);
    // 자리가 그대로인 학생만 조회 기록을 물려받는다. 반이 바뀌었으면 다시 봐야 하므로 새로 센다.
    const old = keep ? oldBy.get(k) : null;
    const same = old && old.grade === s.grade && old.cls === s.cls && old.num === s.num;
    return {
      ...s, code, id: studentId(s.birth, s.name, code),
      views: same ? old.views || 0 : 0, viewedAt: same ? old.viewedAt || null : null,
    };
  });
  return { errors: [], students };
}

function phaseOf(cfg, now) {
  if (!cfg?.rosterId || !cfg.openAt || !cfg.closeAt) return "none";
  if (now < cfg.openAt) return "before";
  return now < cfg.closeAt ? "open" : "closed";
}

module.exports = { sha, text, matchName, validBirth, personKey, studentId, buildRoster, phaseOf };
