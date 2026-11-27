// 파일 첨부 — Firebase Storage(유료 전환 위험) 없이, 700KB 이하 파일을
// Base64(dataUrl)로 읽어 Firestore 문서의 attachment 필드에 함께 저장합니다.
// attachment: { name, type, size, dataUrl }
import { $, esc, toast } from "./util.js";

export const MAX_ATTACHMENT_BYTES = 700 * 1024;
export const ATTACHMENT_LIMIT_MESSAGE =
  "700KB 이하 파일만 직접 업로드 가능합니다. 대용량 파일은 참고 링크나 피클 톡으로 보내주세요.";

const TOO_LARGE = "attachment-too-large";

/** "12월 케파.xlsx" → "12월 케파" (제목을 비웠을 때 기본 제목으로 씁니다) */
export function baseName(name) {
  const text = String(name || "").trim() || "첨부파일";
  const stripped = text.replace(/\.[^./\\]+$/, "").trim();
  return stripped || text;
}

/** 1234 → "1.2KB", 716800 → "700KB" */
export function fmtSize(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return "0B";
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) {
    const kb = n / 1024;
    const text = kb >= 100 ? String(Math.round(kb)) : kb.toFixed(1).replace(/\.0$/, "");
    return `${text}KB`;
  }
  return `${(n / (1024 * 1024)).toFixed(1)}MB`;
}

export function isImageAttachment(att) {
  return !!att && /^image\//i.test(att.type || "");
}

/** 확장자/형식에 따른 아이콘 (이미지는 썸네일로 대체) */
export function iconFor(att) {
  const type = String((att && att.type) || "");
  const name = String((att && att.name) || "");
  const ext = (name.match(/\.([A-Za-z0-9]+)$/) || [])[1] || "";
  if (/^image\//i.test(type)) return "🖼️";
  if (/^application\/pdf$/i.test(type) || /^pdf$/i.test(ext)) return "📕";
  if (/sheet|excel|csv/i.test(type) || /^(xlsx?|csv)$/i.test(ext)) return "📊";
  if (/word|document/i.test(type) || /^(docx?|hwp|hwpx|txt|md)$/i.test(ext)) return "📝";
  if (/presentation|powerpoint/i.test(type) || /^pptx?$/i.test(ext)) return "📽️";
  if (/zip|compress/i.test(type) || /^(zip|7z|rar)$/i.test(ext)) return "🗜️";
  return "📎";
}

/** 파일 선택 → attachment 객체 (700KB 초과 시 code: "attachment-too-large"로 거절) */
export function readFileAsAttachment(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error("no-file"));
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      const error = new Error(TOO_LARGE);
      error.code = TOO_LARGE;
      reject(error);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      // Base64 문자열 길이까지 확인해 Firestore 문서 한도(1MB)를 넘지 않게 합니다.
      if (!dataUrl || dataUrl.length > 1000000) {
        const error = new Error(TOO_LARGE);
        error.code = TOO_LARGE;
        reject(error);
        return;
      }
      resolve({
        name: file.name || "첨부파일",
        type: file.type || "",
        size: file.size || 0,
        dataUrl
      });
    };
    reader.onerror = () => reject(reader.error || new Error("read-failed"));
    reader.readAsDataURL(file);
  });
}

/** dataUrl → Blob 다운로드 (iOS Safari 포함) */
export function downloadAttachment(att) {
  if (!att || !att.dataUrl) {
    toast("첨부파일 정보를 찾을 수 없습니다.", "warn");
    return;
  }
  try {
    const comma = att.dataUrl.indexOf(",");
    const head = comma >= 0 ? att.dataUrl.slice(0, comma) : "";
    const body = comma >= 0 ? att.dataUrl.slice(comma + 1) : att.dataUrl;
    const mime = (head.match(/^data:([^;]+)/) || [])[1] || att.type || "application/octet-stream";
    const binary = /;base64/i.test(head) ? atob(body) : decodeURIComponent(body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);

    const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
    const link = document.createElement("a");
    link.href = url;
    link.download = att.name || "attachment";
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast(`내려받는 중: ${att.name || "첨부파일"}`);
  } catch (err) {
    console.error(err);
    toast("다운로드에 실패했습니다. 파일을 다시 올려 주세요.", "warn");
  }
}

