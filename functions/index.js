const { onRequest } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { defineString } = require("firebase-functions/params");
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const C = require("./core");

// 관리자 화면을 쓸 수 있는 이메일(쉼표로 여럿). 배포할 때 물어본다.
// 로그인 여부만 보면 안 된다: 이 Firebase 프로젝트에 계정을 만든 사람은 누구나 통과한다.
const TEACHER_EMAILS = defineString("TEACHER_EMAILS", {
  description: "관리자 화면에 로그인할 선생님 이메일(여러 명이면 쉼표로 구분)",
});

const app = initializeApp();
const db = getFirestore(app, "class-finder");
const configRef = db.collection("settings").doc("config");
const attempts = db.collection("attempts");
const studentsOf = (rosterId) => db.collection("rosters").doc(rosterId).collection("students");

const MIN = 60 * 1000, DAY = 24 * 60 * MIN;
const WINDOW = 10 * MIN;
const PERSON_LIMIT = 5;    // 같은 생년월일과 이름으로 10분에 다섯 번
const IP_LIMIT = 200;      // 학교 와이파이는 모두 같은 주소로 보이므로 넉넉히 둔다
const KEEP_DAYS = 7;       // 조회가 끝나고 명단을 지우기까지

const ORIGINS = new Set(["https://hoseong911.github.io"]);
const isLocal = process.env.FUNCTIONS_EMULATOR === "true";
const allowed = (o) => ORIGINS.has(o) || (isLocal && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(o));

class Fail extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

const getConfig = async () => (await configRef.get()).data() || {};

// 구글 앞단이 맨 끝에 붙인 주소만 믿는다. 앞쪽 값은 보내는 사람이 지어낼 수 있다.
function clientIp(req) {
  return String(req.get("x-forwarded-for") || req.ip || "").split(",").pop().trim();
}

async function status() {
  const cfg = await getConfig();
  return { phase: C.phaseOf(cfg, Date.now()), openAt: cfg.openAt || null, closeAt: cfg.closeAt || null };
}

const LOCKED = "여러 번 틀려 잠시 조회할 수 없습니다. 10분 뒤에 다시 시도하시길 바랍니다.";

async function lookup(body, ip) {
  const cfg = await getConfig();
  const phase = C.phaseOf(cfg, Date.now());
  if (phase !== "open") throw new Fail(403, "지금은 조회 기간이 아닙니다.", { phase });

  const birth = C.text(body.birth, 8), name = C.text(body.name), code = C.text(body.code, 6);
  if (!C.validBirth(birth) || !C.matchName(name) || !/^\d{6}$/.test(code)) {
    throw new Fail(400, "생년월일 8자리, 이름, 조회 코드 6자리를 확인하시길 바랍니다.");
  }

  const now = Date.now();
  const ipRef = attempts.doc("ip_" + C.sha(`${ip}|${Math.floor(now / WINDOW)}`));
  if (((await ipRef.get()).data()?.n || 0) >= IP_LIMIT) throw new Fail(429, LOCKED);

  // 확인하기 전에 횟수부터 센다. 한꺼번에 여러 번 보내도 다섯 번을 넘지 못한다.
  // 명단에 없는 이름도 똑같이 세므로 잠기는 것으로 명단에 있는지 알아낼 수 없다.
  const personRef = attempts.doc("p_" + C.personKey(birth, name));
  const ok = await db.runTransaction(async (tx) => {
    const a = (await tx.get(personRef)).data();
    const live = a && a.until > now ? a : { n: 0, until: now + WINDOW };
    if (live.n >= PERSON_LIMIT) return false;
    tx.set(personRef, { n: live.n + 1, until: live.until });
    return true;
  });
  if (!ok) throw new Fail(429, LOCKED);

  const ref = studentsOf(cfg.rosterId).doc(C.studentId(birth, name, code));
  const s = (await ref.get()).data();
  if (!s) {
    await ipRef.set({ n: FieldValue.increment(1), until: now + WINDOW }, { merge: true });
    throw new Fail(404, "일치하는 정보가 없습니다. 입력한 내용을 확인하시길 바랍니다.");
  }
  await Promise.all([
    personRef.delete(),
    ref.update({ views: FieldValue.increment(1), ...(s.viewedAt ? {} : { viewedAt: now }) }),
  ]);
  return { name: s.name, grade: s.grade, cls: s.cls, num: s.num };
}

