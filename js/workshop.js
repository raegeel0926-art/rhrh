// 작업실 — 문서 · 자료함
import { $, esc, toast, fmtStamp, copyText } from "./util.js";
import {
  initAttachmentPicker,
  attachmentBadgeMarkup,
  imagePreviewMarkup,
  downloadAttachment,
  fmtSize
} from "./attach.js";

const STATUSES = ["요청", "작성중", "검수완료"];

// 다음 상태 전환 (마지막에서 처음으로 순환)
const NEXT_STATUS = { 요청: "작성중", 작성중: "검수완료", 검수완료: "요청" };
const NEXT_LABEL = { 요청: "작성중으로", 작성중: "검수완료로", 검수완료: "요청으로 되돌리기" };

/** "12월 케파.xlsx" → "12월 케파" (제목을 비웠을 때 기본 제목) */
function baseName(name) {
  const text = String(name || "").trim() || "첨부파일";
  const stripped = text.replace(/\.[^./\\]+$/, "").trim();
  return stripped || text;
}

export function initWorkshop(ctx) {
  const { db, fs } = ctx;
  const state = {
    items: [],
    filter: "all",
    editingId: null,
    originalAttachment: null,
    openBody: new Set()
  };

  const query = fs.query(fs.collection(db, "workshopItems"), fs.orderBy("createdAt", "desc"));
  let unsub = fs.onSnapshot(
    query,
    (snap) => {
      state.items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderList();
    },
    (err) => ctx.reportError(err)
  );

  // ── 담당자 선택지 ───────────────────────────────────────
  function fillOwnerOptions(selected) {
    const select = $("#item-owner");
    const options = ['<option value="">미지정</option>']
      .concat(
        ctx.members.map(
          (m) =>
            `<option value="${esc(m.name)}"${m.name === selected ? " selected" : ""}>${esc(m.name)}${
              m.handle ? " " + esc(m.handle) : ""
            }</option>`
        )
      )
      .join("");
    select.innerHTML = options;
  }
  ctx.onMembersChanged(() => fillOwnerOptions($("#item-owner").value));
  fillOwnerOptions("");

  // ── 필터 ────────────────────────────────────────────────
  $("#workshop-filters").addEventListener("click", (event) => {
    const chip = event.target.closest("[data-status]");
    if (!chip) return;
    state.filter = chip.dataset.status;
    Array.from($("#workshop-filters").children).forEach((c) => c.classList.toggle("is-on", c === chip));
    renderList();
  });

  // ── 첨부파일 (700KB 이하 · Firestore 문서에 Base64로 함께 저장) ──
  const picker = initAttachmentPicker({
    dropSel: "#item-drop",
    inputSel: "#item-file",
    previewSel: "#item-file-preview",
    errorSel: "#item-file-error"
  });

  // ── 새 작업 / 수정 폼 ───────────────────────────────────
  const form = $("#item-form");

  function openForm(item) {
    state.editingId = item ? item.id : null;
    state.originalAttachment = (item && item.attachment) || null;
    $("#item-id").value = item ? item.id : "";
    $("#item-title").value = item ? item.title || "" : "";
    $("#item-body").value = item ? item.body || "" : "";
    $("#item-link").value = item ? item.link || "" : "";
    $("#item-status").value = item ? item.status || "요청" : "요청";
    fillOwnerOptions(item ? item.owner || "" : "");
    picker.set(state.originalAttachment);
    form.hidden = false;
    $("#item-title").focus();
    form.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function closeForm() {
    state.editingId = null;
    state.originalAttachment = null;
    form.reset();
    picker.reset();
    form.hidden = true;
  }

  $("#btn-item-new").addEventListener("click", () => openForm(null));
  $("#item-form-cancel").addEventListener("click", closeForm);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const attachment = picker.get();
    const titleInput = $("#item-title").value.trim();
    // 파일만 올려도 등록되도록, 제목이 비면 파일명을 제목으로 씁니다.
    const title = titleInput || (attachment ? baseName(attachment.name) : "");
    if (!title) {
      toast("제목을 입력하거나 파일을 첨부해 주세요.", "warn");
      $("#item-title").focus();
      return;
    }
    const payload = {
      title,
      body: $("#item-body").value,
      link: $("#item-link").value.trim(),
      owner: $("#item-owner").value,
      status: $("#item-status").value,
      updatedAt: fs.serverTimestamp()
    };
    if (attachment) payload.attachment = attachment;

    const submit = form.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    try {
      if (state.editingId) {
        // 기존 첨부를 지운 경우 필드 자체를 제거합니다.
        if (!attachment && state.originalAttachment) payload.attachment = fs.deleteField();
        await fs.updateDoc(fs.doc(db, "workshopItems", state.editingId), payload);
        toast("작업을 수정했습니다.");
      } else {
        await fs.addDoc(fs.collection(db, "workshopItems"), {
          ...payload,
          createdAt: fs.serverTimestamp()
        });
        toast("작업을 등록했습니다.");
      }
      closeForm();
    } catch (err) {
      ctx.reportError(err);
    } finally {
      if (submit) submit.disabled = false;
    }
  });

  // ── 목록 ────────────────────────────────────────────────
  function renderList() {
    const wrap = $("#workshop-list");
    const items = state.items.filter((i) => state.filter === "all" || i.status === state.filter);
    if (!items.length) {
      wrap.innerHTML = `<p class="empty">${
        state.filter === "all" ? "등록된 작업이 없습니다." : `"${esc(state.filter)}" 상태의 작업이 없습니다.`
      }</p>`;
      return;
    }
    wrap.innerHTML = items
      .map((item) => {
        const status = item.status || "요청";
        const isOpen = state.openBody.has(item.id);
        const body = item.body || "";
        const attachment = item.attachment && item.attachment.dataUrl ? item.attachment : null;
        const link = item.link
          ? `<a class="item-link" href="${esc(item.link)}" target="_blank" rel="noopener noreferrer">${esc(item.link)}</a>`
          : "";
        const canFold = !!(body || attachment);
        const preview = isOpen ? imagePreviewMarkup(attachment) : "";
        return `
          <article class="item" data-id="${esc(item.id)}">
            <div class="item-head">
              <h4 class="item-title">${esc(item.title || "제목 없음")}</h4>
              <span class="status ${esc(status)}">${esc(status)}</span>
            </div>
            <div class="item-meta">
              <span>담당 ${esc(item.owner || "미지정")}</span>
              <span class="muted">· ${esc(fmtStamp(item.updatedAt || item.createdAt))}</span>
            </div>
            ${body ? `<p class="item-body${isOpen ? " is-open" : ""}">${esc(body)}</p>` : ""}
            ${attachment ? attachmentBadgeMarkup(attachment, item.id, "data-dl") : ""}
            ${preview}
            ${link}
            <div class="item-actions">
              <button class="btn small" data-copy="${esc(item.id)}">복사</button>
              <button class="btn small" data-next="${esc(item.id)}">${NEXT_LABEL[status] || "상태 전환"}</button>
              ${canFold ? `<button class="btn ghost small" data-fold="${esc(item.id)}">${isOpen ? "접기" : "펼치기"}</button>` : ""}
              <button class="btn ghost small" data-edit="${esc(item.id)}">수정</button>
              <button class="btn ghost small" data-del="${esc(item.id)}">삭제</button>
            </div>
          </article>`;
      })
      .join("");
  }

  // ── 카드 동작 ───────────────────────────────────────────
  $("#workshop-list").addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;

    if (button.dataset.dl) {
      const target = state.items.find((i) => i.id === button.dataset.dl);
      if (target) downloadAttachment(target.attachment);
      return;
    }

    const id =
      button.dataset.copy || button.dataset.next || button.dataset.fold || button.dataset.edit || button.dataset.del;
    const item = state.items.find((i) => i.id === id);
    if (!item) return;

    if (button.dataset.copy) {
      const lines = [
        item.title || "",
        `담당: ${item.owner || "미지정"} / 상태: ${item.status || "요청"}`,
        ""
      ];
      if (item.body) lines.push(item.body);
      if (item.attachment && item.attachment.name) {
        lines.push(`첨부: ${item.attachment.name} (${fmtSize(item.attachment.size)})`);
      }
      if (item.link) lines.push(`링크: ${item.link}`);
      const text = lines.join("\n").trim();
      const ok = await copyText(text);
      toast(ok ? "작업 내용을 복사했습니다." : "복사에 실패했습니다. 본문을 직접 선택해 주세요.", ok ? "" : "warn");
      return;
    }

    if (button.dataset.next) {
      const status = item.status || "요청";
      const next = NEXT_STATUS[status] || "요청";
      try {
        await fs.updateDoc(fs.doc(db, "workshopItems", item.id), {
          status: next,
          updatedAt: fs.serverTimestamp()
        });
        toast(`상태를 "${next}"(으)로 바꿨습니다.`);
      } catch (err) {
        ctx.reportError(err);
      }
      return;
    }

    if (button.dataset.fold) {
      if (state.openBody.has(id)) state.openBody.delete(id);
      else state.openBody.add(id);
      renderList();
      return;
    }

    if (button.dataset.edit) {
      openForm(item);
      return;
    }

    if (button.dataset.del) {
      if (!window.confirm(`"${item.title}" 작업을 삭제할까요? 되돌릴 수 없습니다.`)) return;
      try {
        await fs.deleteDoc(fs.doc(db, "workshopItems", item.id));
        toast("삭제했습니다.");
      } catch (err) {
        ctx.reportError(err);
      }
    }
  });

  renderList();

  return function dispose() {
    unsub();
  };
}

export { STATUSES };
