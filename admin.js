import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, signOut }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { firebaseConfig, isLocal, call, esc, when } from "./config.js?v=20261228a";
import { FIELDS, readBook, guessColumns, readRows } from "./sheet.js?v=20261228a";

const XLSX = window.XLSX;
const $ = (id) => document.getElementById(id);
const auth = getAuth(initializeApp(firebaseConfig));
if (isLocal) connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });

const state = { data: null, book: null, map: {}, tab: "list" };
const api = async (action, data) => call(action, data, await auth.currentUser.getIdToken());

let toastTimer;
function toast(message) {
  $("toast").textContent = message; $("toast").hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $("toast").hidden = true; }, 3500);
}
function ask(message) {
  $("askText").textContent = message; $("ask").showModal();
  return new Promise((done) => {
    const end = (v) => { $("ask").onclose = null; $("ask").close(); done(v); };
    $("askYes").onclick = () => end(true); $("askNo").onclick = () => end(false); $("ask").onclose = () => done(false);
  });
}
async function busy(btn, work) {
  btn.disabled = true;
  try { await work(); } catch (e) { toast(e.message); } finally { btn.disabled = false; }
}

/* 로그인 */
$("login").addEventListener("submit", async (ev) => {
  ev.preventDefault(); $("loginErr").textContent = "";
  try { await signInWithEmailAndPassword(auth, $("email").value.trim(), $("pw").value); $("pw").value = ""; }
  catch { $("loginErr").textContent = "이메일 또는 비밀번호가 맞지 않습니다."; }
});
$("logout").addEventListener("click", () => signOut(auth));
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    state.data = state.book = null; $("table").innerHTML = $("slips").innerHTML = $("mapping").innerHTML = "";
    $("admin").hidden = true; $("login").hidden = false; return;
  }
  try { await load(); $("login").hidden = true; $("admin").hidden = false; tab(state.data.students.length ? "list" : "upload"); }
  catch (e) {
    $("login").hidden = false; $("loginErr").textContent = e.message;
    if (e.status === 401 || e.status === 403) signOut(auth);
  }
});

/* 화면 */
function tab(name) {
  state.tab = name;
  document.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === name));
  ["list", "upload", "period"].forEach((id) => { $(id).hidden = id !== name; });
}
document.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => tab(b.dataset.tab)));

// 한국 시각으로 읽고 쓴다(컴퓨터 시간대와 상관없이).
const toInput = (ms) => (ms ? new Date(ms + 9 * 3600e3).toISOString().slice(0, 16) : "");
const fromInput = (v) => Date.parse(v + ":00+09:00");
const natural = (a, b) => a.localeCompare(b, "ko", { numeric: true });
const seat = (s) => `${s.grade ? s.grade + "학년 " : ""}${s.cls}반`;
const spaced = (code) => `${code.slice(0, 3)} ${code.slice(3)}`;

async function load() {
  state.data = await api("adminGet");
  state.data.students.sort((a, b) => natural(a.now, b.now) || natural(a.name, b.name));
  const { phase, openAt, closeAt, students, keepDays } = state.data;
  const seen = students.filter((s) => s.viewedAt).length;
  const phaseText = phase === "open" ? `조회 중, ${when(closeAt)}까지`
    : phase === "before" ? `${when(openAt)}에 열림`
    : phase === "closed" ? "조회 끝남" : !openAt ? "조회 기간을 정하지 않음" : "명단을 올리지 않음";
  $("now").innerHTML = `<span>${esc(phaseText)}</span><span>전체 ${students.length}명</span><span>조회함 ${seen}명</span>`;
  $("openAt").value = toInput(openAt); $("closeAt").value = toInput(closeAt);
  $("wipeInfo").textContent = closeAt ? `${when(closeAt + keepDays * 864e5)} 이후 명단이 자동으로 지워집니다.` : "";
  $("wipe").disabled = !students.length;
  $("print").disabled = !students.length;
  drawTable();
}

function filtered() {
  const q = $("q").value.replace(/\s/g, ""), only = $("unseen").checked;
  return state.data.students.filter((s) => s.name.replace(/\s/g, "").includes(q) && (!only || !s.viewedAt));
}
function drawTable() {
  const rows = filtered();
  $("table").innerHTML = !rows.length ? `<p class="empty">학생이 없습니다.</p>` : `<div class="scroll"><table>
    <thead><tr><th>지금</th><th>이름</th><th>생년월일</th><th>새 반</th><th>번호</th><th>조회 코드</th><th>처음 조회한 시각</th></tr></thead>
    <tbody>${rows.map((s) => `<tr><td>${esc(s.now)}</td><td>${esc(s.name)}</td><td>${esc(s.birth)}</td><td>${esc(seat(s))}</td>
      <td>${esc(s.num)}</td><td class="code">${spaced(s.code)}</td><td>${s.viewedAt ? esc(when(s.viewedAt)) : ""}</td></tr>`).join("")}</tbody></table></div>`;
}
$("q").addEventListener("input", drawTable);
$("unseen").addEventListener("change", drawTable);
$("reload").addEventListener("click", (e) => busy(e.target, load));

