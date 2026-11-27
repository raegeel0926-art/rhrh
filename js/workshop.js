// 작업실 — 문서 · 자료함
import { $, esc, toast, fmtStamp, copyText } from "./util.js";

const STATUSES = ["요청", "작성중", "검수완료"];

// 다음 상태 전환 (마지막에서 처음으로 순환)
const NEXT_STATUS = { 요청: "작성중", 작성중: "검수완료", 검수완료: "요청" };
const NEXT_LABEL = { 요청: "작성중으로", 작성중: "검수완료로", 검수완료: "요청으로 되돌리기" };

export function initWorkshop(ctx) {
  const { db, fs } = ctx;
  const state = { items: [], filter: "all", editingId: null, openBody: new Set() };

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

  // ── 새 작업 / 수정 폼 ───────────────────────────────────
  const form = $("#item-form");

  function openForm(item) {
    state.editingId = item ? item.id : null;
    $("#item-id").value = item ? item.id : "";
    $("#item-title").value = item ? item.title || "" : "";
    $("#item-body").value = item ? item.body || "" : "";
    $("#item-link").value = item ? item.link || "" : "";
    $("#item-status").value = item ? item.status || "요청" : "요청";
    fillOwnerOptions(item ? item.owner || "" : "");
    form.hidden = false;
    $("#item-title").focus();
    form.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function closeForm() {
    state.editingId = null;
    form.reset();
    form.hidden = true;
  }

  $("#btn-item-new").addEventListener("click", () => openForm(null));
  $("#item-form-cancel").addEventListener("click", closeForm);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const title = $("#item-title").value.trim();
    if (!title) return;
    const payload = {
      title,
      body: $("#item-body").value,
      link: $("#item-link").value.trim(),
      owner: $("#item-owner").value,
      status: $("#item-status").value,
      updatedAt: fs.serverTimestamp()
    };
    try {
      if (state.editingId) {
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
        const link = item.link
          ? `<a class="item-link" href="${esc(item.link)}" target="_blank" rel="noopener noreferrer">${esc(item.link)}</a>`
          : "";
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
            ${link}
            <div class="item-actions">
              <button class="btn small" data-copy="${esc(item.id)}">복사</button>
              <button class="btn small" data-next="${esc(item.id)}">${NEXT_LABEL[status] || "상태 전환"}</button>
              ${body ? `<button class="btn ghost small" data-fold="${esc(item.id)}">${isOpen ? "접기" : "펼치기"}</button>` : ""}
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
    const id =
      button.dataset.copy || button.dataset.next || button.dataset.fold || button.dataset.edit || button.dataset.del;
    const item = state.items.find((i) => i.id === id);
    if (!item) return;

    if (button.dataset.copy) {
      const text = [
        item.title || "",
        `담당: ${item.owner || "미지정"} / 상태: ${item.status || "요청"}`,
        "",
        item.body || "",
        item.link ? `\n링크: ${item.link}` : ""
      ].join("\n").trim();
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
