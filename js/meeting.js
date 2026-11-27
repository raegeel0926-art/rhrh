// 회의실 — @멘션 업무 지시와 대화 목록
import { $, esc, toast, fmtStamp, avatarMarkup } from "./util.js";
import {
  initAttachmentPicker,
  attachmentBadgeMarkup,
  imagePreviewMarkup,
  downloadAttachment
} from "./attach.js";

export function initMeeting(ctx) {
  const { db, fs } = ctx;
  const state = { messages: [], filter: "all", targetId: "auto" };

  // ── 첨부파일 (700KB 이하 · Firestore 문서에 Base64로 함께 저장) ──
  const picker = initAttachmentPicker({
    dropSel: "#meeting-drop",
    inputSel: "#meeting-file",
    previewSel: "#meeting-file-preview",
    errorSel: "#meeting-file-error"
  });

  const query = fs.query(
    fs.collection(db, "meetingMessages"),
    fs.orderBy("createdAt", "asc"),
    fs.limit(200)
  );

  let unsub = fs.onSnapshot(
    query,
    (snap) => {
      state.messages = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderList();
    },
    (err) => ctx.reportError(err)
  );

  function nameOf(id) {
    const member = ctx.members.find((m) => m.id === id);
    return member ? member.name : "";
  }

  function secretaryList() {
    return ctx.members
      .filter((m) => !m.isRepresentative)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  }

  // 대기 중인 지시가 가장 적은 비서에게 알아서 배정합니다.
  // (동률이면 오피스 순서가 빠른 비서)
  function pickAutoAssignee() {
    const people = secretaryList();
    if (!people.length) return null;
    const pending = new Map(people.map((m) => [m.id, 0]));
    state.messages.forEach((msg) => {
      if ((msg.status || "대기") === "완료") return;
      if (pending.has(msg.targetId)) pending.set(msg.targetId, pending.get(msg.targetId) + 1);
    });
    return people.reduce((best, m) =>
      pending.get(m.id) < pending.get(best.id) ? m : best
    );
  }

  // ── 멘션 바 ─────────────────────────────────────────────
  function renderMentionBar() {
    const bar = $("#mention-bar");
    const people = ctx.members.filter((m) => !m.isRepresentative);
    const auto = `<button class="mention auto${state.targetId === "auto" ? " is-on" : ""}" data-target="auto" title="대기 중인 지시가 가장 적은 비서에게 알아서 배정합니다"><span class="mk">✦</span>자동 분배</button>`;
    const all = `<button class="mention${state.targetId === "all" ? " is-on" : ""}" data-target="all">@전체</button>`;
    bar.innerHTML =
      auto +
      all +
      people
        .map(
          (m) =>
            `<button class="mention${state.targetId === m.id ? " is-on" : ""}" data-target="${esc(m.id)}" data-name="${esc(
              m.name
            )}">@${esc(m.name)}</button>`
        )
        .join("");
    updateHint();
  }

  function updateHint() {
    const hint = $("#meeting-target-hint");
    if (state.targetId === "auto") {
      const pick = pickAutoAssignee();
      hint.textContent = pick ? `대상: 자동 분배 → ${pick.name}` : "대상: 자동 분배(멤버 없음)";
      return;
    }
    const name = state.targetId === "all" ? "전체" : nameOf(state.targetId);
    hint.textContent = `대상: ${name || "전체"}`;
  }

  $("#mention-bar").addEventListener("click", (event) => {
    const button = event.target.closest("[data-target]");
    if (!button) return;
    state.targetId = button.dataset.target;
    const input = $("#meeting-input");
    if (state.targetId === "all" || state.targetId === "auto") {
      // 전체·자동 분배는 텍스트에 멘션을 넣지 않습니다.
    } else {
      const token = `@${button.dataset.name} `;
      if (!input.value.includes(token.trim())) {
        input.value = input.value ? input.value.replace(/\s*$/, " ") + token : token;
      }
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
    renderMentionBar();
  });

  // ── 전송 ────────────────────────────────────────────────
  $("#meeting-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = $("#meeting-input");
    const text = input.value.trim();
    const attachment = picker.get();
    // 파일만 첨부해서 보내도 됩니다.
    if (!text && !attachment) {
      input.focus();
      return;
    }

    // 본문의 @이름으로 대상을 확정합니다. (버튼 선택보다 본문 멘션이 우선)
    let targetId = state.targetId;
    const mentioned = ctx.members
      .filter((m) => !m.isRepresentative && text.includes("@" + m.name))
      .pop();
    if (mentioned) targetId = mentioned.id;

    // 자동 분배: 멘션이 없으면 대기가 가장 적은 비서에게 배정합니다.
    let autoAssigned = false;
    if (targetId === "auto") {
      const pick = pickAutoAssignee();
      if (pick) {
        targetId = pick.id;
        autoAssigned = true;
      } else {
        targetId = "all";
      }
    }

    const payload = {
      text: text || (attachment ? `📎 ${attachment.name}` : ""),
      targetId: targetId === "all" ? "all" : targetId,
      targetName: targetId === "all" ? "전체" : nameOf(targetId),
      status: "대기",
      autoAssigned,
      authorEmail: ctx.user.email || "",
      authorName: ctx.members.find((m) => m.isRepresentative)?.name || (ctx.user.email || "직원"),
      createdAt: fs.serverTimestamp()
    };
    if (attachment) payload.attachment = attachment;

    const submit = event.target.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await fs.addDoc(fs.collection(db, "meetingMessages"), payload);
      input.value = "";
      picker.reset();
      state.targetId = "auto";
      renderMentionBar();
      scrollToBottom();
    } catch (err) {
      ctx.reportError(err);
    } finally {
      submit.disabled = false;
      input.focus();
    }
  });

  // ── 필터 ────────────────────────────────────────────────
  $("#meeting-filters").addEventListener("click", (event) => {
    const chip = event.target.closest("[data-status]");
    if (!chip) return;
    state.filter = chip.dataset.status;
    Array.from($("#meeting-filters").children).forEach((c) =>
      c.classList.toggle("is-on", c === chip)
    );
    renderList();
  });

  // ── 목록 ────────────────────────────────────────────────
  function renderList() {
    const list = $("#meeting-list");
    const items = state.messages.filter(
      (m) => state.filter === "all" || (m.status || "대기") === state.filter
    );
    if (!items.length) {
      list.innerHTML = `<li class="empty">${state.filter === "all" ? "아직 대화가 없습니다." : "해당 상태의 대화가 없습니다."}</li>`;
      return;
    }
    list.innerHTML = items
      .map((m) => {
        const done = (m.status || "대기") === "완료";
        const target = m.targetName || (m.targetId === "all" ? "전체" : nameOf(m.targetId) || "전체");
        const targetMember = ctx.members.find((mm) => mm.id === m.targetId);
        const next = done ? "대기" : "완료";
        const attachment = m.attachment && m.attachment.dataUrl ? m.attachment : null;
        return `
          <li class="msg${done ? " is-done" : ""}" data-id="${esc(m.id)}">
            <div class="msg-head">
              ${targetMember ? avatarMarkup(targetMember, "sm") : ""}
              <span class="msg-target">@${esc(target)}</span>
              ${m.autoAssigned ? '<span class="badge auto">자동</span>' : ""}
              <span class="status ${esc(m.status || "대기")}">${esc(m.status || "대기")}</span>
              <span class="msg-meta">${esc(m.authorName || m.authorEmail || "")} · ${esc(fmtStamp(m.createdAt))}</span>
            </div>
            ${m.text ? `<p class="msg-body">${esc(m.text)}</p>` : ""}
            ${attachment ? attachmentBadgeMarkup(attachment, m.id, "data-dl-msg") : ""}
            ${attachment ? imagePreviewMarkup(attachment) : ""}
            <div class="msg-actions">
              <button class="btn small" data-toggle="${esc(m.id)}" data-next="${next}">${next === "완료" ? "완료로 표시" : "대기로 되돌리기"}</button>
              <button class="btn ghost small" data-del="${esc(m.id)}">삭제</button>
            </div>
          </li>`;
      })
      .join("");
  }

  $("#meeting-list").addEventListener("click", async (event) => {
    const dl = event.target.closest("[data-dl-msg]");
    if (dl) {
      const target = state.messages.find((m) => m.id === dl.dataset.dlMsg);
      if (target) downloadAttachment(target.attachment);
      return;
    }
    const toggle = event.target.closest("[data-toggle]");
    if (toggle) {
      try {
        await fs.updateDoc(fs.doc(db, "meetingMessages", toggle.dataset.toggle), {
          status: toggle.dataset.next,
          updatedAt: fs.serverTimestamp()
        });
      } catch (err) {
        ctx.reportError(err);
      }
      return;
    }
    const del = event.target.closest("[data-del]");
    if (del) {
      if (!window.confirm("이 지시를 삭제할까요?")) return;
      try {
        await fs.deleteDoc(fs.doc(db, "meetingMessages", del.dataset.del));
        toast("삭제했습니다.");
      } catch (err) {
        ctx.reportError(err);
      }
    }
  });

  function scrollToBottom() {
    const list = $("#meeting-list");
    if (!list) return;
    requestAnimationFrame(() => {
      list.lastElementChild?.scrollIntoView({ block: "nearest" });
    });
  }

  // 멤버 목록이 바뀌면 멘션 바를 갱신합니다.
  ctx.onMembersChanged(renderMentionBar);
  renderMentionBar();
  renderList();

  return function dispose() {
    unsub();
  };
}
