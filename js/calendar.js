// 캘린더 — 월간 달력 + 일정 목록 (업무 마감 · 회의)
import { $, esc, toast, dateStr, todayStr, fmtDayLabel, pad2 } from "./util.js";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

export function initCalendar(ctx) {
  const { db, fs } = ctx;
  const today = new Date();
  const state = {
    year: today.getFullYear(),
    month: today.getMonth(), // 0-11
    selected: todayStr(),
    events: []
  };

  let unsub = fs.onSnapshot(
    fs.query(fs.collection(db, "calendarEvents"), fs.orderBy("date", "asc")),
    (snap) => {
      state.events = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      renderGrid();
      renderDay();
      renderMonthList();
    },
    (err) => ctx.reportError(err)
  );

  const eventsOn = (ymd) => state.events.filter((e) => e.date === ymd);

  // ── 달력 ────────────────────────────────────────────────
  function renderGrid() {
    $("#cal-title").textContent = `${state.year}년 ${state.month + 1}월`;

    const first = new Date(state.year, state.month, 1);
    const offset = first.getDay();
    const daysInMonth = new Date(state.year, state.month + 1, 0).getDate();
    const cells = [];

    for (let i = 0; i < offset; i += 1) cells.push('<div class="day empty" aria-hidden="true"></div>');

    for (let d = 1; d <= daysInMonth; d += 1) {
      const date = new Date(state.year, state.month, d);
      const ymd = `${state.year}-${pad2(state.month + 1)}-${pad2(d)}`;
      const dayEvents = eventsOn(ymd);
      const dots = dayEvents
        .slice(0, 4)
        .map((e) => `<span class="dot${e.done ? " done" : ""}"></span>`)
        .join("");
      const more = dayEvents.length > 4 ? `<span class="day-more">+${dayEvents.length - 4}</span>` : "";
      const classes = [
        "day",
        date.getDay() === 0 ? "sun" : "",
        date.getDay() === 6 ? "sat" : "",
        ymd === todayStr() ? "today" : "",
        ymd === state.selected ? "sel" : ""
      ]
        .filter(Boolean)
        .join(" ");
      cells.push(`
        <button class="${classes}" data-date="${ymd}" aria-label="${fmtDayLabel(ymd)} 일정 ${dayEvents.length}건">
          <span class="num">${d}</span>
          <span class="dots">${dots}</span>
          ${more}
        </button>`);
    }

    $("#cal-grid").innerHTML = cells.join("");
  }

  // ── 선택일 일정 ─────────────────────────────────────────
  function renderDay() {
    $("#cal-day-title").textContent = fmtDayLabel(state.selected);
    const list = eventsOn(state.selected).slice().sort(sortEvents);
    $("#cal-day-count").textContent = list.length ? `${list.length}건` : "";

    if (!list.length) {
      $("#cal-events").innerHTML = '<li class="empty">이 날의 일정이 없습니다.</li>';
      return;
    }
    $("#cal-events").innerHTML = list.map(eventRow).join("");
  }

  function sortEvents(a, b) {
    if (a.done !== b.done) return a.done ? 1 : -1;
    return (a.time || "99:99").localeCompare(b.time || "99:99");
  }

  function eventRow(event) {
    return `
      <li class="event${event.done ? " is-done" : ""}" data-id="${esc(event.id)}">
        <input type="checkbox" class="check" ${event.done ? "checked" : ""} data-done="${esc(event.id)}" aria-label="완료" />
        <div class="event-main">
          <span class="event-title">${esc(event.title || "제목 없음")}</span>
          <span class="event-meta">${event.time ? esc(event.time) : "종일"}${event.done ? " · 완료" : ""}</span>
        </div>
        <button class="event-del" data-del="${esc(event.id)}" title="삭제" aria-label="삭제">✕</button>
      </li>`;
  }

  // ── 이번 달 전체 일정 ───────────────────────────────────
  function renderMonthList() {
    const prefix = `${state.year}-${pad2(state.month + 1)}`;
    const list = state.events
      .filter((e) => (e.date || "").startsWith(prefix))
      .sort((a, b) => (a.date || "").localeCompare(b.date || "") || sortEvents(a, b));

    const box = $("#cal-month-events");
    if (!list.length) {
      box.innerHTML = '<li class="empty">이번 달 일정이 없습니다.</li>';
      return;
    }
    box.innerHTML = list
      .map(
        (e) => `
        <li class="event${e.done ? " is-done" : ""}" data-id="${esc(e.id)}">
          <div class="event-main">
            <span class="event-title">${esc(e.title || "제목 없음")}</span>
            <span class="event-meta">${esc(fmtDayLabel(e.date))}${e.time ? " · " + esc(e.time) : ""}</span>
          </div>
        </li>`
      )
      .join("");
  }

  // ── 이벤트 ──────────────────────────────────────────────
  $("#cal-grid").addEventListener("click", (event) => {
    const cell = event.target.closest("[data-date]");
    if (!cell) return;
    state.selected = cell.dataset.date;
    const [y, m] = state.selected.split("-").map(Number);
    if (Number(y) !== state.year || Number(m) - 1 !== state.month) {
      state.year = Number(y);
      state.month = Number(m) - 1;
      renderGrid();
    } else {
      renderGrid();
    }
    renderDay();
  });

  $("#cal-prev").addEventListener("click", () => shiftMonth(-1));
  $("#cal-next").addEventListener("click", () => shiftMonth(1));
  $("#cal-today").addEventListener("click", () => {
    const now = new Date();
    state.year = now.getFullYear();
    state.month = now.getMonth();
    state.selected = dateStr(now);
    renderGrid();
    renderDay();
  });

  function shiftMonth(delta) {
    const date = new Date(state.year, state.month + delta, 1);
    state.year = date.getFullYear();
    state.month = date.getMonth();
    // 선택일이 새 달에 없으면 1일로 이동
    const [sy, sm] = state.selected.split("-").map(Number);
    if (Number(sy) !== state.year || Number(sm) - 1 !== state.month) {
      state.selected = `${state.year}-${pad2(state.month + 1)}-01`;
    }
    renderGrid();
    renderDay();
    renderMonthList();
  }

  $("#event-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const titleInput = $("#event-title");
    const title = titleInput.value.trim();
    if (!title) return;
    try {
      await fs.addDoc(fs.collection(db, "calendarEvents"), {
        title,
        date: state.selected,
        time: $("#event-time").value || "",
        done: false,
        createdAt: fs.serverTimestamp()
      });
      titleInput.value = "";
      $("#event-time").value = "";
      toast("일정을 추가했습니다.");
    } catch (err) {
      ctx.reportError(err);
    }
  });

  async function handleListClick(event) {
    const del = event.target.closest("[data-del]");
    if (!del) return;
    if (!window.confirm("이 일정을 삭제할까요?")) return;
    try {
      await fs.deleteDoc(fs.doc(db, "calendarEvents", del.dataset.del));
      toast("일정을 삭제했습니다.");
    } catch (err) {
      ctx.reportError(err);
    }
  }

  $("#cal-events").addEventListener("click", handleListClick);
  $("#cal-events").addEventListener("change", async (event) => {
    const box = event.target.closest("[data-done]");
    if (!box) return;
    try {
      await fs.updateDoc(fs.doc(db, "calendarEvents", box.dataset.done), {
        done: box.checked,
        updatedAt: fs.serverTimestamp()
      });
    } catch (err) {
      ctx.reportError(err);
    }
  });

  renderGrid();
  renderDay();
  renderMonthList();

  return function dispose() {
    unsub();
  };
}