async function requireTeacher(req) {
  const token = (req.get("Authorization") || "").replace(/^Bearer /, "");
  let user;
  try { user = await getAuth(app).verifyIdToken(token); }
  catch { throw new Fail(401, "다시 로그인하시길 바랍니다."); }
  const list = TEACHER_EMAILS.value().split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!user.email || !list.includes(user.email.toLowerCase())) throw new Fail(403, "관리자로 등록되지 않은 계정입니다.");
}

async function readRoster(rosterId) {
  if (!rosterId) return [];
  return (await studentsOf(rosterId).get()).docs.map((d) => d.data());
}

const admin = {
  async adminGet() {
    const cfg = await getConfig();
    return {
      phase: C.phaseOf(cfg, Date.now()), openAt: cfg.openAt || null, closeAt: cfg.closeAt || null,
      keepDays: KEEP_DAYS, students: await readRoster(cfg.rosterId),
    };
  },

  // 새 명단을 다 쓴 다음에 가리키는 곳을 바꾼다. 올리는 도중에 조회해도 반쪽 명단을 보지 않는다.
  async adminUpload(body) {
    const cfg = await getConfig();
    const { errors, students } = C.buildRoster(body.rows, await readRoster(cfg.rosterId));
    if (errors.length) throw new Fail(400, "명단을 확인하시길 바랍니다.", { errors: errors.slice(0, 50) });
    const rosterId = db.collection("rosters").doc().id;
    const col = studentsOf(rosterId);
    for (let i = 0; i < students.length; i += 400) {
      const batch = db.batch();
      for (const { id, ...s } of students.slice(i, i + 400)) batch.set(col.doc(id), s);
      await batch.commit();
    }
    await configRef.set({ rosterId }, { merge: true });
    if (cfg.rosterId) await db.recursiveDelete(db.collection("rosters").doc(cfg.rosterId));
    return { count: students.length };
  },

  async adminPeriod(body) {
    const openAt = Number(body.openAt), closeAt = Number(body.closeAt);
    if (!Number.isFinite(openAt) || !Number.isFinite(closeAt) || openAt <= 0 || closeAt <= openAt) {
      throw new Fail(400, "끝나는 시각은 시작 시각보다 늦어야 합니다.");
    }
    if (closeAt <= Date.now()) throw new Fail(400, "끝나는 시각이 이미 지났습니다.");
    await configRef.set({ openAt, closeAt }, { merge: true });
    return {};
  },

  async adminDelete() { await wipe(); return {}; },
};

async function wipe() {
  await configRef.delete();
  await db.recursiveDelete(db.collection("rosters"));
  await db.recursiveDelete(attempts);
}

exports.classFinder = onRequest(
  { region: "asia-northeast3", timeoutSeconds: 120, memory: "512MiB", maxInstances: 10 },
  async (req, res) => {
    const origin = req.get("Origin") || "";
    if (allowed(origin)) res.set("Access-Control-Allow-Origin", origin);
    res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.set("Vary", "Origin");
    res.set("Cache-Control", "no-store");
    if (req.method === "OPTIONS") { res.status(204).send(""); return; }

    try {
      if (!allowed(origin)) throw new Fail(403, "허용되지 않은 접속입니다.");
      if (req.method !== "POST") throw new Fail(405, "허용되지 않은 접속입니다.");
      const body = req.body || {};
      let out;
      if (body.action === "status") out = await status();
      else if (body.action === "lookup") out = await lookup(body, clientIp(req));
      else if (Object.hasOwn(admin, body.action)) { await requireTeacher(req); out = await admin[body.action](body); }
      else throw new Fail(400, "알 수 없는 요청입니다.");
      res.json({ ok: true, ...out });
    } catch (e) {
      if (e instanceof Fail) { res.status(e.status).json({ ok: false, message: e.message, ...e.extra }); return; }
      console.error("classFinder error", e);
      res.status(500).json({ ok: false, message: "서버에 문제가 생겼습니다. 잠시 뒤에 다시 시도하시길 바랍니다." });
    }
  }
);

// 날마다 새벽에 한 번: 조회가 끝나고 KEEP_DAYS일이 지난 명단과 오래된 실패 기록을 지운다.
exports.classFinderCleanup = onSchedule(
  { schedule: "17 4 * * *", timeZone: "Asia/Seoul", region: "asia-northeast3" },
  async () => {
    const cfg = await getConfig();
    if (cfg.closeAt && Date.now() > cfg.closeAt + KEEP_DAYS * DAY) { await wipe(); return; }
    const old = await attempts.where("until", "<", Date.now()).limit(400).get();
    const batch = db.batch();
    old.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
);