/** 목록 카드·대화 항목에 붙는 파일명 · 용량 배지 + [다운로드] 버튼 */
export function attachmentBadgeMarkup(att, id, attr = "data-dl") {
  if (!att || !att.dataUrl) return "";
  const name = att.name || "첨부파일";
  return `<div class="file-chip">
      <span class="file-ico" aria-hidden="true">${esc(iconFor(att))}</span>
      <span class="file-name" title="${esc(name)}">${esc(name)}</span>
      <span class="file-size">${esc(fmtSize(att.size))}</span>
      <button type="button" class="btn small" ${attr}="${esc(id)}">다운로드</button>
    </div>`;
}

/** 이미지 첨부 미리보기 (없으면 빈 문자열) */
export function imagePreviewMarkup(att) {
  if (!isImageAttachment(att) || !att.dataUrl) return "";
  return `<img class="file-thumb inline" src="${esc(att.dataUrl)}" alt="${esc(
    att.name || "첨부 이미지"
  )}" loading="lazy" />`;
}

/**
 * 파일 선택 UI(버튼 + 드래그&드롭)와 미리보기를 묶어 줍니다.
 * 반환값: { get, set, clear, reset }
 */
export function initAttachmentPicker(opts = {}) {
  const zone = opts.zone || (opts.dropSel ? $(opts.dropSel) : null);
  const input = opts.input || (opts.inputSel ? $(opts.inputSel) : null);
  const preview = opts.preview || (opts.previewSel ? $(opts.previewSel) : null);
  const errorBox = opts.error || (opts.errorSel ? $(opts.errorSel) : null);
  const holder = { attachment: null };
  const api = {
    get: () => holder.attachment,
    set,
    clear,
    reset
  };
  if (!zone || !input || !preview) return api;

  function setError(message) {
    if (!errorBox) return;
    errorBox.textContent = message || "";
    errorBox.hidden = !message;
  }

  function notify() {
    if (typeof opts.onChange === "function") opts.onChange(holder.attachment);
  }

  function render() {
    const att = holder.attachment;
    if (!att) {
      preview.hidden = true;
      preview.innerHTML = "";
      return;
    }
    const thumb = isImageAttachment(att)
      ? `<img class="file-thumb" src="${esc(att.dataUrl)}" alt="" />`
      : `<span class="file-ico big" aria-hidden="true">${esc(iconFor(att))}</span>`;
    preview.hidden = false;
    preview.innerHTML = `${thumb}
      <div class="file-info">
        <span class="file-name" title="${esc(att.name)}">${esc(att.name)}</span>
        <span class="file-meta">${esc(fmtSize(att.size))}${att.type ? ` · ${esc(att.type)}` : ""}</span>
      </div>
      <button type="button" class="btn ghost small" data-file-clear="1">삭제</button>`;
  }

  function set(att) {
    holder.attachment = att && att.dataUrl ? att : null;
    input.value = "";
    setError("");
    render();
    notify();
  }

  function clear() {
    set(null);
  }

  function reset() {
    holder.attachment = null;
    input.value = "";
    setError("");
    preview.hidden = true;
    preview.innerHTML = "";
    zone.classList.remove("is-drag", "is-busy");
    notify();
  }

  async function take(file) {
    if (!file) return;
    setError("");
    zone.classList.add("is-busy");
    try {
      holder.attachment = await readFileAsAttachment(file);
      render();
      toast(`첨부: ${holder.attachment.name} (${fmtSize(holder.attachment.size)})`);
    } catch (err) {
      holder.attachment = null;
      render();
      const tooLarge = err && err.code === TOO_LARGE;
      setError(tooLarge ? ATTACHMENT_LIMIT_MESSAGE : "파일을 읽지 못했습니다. 다른 파일로 다시 시도해 주세요.");
      input.value = "";
      if (tooLarge) toast(ATTACHMENT_LIMIT_MESSAGE, "warn");
    } finally {
      zone.classList.remove("is-busy");
      notify();
    }
  }

  input.addEventListener("change", () => {
    const file = input.files && input.files[0];
    take(file);
  });

  preview.addEventListener("click", (event) => {
    if (!event.target.closest("[data-file-clear]")) return;
    clear();
  });

  zone.addEventListener("dragover", (event) => {
    event.preventDefault();
    zone.classList.add("is-drag");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("is-drag"));
  zone.addEventListener("drop", (event) => {
    event.preventDefault();
    zone.classList.remove("is-drag");
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    take(file);
  });

  return api;
}
