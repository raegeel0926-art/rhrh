// 앱 진입점 — 설정 확인 · 로그인 게이트 · 화면 라우팅
import { firebaseConfig, isFirebaseConfigured } from "./firebase-config.js";
import { loadFirebase } from "./fb.js";
import { $, $$, toast, describeError, describeAuthError } from "./util.js";
import { initOffice } from "./office.js";
import { initMeeting } from "./meeting.js";
import { initWorkshop } from "./workshop.js";
import { initCalendar } from "./calendar.js";

const VIEW_META = {
  office: { title: "오피스 맵", sub: "비서 현황과 릴레이 당번" },
  meeting: { title: "회의실", sub: "@지목으로 업무 지시 · 대화 기록" },
  workshop: { title: "작업실", sub: "문서 · 자료함" },
  calendar: { title: "캘린더", sub: "업무 마감일과 회의 일정" }
};

const boot = $("#boot");
const setupGate = $("#setup-gate");
const loginGate = $("#login-gate");
const appEl = $("#app");

function showOnly(target) {
  [boot, setupGate, loginGate, appEl].forEach((el) => {
    el.hidden = el !== target;
  });
}

// 상단 날짜
(function setTodayPill() {
  const now = new Date();
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  $("#today-pill").textContent = `${now.getMonth() + 1}월 ${now.getDate()}일 (${days[now.getDay()]})`;
})();

let session = null; // { user, ctx, disposers }

function createContext(fb, user) {
  const ctx = {
    user,
    auth: fb.auth,
    db: fb.db,
    fs: fb.dbApi,
    members: [],
    memberListeners: new Set(),
    setMembers(list) {
      ctx.members = list;
      ctx.memberListeners.forEach((fn) => {
        try {
          fn();
        } catch (err) {
          console.error(err);
        }
      });
    },
    onMembersChanged(fn) {
      ctx.memberListeners.add(fn);
    },
    reportError(error) {
      console.error(error);
      const message = describeError(error);
      toast(message, "error");
      if (error && String(error.code || "").includes("permission-denied")) {
        const banner = $("#app-banner");
        banner.textContent = message;
        banner.hidden = false;
      }
    }
  };
  return ctx;
}

function switchView(name) {
  if (!VIEW_META[name]) name = "office";
  $$("#nav .nav-item").forEach((btn) => btn.classList.toggle("is-on", btn.dataset.view === name));
  $$(".view").forEach((view) => {
    view.hidden = view.dataset.view !== name;
  });
  $("#view-title").textContent = VIEW_META[name].title;
  $("#view-sub").textContent = VIEW_META[name].sub;
  if (location.hash.slice(1) !== name) history.replaceState(null, "", "#" + name);
}

function enterApp(fb, user) {
  if (session && session.user.uid === user.uid) {
    showOnly(appEl);
    return;
  }
  if (session) teardown();

  const ctx = createContext(fb, user);
  session = { user, ctx, disposers: [] };

  $("#who-email").textContent = user.email || user.displayName || "로그인됨";
  $("#who-email").title = user.email || "";
  $("#app-banner").hidden = true;

  showOnly(appEl);
  switchView(location.hash.slice(1) || "office");

  // 각 화면 초기화 (실시간 구독 시작)
  session.disposers = [initOffice(ctx), initMeeting(ctx), initWorkshop(ctx), initCalendar(ctx)];
}

function teardown() {
  if (!session) return;
  session.disposers.forEach((dispose) => {
    try {
      if (typeof dispose === "function") dispose();
    } catch (err) {
      console.error(err);
    }
  });
  session = null;
}

function exitApp() {
  teardown();
  $("#login-error").hidden = true;
  showOnly(loginGate);
}

// ── 부팅 ──────────────────────────────────────────────────
if (!isFirebaseConfigured()) {
  showOnly(setupGate);
} else {
  try {
    const fb = await loadFirebase(firebaseConfig);
    const { auth, authApi } = fb;

    // 구글 로그인을 redirect 방식으로 진행했을 때의 결과를 회수합니다. (팝업 차단 폴백)
    authApi.getRedirectResult(auth).catch((error) => {
      const box = $("#login-error");
      box.textContent = describeAuthError(error);
      box.hidden = false;
    });

    authApi.onAuthStateChanged(
      auth,
      (user) => {
        if (user) enterApp(fb, user);
        else exitApp();
      },
      (error) => {
        console.error(error);
        const box = $("#login-error");
        box.hidden = false;
        box.textContent = describeAuthError(error);
        showOnly(loginGate);
      }
    );

    // 이메일/비밀번호 로그인
    $("#login-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const email = $("#login-email").value.trim();
      const password = $("#login-password").value;
      const errorBox = $("#login-error");
      const submit = $("#login-submit");
      errorBox.hidden = true;

      if (!email || !password) {
        errorBox.textContent = "이메일과 비밀번호를 입력해 주세요.";
        errorBox.hidden = false;
        return;
      }

      submit.disabled = true;
      submit.textContent = "로그인 중…";
      try {
        await authApi.signInWithEmailAndPassword(auth, email, password);
      } catch (error) {
        errorBox.textContent = describeAuthError(error);
        errorBox.hidden = false;
      } finally {
        submit.disabled = false;
        submit.textContent = "로그인";
      }
    });

    // Google 로그인 (모바일에서 팝업이 차단되면 redirect로 자동 전환)
    $("#login-google").addEventListener("click", async () => {
      const errorBox = $("#login-error");
      errorBox.hidden = true;
      const provider = new authApi.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      try {
        await authApi.signInWithPopup(auth, provider);
      } catch (error) {
        const code = String((error && error.code) || "");
        if (
          code.includes("popup-blocked") ||
          code.includes("operation-not-supported-in-this-environment") ||
          code.includes("cancelled-popup-request")
        ) {
          // 팝업 대신 같은 창에서 로그인하고 돌아옵니다.
          try {
            await authApi.signInWithRedirect(auth, provider);
            return;
          } catch (redirectError) {
            errorBox.textContent = describeAuthError(redirectError);
            errorBox.hidden = false;
            return;
          }
        }
        errorBox.textContent = describeAuthError(error);
        errorBox.hidden = false;
      }
    });

    // 로그아웃
    $("#btn-logout").addEventListener("click", async () => {
      try {
        await authApi.signOut(auth);
      } catch (error) {
        console.error(error);
      }
      location.reload();
    });

    // 화면 전환
    $("#nav").addEventListener("click", (event) => {
      const button = event.target.closest("[data-view]");
      if (!button) return;
      switchView(button.dataset.view);
    });
  } catch (error) {
    console.error(error);
    const box = $("#login-error");
    showOnly(loginGate);
    box.hidden = false;
    box.textContent =
      "Firebase 모듈을 불러오지 못했습니다. 네트워크 연결을 확인한 뒤 새로고침해 주세요.";
  }
}
