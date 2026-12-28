import { call, when } from "./config.js?v=20261228a";
const $ = (id) => document.getElementById(id);
const show = (id) => ["wait", "ask", "result"].forEach((s) => { $(s).hidden = s !== id; });
const digits = (v) => v.replace(/\D/g, "");

function wait(message) { $("notice").textContent = message; show("wait"); }

async function start() {
  try {
    const s = await call("status");
    if (s.phase === "open") { show("ask"); return; }
    wait(s.phase === "before" ? `${when(s.openAt)}부터 조회할 수 있습니다.`
      : s.phase === "closed" ? "조회 기간이 끝났습니다." : "아직 조회 기간이 아닙니다.");
  } catch (e) { wait(e.message); }
}

$("form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const birth = digits($("birth").value), name = $("name").value.trim(), code = digits($("code").value);
  const bad = birth.length !== 8 ? ["birth", "생년월일 8자리를 입력하시길 바랍니다."]
    : !name ? ["name", "이름을 입력하시길 바랍니다."]
    : code.length !== 6 ? ["code", "조회 코드 6자리를 입력하시길 바랍니다."] : null;
  if (bad) { $("err").textContent = bad[1]; $(bad[0]).focus(); return; }
  $("err").textContent = ""; $("go").disabled = true; $("go").textContent = "조회 중입니다";
  try {
    const s = await call("lookup", { birth, name, code });
    $("who").textContent = `${s.name} 학생`;
    $("seat").textContent = `${s.grade ? s.grade + "학년 " : ""}${s.cls}반 ${s.num}번`;
    $("form").reset();
    show("result"); $("seat").focus();
  } catch (e) {
    if (e.phase) start(); else $("err").textContent = e.message;
  } finally { $("go").disabled = false; $("go").textContent = "조회하기"; }
});

// 여럿이 같이 쓰는 컴퓨터에서 뒤로 가기로 결과가 다시 뜨지 않게 한다.
function clear() { $("who").textContent = $("seat").textContent = ""; $("form").reset(); }
$("done").addEventListener("click", () => { clear(); show("ask"); $("birth").focus(); });
window.addEventListener("pagehide", clear);
window.addEventListener("pageshow", (e) => { if (e.persisted) start(); });
start();
