// 오피스 맵 & 비서 현황 · 릴레이 당번
import { $, esc, toast, fmtStamp, avatarMarkup } from "./util.js";

export const ROLE_OPTIONS = [
  "미정",
  "수치분석 · 엑셀 · 총괄",
  "대외 공문 · 메일 초안",
  "회의록 · 마감 · 검수",
  "자료조사",
  "수치분석",
  "문서작성",
  "검수"
];

// 기본 멤버 카드 (업무 데이터가 아닌 화면 기본값입니다. 역량·역할은 화면에서 수정)
const DEFAULT_MEMBERS = [
  { id: "m-lee", name: "이래희", handle: "", role: "미정", isRepresentative: true, order: 0 },
  { id: "m-ham", name: "햄꼬봉", handle: "@leelaehui8", role: "수치분석 · 엑셀 · 총괄", isRepresentative: false, order: 1 },
  { id: "m-rae2", name: "래희2", handle: "@laehui22", role: "대외 공문 · 메일 초안", isRepresentative: false, order: 2 },
  { id: "m-rae3", name: "래희3", handle: "@laehui39", role: "회의록 · 마감 · 검수", isRepresentative: false, order: 3 }
];

const DEFAULT_DUTY_ID = "m-ham";

export function initOffice(ctx) {
  const { db, fs } = ctx;
  const state = { members: [], dutyId: null, seeded: false, dutySeeded: false, history: [] };

  // ── 멤버 ────────────────────────────────────────────────
  const membersQuery = fs.query(fs.collection(db, "members"), fs.orderBy("order"));
  let unsubMembers = fs.onSnapshot(
    membersQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      if (list.length === 0 && !state.seeded) {
        state.seeded = true;
        seedDefaults();
        return;
      }
      state.members = list;
      ctx.setMembers(list);
      renderFloor();
      renderDuty();
    },
    (err) => ctx.reportError(err)
  );

  async function seedDefaults() {
    try {
      for (const member of DEFAULT_MEMBERS) {
        const { id, ...data } = member;
        await fs.setDoc(fs.doc(db, "members", id), data);
      }
      const dutyRef = fs.doc(db, "office", "duty");
      const dutySnap = await fs.getDoc(dutyRef);
      if (!dutySnap.exists()) {
        await fs.setDoc(dutyRef, { currentId: DEFAULT_DUTY_ID, updatedAt: fs.serverTimestamp() });
      }
      toast("기본 멤버 카드를 준비했습니다.");
    } catch (err) {
      ctx.reportError(err);
    }
  }

  // ── 당번 ────────────────────────────────────────────────
  const dutyRef = fs.doc(db, "office", "duty");
  const unsubDuty = fs.onSnapshot(
    dutyRef,
    (snap) => {
      state.dutyId = snap.exists() ? snap.data().currentId : null;
      renderDuty();
      // 당번 문서가 없으면(삭제·초기 상태) 기본 비서로 한 번 만들어 둡니다.
      if (!snap.exists() && !state.dutySeeded) {
        state.dutySeeded = true;
        fs.setDoc(dutyRef, { currentId: DEFAULT_DUTY_ID, updatedAt: fs.serverTimestamp() }).catch((err) =>
          ctx.reportError(err)
        );
      }
    },
    (err) => ctx.reportError(err)
  );

  const historyQuery = fs.query(fs.collection(db, "dutyHistory"), fs.orderBy("at", "desc"), fs.limit(8));
  const unsubHistory = fs.onSnapshot(
    historyQuery,
    (snap) => {
      state.history = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderHistory();
    },
    (err) => ctx.reportError(err)
  );

  function secretaries() {
    return state.members
      .filter((m) => !m.isRepresentative)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  }

  function currentMember() {
    const secretariesList = secretaries();
    if (secretariesList.length === 0) return null;
    return secretariesList.find((m) => m.id === state.dutyId) || secretariesList[0];
  }

  function nextMember() {
    const list = secretaries();
    if (list.length === 0) return null;
    const current = currentMember();
    const index = list.findIndex((m) => m.id === (current && current.id));
    return list[(index + 1) % list.length];
  }

  function renderDuty() {
    const current = currentMember();
    const next = nextMember();
    const holder = $("#duty-avatar");
    if (holder) holder.innerHTML = current ? avatarMarkup(current, "lg") : "";
    $("#duty-name").textContent = current ? current.name : "—";
    $("#duty-handle").textContent = current ? current.handle || "" : "비서 멤버가 없습니다";
    $("#duty-next-name").textContent = next && secretaries().length > 1 ? next.name : next ? next.name : "—";
    $("#btn-rotate").disabled = secretaries().length === 0;
    renderFloor();
  }

  function renderHistory() {
    const list = $("#duty-history-list");
    if (!state.history.length) {
      list.innerHTML = '<li class="muted small">기록 없음</li>';
      return;
    }
    list.innerHTML = state.history
      .map((h) => {
        const arrow = h.fromName ? `${esc(h.fromName)} → ${esc(h.toName)}` : `당번 시작: ${esc(h.toName)}`;
        return `<li><span class="muted">${esc(fmtStamp(h.at))}</span> ${arrow}</li>`;
      })
      .join("");
  }

  async function rotate() {
    const list = secretaries();
    if (list.length === 0) {
      toast("당번을 돌릴 비서 멤버가 없습니다. 멤버를 먼저 추가하세요.", "warn");
      return;
    }
    const from = currentMember();
    const to = nextMember();
    if (!to || to.id === (from && from.id)) {
      toast("비서 멤버가 한 명뿐이라 교대할 대상이 없습니다.", "warn");
      return;
    }
    const button = $("#btn-rotate");
    button.disabled = true;
    try {
      await fs.setDoc(
        dutyRef,
        { currentId: to.id, updatedAt: fs.serverTimestamp() },
        { merge: true }
      );
      await fs.addDoc(fs.collection(db, "dutyHistory"), {
        fromId: from ? from.id : null,
        fromName: from ? from.name : "",
        toId: to.id,
        toName: to.name,
        by: ctx.user.email || "",
        at: fs.serverTimestamp()
      });
      toast(`당번을 ${to.name}(으)로 교대했습니다.`);
    } catch (err) {
      ctx.reportError(err);
    } finally {
      button.disabled = false;
    }
  }

  // ── 오피스 맵 렌더 ──────────────────────────────────────
  function renderFloor() {
    const floor = $("#floor");
    if (!floor) return;
    const current = currentMember();
    if (!state.members.length) {
      floor.innerHTML = '<p class="empty">멤버 카드를 불러오는 중입니다…</p>';
      return;
    }
    floor.innerHTML = state.members
      .slice()
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map((m) => {
        const isDuty = current && current.id === m.id && !m.isRepresentative;
        const roleOptions = buildRoleOptions(m.role);
        const badges = [
          m.isRepresentative ? '<span class="badge rep">대표</span>' : "",
          isDuty ? '<span class="badge duty">현재 당번</span>' : ""
        ].join("");
        return `
          <article class="desk${isDuty ? " is-duty" : ""}" data-id="${esc(m.id)}">
            <div class="desk-top">
              ${avatarMarkup(m)}
              <div class="desk-id">
                <strong>${esc(m.name || "이름 없음")}</strong>
                <span>${esc(m.handle || "핸들 미지정")}</span>
              </div>
            </div>
            <select class="role-select" data-role-for="${esc(m.id)}" aria-label="${esc(m.name)} 역할">
              ${roleOptions}
            </select>
            <div class="desk-foot">
              <div class="badges" style="display:flex;gap:4px;flex-wrap:wrap">${badges || '<span class="badge">비서</span>'}</div>
              ${m.isRepresentative ? "" : `<button class="del" data-del="${esc(m.id)}" title="멤버 삭제" aria-label="삭제">✕</button>`}
            </div>
          </article>`;
      })
      .join("");
  }

  function buildRoleOptions(selected) {
    const roles = ROLE_OPTIONS.slice();
    if (selected && !roles.includes(selected)) roles.push(selected);
    return roles
      .map((r) => `<option value="${esc(r)}"${r === selected ? " selected" : ""}>${esc(r)}</option>`)
      .join("") + '<option value="__custom">＋ 직접 입력…</option>';
  }

  // ── 이벤트 ──────────────────────────────────────────────
  const floor = $("#floor");

  floor.addEventListener("change", async (event) => {
    const select = event.target.closest("[data-role-for]");
    if (!select) return;
    const id = select.dataset.roleFor;

    if (select.value === "__custom") {
      const typed = window.prompt("역할 이름을 입력하세요 (예: 자료조사·수치분석 겸임)");
      if (!typed || !typed.trim()) {
        renderFloor();
        return;
      }
      await saveRole(id, typed.trim());
      return;
    }
    await saveRole(id, select.value);
  });

  async function saveRole(id, role) {
    try {
      await fs.updateDoc(fs.doc(db, "members", id), { role });
      toast(`역할을 "${role}"(으)로 저장했습니다.`);
    } catch (err) {
      ctx.reportError(err);
    }
  }

  floor.addEventListener("click", async (event) => {
    const del = event.target.closest("[data-del]");
    if (!del) return;
    const id = del.dataset.del;
    const member = state.members.find((m) => m.id === id);
    if (!member) return;
    if (!window.confirm(`"${member.name}" 멤버를 삭제할까요?`)) return;
    const wasOnDuty = state.dutyId === id;
    try {
      await fs.deleteDoc(fs.doc(db, "members", id));
      if (wasOnDuty) {
        const remaining = state.members.filter((m) => !m.isRepresentative && m.id !== id);
        const nextDuty = remaining.sort((a, b) => (a.order || 0) - (b.order || 0))[0];
        if (nextDuty) {
          await fs.setDoc(dutyRef, { currentId: nextDuty.id, updatedAt: fs.serverTimestamp() }, { merge: true });
        }
      }
      toast("멤버를 삭제했습니다.");
    } catch (err) {
      ctx.reportError(err);
    }
  });

  $("#btn-rotate").addEventListener("click", rotate);

  // ── 멤버 추가 ───────────────────────────────────────────
  const memberForm = $("#member-form");
  $("#member-role").innerHTML = ROLE_OPTIONS.map(
    (r) => `<option value="${esc(r)}"${r === "미정" ? " selected" : ""}>${esc(r)}</option>`
  ).join("");

  $("#btn-member-add").addEventListener("click", () => {
    memberForm.hidden = false;
    $("#member-name").focus();
  });
  $("#member-form-cancel").addEventListener("click", () => {
    memberForm.reset();
    memberForm.hidden = true;
  });

  memberForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = $("#member-name").value.trim();
    if (!name) return;
    const handleRaw = $("#member-handle").value.trim();
    const handle = handleRaw && !handleRaw.startsWith("@") ? "@" + handleRaw : handleRaw;
    const role = $("#member-role").value;
    const maxOrder = state.members.reduce((max, m) => Math.max(max, m.order || 0), 0);
    try {
      await fs.addDoc(fs.collection(db, "members"), {
        name,
        handle,
        role,
        isRepresentative: false,
        order: maxOrder + 1,
        createdAt: fs.serverTimestamp()
      });
      memberForm.reset();
      $("#member-role").value = "미정";
      memberForm.hidden = true;
      toast(`${name} 멤버를 추가했습니다.`);
    } catch (err) {
      ctx.reportError(err);
    }
  });

  return function dispose() {
    unsubMembers();
    unsubDuty();
    unsubHistory();
  };
}
