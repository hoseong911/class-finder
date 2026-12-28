export const firebaseConfig = {
  apiKey: "AIzaSyDAc5S87JK-LtXzk5-iTR9rt7RnHWnUXTQ",
  authDomain: "ho0911seong-56638.firebaseapp.com",
  projectId: "ho0911seong-56638",
  appId: "1:994509567071:web:8b33bb03a3d8f3a9f557ea"
};

// 내 컴퓨터에서 열면 시험용 서버(에뮬레이터)로만 간다. 실제 명단에 닿지 않는다.
export const isLocal = ["localhost", "127.0.0.1"].includes(location.hostname);

const API = isLocal
  ? "http://127.0.0.1:5001/demo-class-finder/asia-northeast3/classFinder"
  : "https://asia-northeast3-ho0911seong-56638.cloudfunctions.net/classFinder";

export async function call(action, data = {}, token = "") {
  let res, out;
  try {
    res = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: JSON.stringify({ ...data, action }),
    });
    out = await res.json();
  } catch {
    throw Object.assign(new Error("접속이 불안정합니다. 잠시 뒤에 다시 시도하시길 바랍니다."), { status: 0 });
  }
  if (!out.ok) throw Object.assign(new Error(out.message), { status: res.status, ...out });
  return out;
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const when = (ms) => new Date(ms).toLocaleString("ko-KR", {
  timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit",
});
