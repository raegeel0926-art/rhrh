// 회의실 — @멘션 업무 지시 + 지시별 답변/작업물 스레드
import { $, esc, toast, fmtStamp, avatarMarkup, copyText } from "./util.js";
import {
  initAttachmentPicker,
  attachmentBadgeMarkup,
  imagePreviewMarkup,
  downloadAttachment,
  fmtSize,
  baseName
} from "./attach.js";

// Firestore 문서 한도(1,048,576바이트)에 가깝게 잡은 상한
const DOC_BUDGET = 1000000;

export function initMeeting(ctx) {
  const { db, fs } = ctx;
  const state = { messages: [], filter: "all", targetId: "auto", replyFor: null };

  // ── 지시 작성 첨부파일 (700KB 이하 · Firestore 문서에 Base64로 저장) ──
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

  function authorName() {
    return (
      ctx.members.find((m) => m.isRepresentative)?.name ||
      ctx.user.displayName ||
      ctx.user.email ||
      "직원"
    );
  }

  function repliesOf(msg) {
    return msg && Array.isArray(msg.replies) ? msg.replies : [];
  }

  function replyById(msg, replyId) {
    return repliesOf(msg).find((r) => r.id === replyId) || null;
  }

  /** "지시: ..." 머리말용 짧은 문장 */
  function shortText(text, max = 42) {
    const line = String(text || "")
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l) || "";
    return line.length > max ? line.slice(0, max) + "…" : line;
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
      replies: [],
      authorEmail: ctx.user.email || "",
      authorName: authorName(),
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

  // ── 답변/작업물 작성 폼 (지시 카드 아래로 옮겨 다니며 재사용) ──
  const replyForm = document.createElement("form");
  replyForm.className = "reply-form";
  replyForm.noValidate = true;
  replyForm.hidden = true;
  replyForm.innerHTML = `
    <p class="reply-form-for"><span class="muted small" data-reply-target>지시</span></p>
    <textarea rows="3" placeholder="답변·작업물 내용을 적으세요. (파일만 첨부해도 등록됩니다)"></textarea>
    <div class="drop-zone compact">
      <label class="file-pick btn small">
        <input type="file" aria-label="답변 파일 첨부" />
        <span>📎 파일 첨부</span>
      </label>
      <span class="drop-hint">700KB 이하 · 엑셀/PDF/이미지 · 이 영역에 끌어다 놓아도 됩니다</span>
    </div>
    <p class="file-error" hidden></p>
    <div class="file-preview" hidden></div>
    <div class="reply-form-foot">
      <label class="archive-check"><input type="checkbox" data-archive /> 작업실에도 보관</label>
      <div class="form-foot">
        <button type="submit" class="btn primary small">답변 등록</button>
        <button type="button" class="btn ghost small" data-reply-cancel>취소</button>
      </div>
    </div>`;

  const replyPicker = initAttachmentPicker({
    zone: replyForm.querySelector(".drop-zone"),
    input: replyForm.querySelector('input[type="file"]'),
    preview: replyForm.querySelector(".file-preview"),
    error: replyForm.querySelector(".file-error")
  });

  // <ul class="replies"> 안에는 li만 들어가도록 감싸는 자리
  const replySlot = document.createElement("li");
  replySlot.className = "reply-slot";
  replySlot.hidden = true;
  replySlot.appendChild(replyForm);

  const replyTextEl = replyForm.querySelector("textarea");
  const replyArchiveEl = replyForm.querySelector("[data-archive]");
  const replyTargetEl = replyForm.querySelector("[data-reply-target]");

  function placeReplyForm(focus) {
    const list = $("#meeting-list");
    if (!state.replyFor) {
      if (replySlot.parentNode) replySlot.parentNode.removeChild(replySlot);
      replySlot.hidden = true;
      return;
    }
    const card = list.querySelector(`li.msg[data-id="${state.replyFor}"]`);
    const holder = card ? card.querySelector(".replies") : null;
    if (!holder) {
      // 필터로 가려진 동안에는 작성 중인 내용을 잃지 않도록 그대로 보관합니다.
      if (replySlot.parentNode) replySlot.parentNode.removeChild(replySlot);
      replySlot.hidden = true;
      return;
    }
    if (replySlot.parentNode !== holder) holder.appendChild(replySlot);
    const msg = state.messages.find((m) => m.id === state.replyFor);
    replyTargetEl.textContent = msg ? `지시: ${shortText(msg.text) || "(" + (msg.targetName || "전체") + ")"}` : "지시";
    replySlot.hidden = false;
    replyForm.hidden = false;
    if (focus) replyTextEl.focus();
  }

  function openReply(msgId) {
    if (state.replyFor === msgId) {
      closeReply();
      return;
    }
    state.replyFor = msgId;
    renderList();
    placeReplyForm(true);
    replyForm.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function closeReply() {
    state.replyFor = null;
    replyTextEl.value = "";
    replyArchiveEl.checked = false;
    replyPicker.reset();
    if (replySlot.parentNode) replySlot.parentNode.removeChild(replySlot);
    replySlot.hidden = true;
    renderList();
  }

  replyForm.querySelector("[data-reply-cancel]").addEventListener("click", closeReply);

  function ownerNameFor(by) {
    return ctx.members.some((m) => m.name === by) ? by : "";
  }

  // 답변을 작업실 문서로도 보관합니다.
  async function archiveReplyToWorkshop(msg, reply) {
    const hasFile = reply.attachment && reply.attachment.dataUrl;
    if (!reply.text && !hasFile) return false;
    const firstLine = shortText(reply.text, 60);
    const title = firstLine || baseName(reply.attachment.name);
    const payload = {
      title: `[회의실] ${title}`,
      body: reply.text || "",
      link: "",
      owner: ownerNameFor(reply.by),
      status: "검수완료",
      source: { type: "meeting", messageId: msg.id, replyId: reply.id },
      createdAt: fs.serverTimestamp(),
      updatedAt: fs.serverTimestamp()
    };
    if (hasFile) payload.attachment = reply.attachment;
    await fs.addDoc(fs.collection(db, "workshopItems"), payload);
    return true;
  }

  replyForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const msgId = state.replyFor;
    const msg = state.messages.find((m) => m.id === msgId);
    if (!msg) {
      closeReply();
      return;
    }
    const text = replyTextEl.value.trim();
    const attachment = replyPicker.get();
    if (!text && !attachment) {
      toast("답변 내용이나 파일을 넣어 주세요.", "warn");
      replyTextEl.focus();
      return;
    }

    const reply = {
      id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      text,
      attachment: attachment || null,
      by: authorName(),
      email: ctx.user.email || "",
      at: Date.now(),
      archivedAt: null
    };
    const replies = repliesOf(msg).concat([reply]);
    const estimate = JSON.stringify({
      text: msg.text || "",
      attachment: msg.attachment || null,
      replies
    }).length;
    if (estimate > DOC_BUDGET) {
      toast("이 지시 문서에 담을 수 있는 용량을 넘었습니다. 더 작은 파일로 올리거나 새 지시로 보내 주세요.", "warn");
      return;
    }

    const submit = replyForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await fs.updateDoc(fs.doc(db, "meetingMessages", msgId), {
        replies,
        updatedAt: fs.serverTimestamp()
      });

      let archived = false;
      if (replyArchiveEl.checked) {
        archived = await archiveReplyToWorkshop(msg, reply);
        if (archived) {
          const marked = replies.map((r) =>
            r.id === reply.id ? { ...r, archivedAt: Date.now() } : r
          );
          await fs.updateDoc(fs.doc(db, "meetingMessages", msgId), { replies: marked });
        }
      }

      replyTextEl.value = "";
      replyArchiveEl.checked = false;
      replyPicker.reset();
      state.replyFor = null;
      renderList();
      toast(archived ? "답변을 등록하고 작업실에도 보관했습니다." : "답변을 등록했습니다.");
    } catch (err) {
      ctx.reportError(err);
    } finally {
      submit.disabled = false;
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
        const replies = repliesOf(m);
        const isWriting = state.replyFor === m.id;
        return `
          <li class="msg${done ? " is-done" : ""}" data-id="${esc(m.id)}">
            <div class="msg-head">
              ${targetMember ? avatarMarkup(targetMember, "sm") : ""}
              <span class="msg-target">@${esc(target)}</span>
              ${m.autoAssigned ? '<span class="badge auto">자동</span>' : ""}
              <span class="status ${esc(m.status || "대기")}">${esc(m.status || "대기")}</span>
              ${replies.length ? `<span class="badge reply-count">답변 ${replies.length}</span>` : ""}
              <span class="msg-meta">${esc(m.authorName || m.authorEmail || "")} · ${esc(fmtStamp(m.createdAt))}</span>
            </div>
            ${m.text ? `<p class="msg-body">${esc(m.text)}</p>` : ""}
            ${attachment ? attachmentBadgeMarkup(attachment, m.id, "data-dl-msg") : ""}
            ${attachment ? imagePreviewMarkup(attachment) : ""}
            <div class="msg-actions">
              <button class="btn small" data-toggle="${esc(m.id)}" data-next="${next}">${next === "완료" ? "완료로 표시" : "대기로 되돌리기"}</button>
              <button class="btn small${isWriting ? " is-on" : ""}" data-reply-toggle="${esc(m.id)}">${isWriting ? "답변 닫기" : "＋ 답변/작업물 등록"}</button>
              <button class="btn ghost small" data-del="${esc(m.id)}">삭제</button>
            </div>
            <ul class="replies${replies.length || isWriting ? "" : " is-empty"}" data-replies="${esc(m.id)}">${replies.map((r) => replyMarkup(m, r)).join("")}</ul>
          </li>`;
      })
      .join("");
    placeReplyForm(false);
  }

  // 지시 아래 들여쓰여 붙는 답변 카드
  function replyMarkup(msg, reply) {
    const attachment = reply.attachment && reply.attachment.dataUrl ? reply.attachment : null;
    const pair = `${msg.id}|${reply.id}`;
    return `
      <li class="reply" data-reply-id="${esc(reply.id)}">
        <div class="reply-head">
          <span class="reply-by">↳ ${esc(reply.by || "비서")}</span>
          <span class="reply-tag">답변</span>
          ${reply.archivedAt ? '<span class="reply-tag archived">작업실 보관</span>' : ""}
          <span class="reply-meta">${esc(fmtStamp(reply.at))}</span>
        </div>
        ${reply.text ? `<p class="reply-body">${esc(reply.text)}</p>` : ""}
        ${attachment ? attachmentBadgeMarkup(attachment, pair, "data-dl-reply") : ""}
        ${attachment ? imagePreviewMarkup(attachment) : ""}
        <div class="reply-actions">
          <button class="btn small" data-copy-reply="${esc(pair)}">복사</button>
          ${
            reply.archivedAt
              ? ""
              : `<button class="btn ghost small" data-archive-reply="${esc(pair)}">작업실에도 보관</button>`
          }
          <button class="btn ghost small" data-del-reply="${esc(pair)}">삭제</button>
        </div>
      </li>`;
  }

  function pairOf(value) {
    const [msgId, replyId] = String(value || "").split("|");
    return { msgId, replyId };
  }

  // ── 카드 동작 ───────────────────────────────────────────
  $("#meeting-list").addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;

    if (button.dataset.dlMsg) {
      const msg = state.messages.find((m) => m.id === button.dataset.dlMsg);
      if (msg) downloadAttachment(msg.attachment);
      return;
    }

    if (button.dataset.replyToggle) {
      openReply(button.dataset.replyToggle);
      return;
    }

    if (button.dataset.dlReply) {
      const { msgId, replyId } = pairOf(button.dataset.dlReply);
      const msg = state.messages.find((m) => m.id === msgId);
      const reply = msg ? replyById(msg, replyId) : null;
      if (reply) downloadAttachment(reply.attachment);
      return;
    }

    if (button.dataset.copyReply) {
      const { msgId, replyId } = pairOf(button.dataset.copyReply);
      const msg = state.messages.find((m) => m.id === msgId);
      const reply = msg ? replyById(msg, replyId) : null;
      if (!msg || !reply) return;
      const lines = [];
      if (msg.text) lines.push(`지시: ${msg.text}`);
      lines.push("");
      if (reply.text) lines.push(reply.text);
      if (reply.attachment && reply.attachment.name) {
        lines.push(`첨부: ${reply.attachment.name} (${fmtSize(reply.attachment.size)})`);
      }
      lines.push("", `— ${reply.by || "비서"} · ${fmtStamp(reply.at) || ""}`);
      const ok = await copyText(lines.join("\n").trim());
      toast(ok ? "답변을 복사했습니다." : "복사에 실패했습니다. 내용을 직접 선택해 주세요.", ok ? "" : "warn");
      return;
    }

    if (button.dataset.archiveReply) {
      const { msgId, replyId } = pairOf(button.dataset.archiveReply);
      const msg = state.messages.find((m) => m.id === msgId);
      const reply = msg ? replyById(msg, replyId) : null;
      if (!msg || !reply) return;
      button.disabled = true;
      try {
        const ok = await archiveReplyToWorkshop(msg, reply);
        if (!ok) return;
        const marked = repliesOf(msg).map((r) =>
          r.id === reply.id ? { ...r, archivedAt: Date.now() } : r
        );
        await fs.updateDoc(fs.doc(db, "meetingMessages", msg.id), { replies: marked });
        toast("작업실에도 보관했습니다.");
      } catch (err) {
        ctx.reportError(err);
      } finally {
        button.disabled = false;
      }
      return;
    }

    if (button.dataset.delReply) {
      const { msgId, replyId } = pairOf(button.dataset.delReply);
      const msg = state.messages.find((m) => m.id === msgId);
      const reply = msg ? replyById(msg, replyId) : null;
      if (!msg || !reply) return;
      if (!window.confirm("이 답변을 삭제할까요? 되돌릴 수 없습니다.")) return;
      try {
        const left = repliesOf(msg).filter((r) => r.id !== reply.id);
        await fs.updateDoc(fs.doc(db, "meetingMessages", msg.id), {
          replies: left,
          updatedAt: fs.serverTimestamp()
        });
        toast("답변을 삭제했습니다.");
      } catch (err) {
        ctx.reportError(err);
      }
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
      if (!window.confirm("이 지시를 삭제할까요? 달린 답변도 함께 사라집니다.")) return;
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
    if (replySlot.parentNode) replySlot.parentNode.removeChild(replySlot);
  };
}