/* 쪽지: 새 반과 생년월일은 넣지 않는다. 주운 사람이 쪽지만으로 조회할 수 없어야 한다. */
$("print").addEventListener("click", () => {
  const rows = filtered(), url = location.origin + location.pathname.replace(/admin\.html$/, "");
  if (!rows.length) { toast("인쇄할 학생이 없습니다."); return; }
  let html = "";
  for (let i = 0; i < rows.length; i += 20) {
    html += `<div class="sheet">${rows.slice(i, i + 20).map((s) => `<div class="slip"><b>${esc(s.name)}</b> ${esc(s.now)}
      <div class="c">${spaced(s.code)}</div><div>${esc(url.replace("https://", ""))}</div><div>조회 코드는 다른 사람에게 알려 주지 마세요.</div></div>`).join("")}</div>`;
  }
  $("slips").innerHTML = html;
  window.print();
});

/* 엑셀 올리기 */
$("file").addEventListener("change", async (ev) => {
  const file = ev.target.files[0]; ev.target.value = "";
  if (!file) return;
  try { state.book = readBook(XLSX, await file.arrayBuffer()); }
  catch { toast("파일을 열지 못했습니다. 엑셀 파일인지, 암호가 걸려 있는지 확인하시길 바랍니다."); return; }
  if (!state.book.sheets.length) { state.book = null; $("mapping").innerHTML = `<p class="empty">이름 칸을 찾지 못했습니다.</p>`; return; }
  state.map = guessColumns(state.book.columns);
  drawMapping();
});

function drawMapping(errors = []) {
  const { book, map } = state;
  const rows = readRows(XLSX, book, map);
  const missing = FIELDS.filter((f) => f.need && !map[f.key]).map((f) => f.label);
  $("mapping").innerHTML = `
    <div class="map">${FIELDS.map((f) => `<div><label class="lb" for="m-${f.key}">${f.label}</label>
      <select class="in" id="m-${f.key}" data-map="${f.key}"><option value="">없음</option>${book.columns.map((c) =>
        `<option value="${esc(c.id)}"${map[f.key] === c.id ? " selected" : ""}>${esc(c.label)}</option>`).join("")}</select></div>`).join("")}</div>
    ${book.skipped.length ? `<p class="err">이름 칸이 없어 건너뛴 시트: ${esc(book.skipped.join(", "))}</p>` : ""}
    ${errors.length ? `<ul class="errors">${errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}
    <div class="scroll"><table><thead><tr><th>지금</th><th>이름</th><th>생년월일</th><th>새 반</th><th>번호</th></tr></thead>
      <tbody>${rows.slice(0, 5).map((s) => `<tr><td>${esc(s.now)}</td><td>${esc(s.name)}</td><td>${esc(s.birth)}</td><td>${esc(seat(s))}</td><td>${esc(s.num)}</td></tr>`).join("")}</tbody></table></div>
    <div class="center"><button class="btn main" id="send"${missing.length || !rows.length ? " disabled" : ""}>${missing.length ? `${missing.join(", ")} 칸을 고르시길 바랍니다` : `${rows.length}명 올리기`}</button></div>`;
}
$("mapping").addEventListener("change", (e) => {
  if (e.target.dataset.map) { state.map[e.target.dataset.map] = e.target.value; drawMapping(); }
});
$("mapping").addEventListener("click", async (e) => {
  if (e.target.id !== "send") return;
  if (state.data.students.length && !(await ask("지금 명단을 새 명단으로 바꿉니다.\n이름과 생년월일이 같은 학생의 조회 코드는 그대로 유지됩니다."))) return;
  await busy(e.target, async () => {
    e.target.textContent = "올리는 중입니다";
    try {
      const { count } = await api("adminUpload", { rows: readRows(XLSX, state.book, state.map) });
      state.book = null; $("mapping").innerHTML = "";
      await load(); tab(state.data.openAt ? "list" : "period"); toast(`${count}명을 올렸습니다.`);
    } catch (err) { if (state.book) drawMapping(err.errors || []); throw err; }
  });
});

/* 조회 기간과 지우기 */
$("periodForm").addEventListener("submit", (e) => {
  e.preventDefault();
  busy(e.submitter, async () => {
    await api("adminPeriod", { openAt: fromInput($("openAt").value), closeAt: fromInput($("closeAt").value) });
    await load(); toast("조회 기간을 저장했습니다.");
  });
});
$("wipe").addEventListener("click", async (e) => {
  if (!(await ask("명단, 조회 코드, 조회 기록, 조회 기간을 모두 지웁니다.\n되돌릴 수 없고, 나눠 준 쪽지도 쓸 수 없게 됩니다."))) return;
  busy(e.target, async () => { await api("adminDelete"); await load(); toast("명단을 지웠습니다."); });
});
