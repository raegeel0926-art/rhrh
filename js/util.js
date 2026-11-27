// 공용 유틸리티

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function esc(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

let toastTimer = null;
export function toast(message, kind = "") {
  const box = $("#toast");
  if (!box) return;
  box.textContent = message;
  box.className = "toast" + (kind ? " " + kind : "");
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 2600);
}

// ── 캐릭터 프사 ─────────────────────────────────────────────
// 핸들(@leelaehui8 등)에 해당하는 이미지가 assets/ 에 있으면 그 이미지를,
// 없으면 이름 첫 글자를 동그란 아바타로 보여 줍니다.
export function avatarMarkup(member, extraClass = "") {
  const name = String((member && member.name) || "?").trim() || "?";
  const initial = esc(name.charAt(0));
  const handle = String((member && member.handle) || "").trim();
  const file = handle.replace(/^@/, "");
  const safeFile = /^[A-Za-z0-9._-]+$/.test(file) ? file : "";
  const rep = member && member.isRepresentative ? " rep" : "";
  const img = safeFile
    ? `<img src="assets/${esc(safeFile)}.png" alt="" loading="lazy" onerror="this.remove()" />`
    : "";
  return `<div class="avatar${rep}${extraClass ? " " + extraClass : ""}"><span class="avatar-initial">${initial}</span>${img}</div>`;
}

export const pad2 = (n) => String(n).padStart(2, "0");

/** 로컬 기준 YYYY-MM-DD */
export function dateStr(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayStr() {
  return dateStr(new Date());
}

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];

/** "11월 27일 (금)" */
export function fmtDayLabel(ymd) {
  if (!ymd) return "—";
  const [y, m, d] = ymd.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return `${m}월 ${d}일 (${WEEKDAY_KO[date.getDay()]})`;
}

/** "11/27 20:15" */
export function fmtStamp(ts) {
  const date = toDate(ts);
  if (!date) return "";
  return `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** Timestamp | Date | null → "20:15" */
export function fmtClock(ts) {
  const date = toDate(ts);
  if (!date) return "";
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function toDate(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Firestore 오류를 사람이 읽을 수 있는 문장으로 */
export function describeError(error) {
  const code = error && error.code ? String(error.code) : "";
  if (code.includes("permission-denied")) {
    return "데이터 접근이 거부되었습니다. firestore.rules의 isAllowedUser() 목록에 이 계정 이메일이 있는지 확인하고 규칙을 게시하세요.";
  }
  if (code.includes("unavailable")) return "네트워크 연결이 불안정합니다. 잠시 후 다시 시도해 주세요.";
  if (code.includes("unauthenticated")) return "로그인 세션이 만료되었습니다. 다시 로그인해 주세요.";
  if (code.includes("failed-precondition")) return "Firestore 인덱스 설정이 필요합니다. Firebase 콘솔의 안내 링크를 확인하세요.";
  return "오류가 발생했습니다: " + (error && error.message ? error.message : String(error));
}

/** 인증 오류 한국어 안내 */
export function describeAuthError(error) {
  const code = error && error.code ? String(error.code) : "";
  const map = {
    "auth/invalid-email": "이메일 형식이 올바르지 않습니다.",
    "auth/missing-password": "비밀번호를 입력해 주세요.",
    "auth/user-not-found": "등록된 계정이 없습니다. Firebase 콘솔 → Authentication에서 계정을 확인하세요.",
    "auth/wrong-password": "비밀번호가 일치하지 않습니다.",
    "auth/invalid-credential": "이메일 또는 비밀번호가 올바르지 않습니다.",
    "auth/invalid-login-credentials": "이메일 또는 비밀번호가 올바르지 않습니다.",
    "auth/too-many-requests": "시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.",
    "auth/popup-closed-by-user": "로그인 창이 닫혔습니다. 다시 시도해 주세요.",
    "auth/popup-blocked": "브라우저가 팝업을 차단했습니다. 팝업 차단을 해제하고 다시 시도해 주세요.",
    "auth/cancelled-popup-request": "로그인 창이 이미 열려 있습니다.",
    "auth/unauthorized-domain":
      "이 도메인이 Firebase Authentication의 승인된 도메인에 없습니다. Firebase 콘솔 → Authentication → 설정 → 승인된 도메인에 이 사이트 주소를 추가하세요.",
    "auth/operation-not-allowed": "해당 로그인 방법이 Firebase Authentication에서 사용 중지되어 있습니다."
  };
  return map[code] || "로그인에 실패했습니다: " + (error && error.message ? error.message : String(error));
}

/** 클립보드 복사 (구형 브라우저 대체 경로 포함) */
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {
    /* 아래 대체 경로로 진행 */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch (_) {
    return false;
  }
}
