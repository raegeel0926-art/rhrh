/* 이래희 님 합동 비서실 — shared office app
 * 디자인·기능: hyem0316/hh (office-bg, 3D 피클, 하늘색 테마) 기반
 * 데이터: Firebase Auth(구글 로그인) + Firestore (pickle-office-91ed3)
 * GitHub Pages에서 빌드 도구 없이 바로 동작합니다.
 */
import { firebaseConfig, isFirebaseConfigured } from './firebase-config.js';
import { loadFirebase } from './fb.js';

/* ─────────────── 상수 ─────────────── */

var CAPTAIN = {
  id: 'captain', name: '대장님', label: '대장님(래희)', handle: '@leelaehui8',
  emoji: '👑', char: '👑', color: '#b4831f', kind: 'captain'
};

/* 대장님(래희) 본인의 피클 = 햄꼬봉. 이름 옆에 '내 피클' 표지를 붙인다. */
var OWN_PICKLE_ID = 'leelaehui8';

var MEMBERS = [
  { id: 'leelaehui8', name: '햄꼬봉', handle: '@leelaehui8', emoji: '⚡', char: '1', color: '#0369a1', sprite: 'pickle-1.png', role: '수치분석 · 엑셀 · 총괄' },
  { id: 'laehui22', name: '래희2', handle: '@laehui22', emoji: '📮', char: '2', color: '#0f766e', sprite: 'pickle-2.png', role: '대외 공문 · 메일 초안' },
  { id: 'laehui39', name: '래희3', handle: '@laehui39', emoji: '📝', char: '3', color: '#b45309', sprite: 'pickle-3.png', role: '회의록 · 마감 · 검수' }
];

var ROOMS = [
  { id: 'meeting', name: '대회의실', emoji: '🪑', hint: '다 같이 모여 이야기하는 방', color: '#0369a1' },
  { id: 'command', name: '지휘실', emoji: '🎯', hint: '대장님 지시를 받는 방', color: '#0f766e' },
  { id: 'lounge', name: '라운지', emoji: '☕', hint: '잠깐 쉬어가는 방', color: '#b45309' }
];

var STATUSES = [
  { id: 'waiting', label: '대기 중', emoji: '⚪' },
  { id: 'working', label: '작업 중', emoji: '🟢' },
  { id: 'resting', label: '휴식 중', emoji: '🌙' }
];

var TASK_STATUSES = [
  { id: 'waiting', label: '⚪ 대기', board: '대기' },
  { id: 'doing', label: '🟢 진행 중', board: '진행 중' },
  { id: 'done', label: '✅ 완료', board: '완료' }
];

/* 작업실 분류 — 생산관리 업무 기준 */
var CATEGORIES = [
  { id: '생산계획', color: '#0369a1' },
  { id: '고객사대응', color: '#be123c' },
  { id: '회의록', color: '#0f766e' },
  { id: '공문·메일', color: '#b45309' },
  { id: '일반', color: '#64748b' }
];

var DEFAULT_PROFILE = {
  leelaehui8: { room: 'command', status: 'waiting' },
  laehui22: { room: 'meeting', status: 'working' },
  laehui39: { room: 'lounge', status: 'waiting' }
};

var QUOTA_PRESETS = [
  { label: '100% 여유', value: 100 },
  { label: '70%', value: 70 },
  { label: '40%', value: 40 },
  { label: '10% 부족', value: 10 }
];

var QUOTA_PLANS = ['무료 플랜', '유료 플랜', '알 수 없음'];
var ASSIGN_ALL = '모두';

/* 사용자가 정한 릴레이 당번 기준: 앞 비서의 잔량이 20% 남을 때까지 당번 유지 */
var DUTY_MIN_PERCENT = 20;

/* 회의실 지시 상태 — 5분 감시(check.sh)가 '대기'와 새 답변만 챙긴다 */
var INSTRUCTION_STATUS = '대기';
var INSTRUCTION_DONE = '완료';
var CHAT_STATUS = '대화';

var ALLOWED_EMAIL = 'raegeel0926@gmail.com';
var ATTACH_LIMIT = 700 * 1024;          /* 파일 하나 700KB 이하 */
var ATTACH_MAX = 3;                      /* 메시지당 최대 3개 */
var DOC_BUDGET = 900000;                 /* Firestore 1MB 문서 한도 아래로 */
var BUILD_VERSION = '4.0.1';

var LS = {
  tab: 'pickle.tab.v4',
  room: 'pickle.room.v4'
};

/* ─────────────── 도우미 ─────────────── */

function $(id) { return document.getElementById(id); }

function identityById(id) {
  if (!id) return null;
  if (id === CAPTAIN.id) return CAPTAIN;
  for (var i = 0; i < MEMBERS.length; i++) {
    if (MEMBERS[i].id === id) return MEMBERS[i];
  }
  return null;
}

function memberById(id) {
  for (var i = 0; i < MEMBERS.length; i++) {
    if (MEMBERS[i].id === id) return MEMBERS[i];
  }
  return null;
}

function identityLabel(id) {
  var it = identityById(id);
  if (!it) return '이름 없음';
  return it.kind === 'captain' ? CAPTAIN.label : it.name;
}

/* 아바타 — 비서 번호를 동그라미 안에 (색으로도 구분) */
function avatarHtml(it, small) {
  return '<span class="avatar' + (small ? ' sm' : '') + '" style="--c:' + it.color + '">' + escapeHtml(it.char) + '</span>';
}

/* '내 피클' 표지 — 햄꼬봉(대장님 본인 피클) 이름 옆에만 붙는다. */
function ownTag(id, small) {
  if (id !== OWN_PICKLE_ID) return '';
  return '<span class="own-tag' + (small ? ' sm' : '') + '">내 피클</span>';
}

/* 받침에 따라 '로' / '으로' */
function roJosa(word) {
  var w = String(word || '');
  if (!w) return '으로';
  var c = w.charCodeAt(w.length - 1);
  if (c >= 0xAC00 && c <= 0xD7A3) {
    var jong = (c - 0xAC00) % 28;
    return (jong === 0 || jong === 8) ? '로' : '으로';
  }
  if (c >= 48 && c <= 57) {
    return '036'.indexOf(w.charAt(w.length - 1)) >= 0 ? '으로' : '로';
  }
  return '으로';
}

function eulJosa(word) {
  var w = String(word || '');
  if (!w) return '를';
  var c = w.charCodeAt(w.length - 1);
  if (c >= 0xAC00 && c <= 0xD7A3) {
    var jong = (c - 0xAC00) % 28;
    return jong === 0 ? '를' : '을';
  }
  if (c >= 48 && c <= 57) {
    return '013678'.indexOf(w.charAt(w.length - 1)) >= 0 ? '을' : '를';
  }
  return '를';
}

function roomById(id) {
  for (var i = 0; i < ROOMS.length; i++) {
    if (ROOMS[i].id === id) return ROOMS[i];
  }
  return ROOMS[0];
}

function statusById(id) {
  for (var i = 0; i < STATUSES.length; i++) {
    if (STATUSES[i].id === id) return STATUSES[i];
  }
  return STATUSES[0];
}

function catById(id) {
  for (var i = 0; i < CATEGORIES.length; i++) {
    if (CATEGORIES[i].id === id) return CATEGORIES[i];
  }
  return { id: id || '일반', color: '#64748b' };
}

function pad2(n) { return n < 10 ? '0' + n : '' + n; }

function fmtClock(ts) {
  var d = new Date(Number(ts) || 0);
  var h = d.getHours();
  var ap = h < 12 ? '오전' : '오후';
  var hh = h % 12 === 0 ? 12 : h % 12;
  return ap + ' ' + hh + ':' + pad2(d.getMinutes());
}

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function fmtDay(ts) {
  var d = new Date(Number(ts) || 0);
  var now = new Date();
  if (sameDay(d, now)) return '오늘';
  var y = new Date(now.getTime() - 86400000);
  if (sameDay(d, y)) return '어제';
  var label = (d.getFullYear() === now.getFullYear()) ? '' : d.getFullYear() + '. ';
  return label + (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
}

function fmtStamp(ts) {
  if (!ts) return '';
  var d = new Date(Number(ts) || 0);
  var now = new Date();
  if (sameDay(d, now)) return '오늘 ' + fmtClock(ts);
  return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + fmtClock(ts);
}

/* Firestore Timestamp / 숫자 / ISO 문자열 → 밀리초 */
function toMillis(value) {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    var t = Date.parse(value);
    return isNaN(t) ? 0 : t;
  }
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value.seconds === 'number') return value.seconds * 1000;
  return 0;
}

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

var MENTION_RE = (function () {
  var names = [];
  for (var i = 0; i < MEMBERS.length; i++) {
    names.push(MEMBERS[i].name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  }
  return new RegExp('@(' + names.join('|') + ')', 'g');
})();

function highlightMentions(escaped) {
  return escaped.replace(MENTION_RE, function (all, name) {
    return '<span class="mention">@' + name + '</span>';
  });
}

function linkify(html) {
  return html.replace(/(https?:\/\/[^\s<]+)/g, function (url) {
    var clean = url.replace(/[.,:;"')\]}]+$/, '');
    var tail = url.slice(clean.length);
    return '<a href="' + clean + '" target="_blank" rel="noopener noreferrer">' + clean + '</a>' + tail;
  });
}

function richText(text) {
  return linkify(highlightMentions(escapeHtml(text)));
}

function uid(prefix) {
  return prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
}

function findById(list, id) {
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i];
  }
  return null;
}

function clone(obj) {
  var out = {};
  for (var k in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, k)) out[k] = obj[k];
  }
  return out;
}

var toastTimer = null;
function toast(msg, ms) {
  var el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.hidden = true; }, ms || 2600);
}

function copyText(text, okMsg) {
  var done = function () { toast(okMsg || '복사했어요'); };
  var fallback = function () {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    if (ok) done(); else toast('복사하지 못했어요. 길게 눌러 직접 복사해 주세요.');
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(done, fallback);
  } else {
    fallback();
  }
}

function autoGrow(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
}

function optionsHtml(list, selected, labeler) {
  var html = '';
  for (var i = 0; i < list.length; i++) {
    var item = list[i];
    html += '<option value="' + escapeHtml(item.id) + '"' + (item.id === selected ? ' selected' : '') + '>'
      + escapeHtml(labeler ? labeler(item) : item.label) + '</option>';
  }
  return html;
}

function fmtBytes(n) {
  if (!n || n < 1024) return (n || 0) + 'B';
  if (n < 1048576) return Math.round(n / 1024) + 'KB';
  return (n / 1048576).toFixed(1) + 'MB';
}

function clipText(s, n) {
  var t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
}

/* ────────────── 상태 ─────────────── */

var state = {
  tab: 'map',
  room: 'meeting',
  connected: false,
  fbError: null,
  authUser: null,
  chat: [],
  todos: [],
  memos: [],
  pins: {},
  profiles: {},
  quotas: {},
  replyFor: null,
  editingMemoId: null,
  mapBuilt: false,
  pickleId: null,
  openTaskBody: {},
  pendingFiles: []
};

var fb = null;            /* { app, auth, authApi, db, dbApi } */
var current = null;       /* FirestoreAdapter */
var channels = { chat: [], todos: [], memos: [], pins: [], profiles: [], quotas: [] };

function emit(name, payload) {
  var list = channels[name];
  for (var i = 0; i < list.length; i++) {
    try { list[i](payload); } catch (e) { console.error(e); }
  }
}

function profileOf(id) {
  var p = state.profiles ? state.profiles[id] : null;
  var d = DEFAULT_PROFILE[id] || { room: 'meeting', status: 'waiting' };
  return {
    room: (p && p.room) ? p.room : d.room,
    status: (p && p.status) ? p.status : d.status
  };
}

function defaultQuotas() {
  var out = {};
  for (var i = 0; i < MEMBERS.length; i++) {
    out[MEMBERS[i].id] = { percent: null, plan: '무료 플랜', updated: null };
  }
  return out;
}

function clampPercent(n) {
  if (n === null || n === undefined || n === '') return null;
  var v = Number(n);
  if (isNaN(v)) return null;
  if (v < 0) return 0;
  if (v > 100) return 100;
  return Math.round(v);
}

function quotaOf(id) {
  var q = state.quotas ? state.quotas[id] : null;
  var pct = (q && q.percent !== null && q.percent !== undefined) ? clampPercent(q.percent) : null;
  return {
    percent: pct,
    plan: (q && q.plan) ? String(q.plan) : '무료 플랜',
    updated: (q && q.updated) ? Number(q.updated) : null
  };
}

function quotaColor(pct) {
  if (pct === null || pct === undefined) return '#94a9bd';
  if (pct >= 60) return '#2f9e72';
  if (pct >= 30) return '#c08a1e';
  return '#c0504a';
}

/* 메시지 시각 (ts → createdAt 순) */
function msgTs(m) {
  return Number(m && m.ts) || toMillis(m && m.createdAt) || Number(m && m.at) || 0;
}

/* ─────────────── 데이터 어댑터: Firestore ─────────────── */

function FirestoreAdapter(fbApi) {
  this.fb = fbApi;
  this.unsubs = [];
  this.started = false;
}

FirestoreAdapter.prototype.start = function () {
  if (this.started) return Promise.resolve();
  this.started = true;
  var self = this;
  var fs = this.fb.dbApi;
  var db = this.fb.db;

  /* 연결 확인 + 읽기 권한 확인 (규칙이 막으면 여기서 걸린다) */
  return fs.getDoc(fs.doc(db, 'officeState', 'main')).then(function (snap) {
    self.watchAll(snap);
    state.connected = true;
    renderLiveBadge();
    renderSettingsStatus();
  }).catch(function (err) {
    self.started = false;
    throw err;
  });
};

FirestoreAdapter.prototype.watchAll = function (firstSnap) {
  var self = this;
  var fs = this.fb.dbApi;
  var db = this.fb.db;

  if (firstSnap) self.applyOfficeState(firstSnap);
  this.unsubs.push(fs.onSnapshot(fs.doc(db, 'officeState', 'main'), function (snap) {
    self.applyOfficeState(snap);
    state.connected = true;
    renderLiveBadge();
  }, function (err) { self.fail(err); }));

  this.unsubs.push(fs.onSnapshot(
    fs.query(fs.collection(db, 'meetingMessages'), fs.limit(300)),
    function (snap) {
      var list = snap.docs.map(function (d) {
        var data = d.data() || {};
        data.id = d.id;
        return data;
      });
      emit('chat', list);
    },
    function (err) { self.fail(err); }
  ));

  this.unsubs.push(fs.onSnapshot(
    fs.query(fs.collection(db, 'workshopItems'), fs.limit(300)),
    function (snap) {
      var list = snap.docs.map(function (d) {
        var data = d.data() || {};
        data.id = d.id;
        return normalizeTask(data);
      });
      emit('todos', list);
    },
    function (err) { self.fail(err); }
  ));

  this.unsubs.push(fs.onSnapshot(
    fs.query(fs.collection(db, 'officeNotes'), fs.limit(200)),
    function (snap) {
      var list = snap.docs.map(function (d) {
        var data = d.data() || {};
        data.id = d.id;
        return data;
      });
      emit('memos', list);
    },
    function (err) { self.fail(err); }
  ));
};

FirestoreAdapter.prototype.applyOfficeState = function (snap) {
  var d = (snap && snap.exists && snap.exists()) ? (snap.data() || {}) : {};
  emit('profiles', d.profiles || {});
  emit('pins', d.pins || {});
  emit('quotas', d.quotas || {});
};

FirestoreAdapter.prototype.fail = function (err) {
  state.fbError = describeFirestoreError(err);
  renderLiveBadge();
  renderConnBanner();
  renderSettingsStatus();
  console.error('[firestore]', err);
};

FirestoreAdapter.prototype.stop = function () {
  for (var i = 0; i < this.unsubs.length; i++) {
    try { this.unsubs[i](); } catch (e) { /* 무시 */ }
  }
  this.unsubs = [];
  this.started = false;
};

FirestoreAdapter.prototype.mergeState = function (patch, label) {
  var self = this;
  patch.updatedAt = this.fb.dbApi.serverTimestamp();
  return this.fb.dbApi.setDoc(
    this.fb.dbApi.doc(this.fb.db, 'officeState', 'main'), patch, { merge: true }
  ).catch(function (err) {
    self.fail(err);
    toast((label || '저장') + '에 실패했어요.', 'error');
  });
};

FirestoreAdapter.prototype.setPin = function (room, id) {
  var pins = {};
  pins[room] = id || null;
  return this.mergeState({ pins: pins }, '공지 고정');
};

FirestoreAdapter.prototype.saveProfile = function (memberId, profile) {
  var profiles = {};
  profiles[memberId] = profile;
  return this.mergeState({ profiles: profiles }, '비서 상태 저장');
};

FirestoreAdapter.prototype.saveQuota = function (memberId, quota) {
  var quotas = {};
  quotas[memberId] = quota;
  return this.mergeState({ quotas: quotas }, '사용량 저장');
};

FirestoreAdapter.prototype.addChat = function (msg) {
  var self = this;
  return this.fb.dbApi.setDoc(
    this.fb.dbApi.doc(this.fb.db, 'meetingMessages', msg.id), msg
  ).catch(function (err) {
    self.fail(err);
    toast('메시지를 보내지 못했어요.', 'error');
    throw err;
  });
};

FirestoreAdapter.prototype.updateChat = function (id, patch) {
  var self = this;
  patch.updatedAt = this.fb.dbApi.serverTimestamp();
  return this.fb.dbApi.updateDoc(
    this.fb.dbApi.doc(this.fb.db, 'meetingMessages', id), patch
  ).catch(function (err) {
    self.fail(err);
    toast('저장에 실패했어요.', 'error');
    throw err;
  });
};

FirestoreAdapter.prototype.deleteChat = function (id) {
  var self = this;
  var pins = state.pins || {};
  var changes = [];
  for (var room in pins) {
    if (Object.prototype.hasOwnProperty.call(pins, room) && pins[room] === id) {
      changes.push(this.setPin(room, null));
    }
  }
  return Promise.all(changes).then(function () {
    return self.fb.dbApi.deleteDoc(self.fb.dbApi.doc(self.fb.db, 'meetingMessages', id));
  }).catch(function (err) {
    self.fail(err);
    toast('삭제하지 못했어요.', 'error');
    throw err;
  });
};

FirestoreAdapter.prototype.saveTodo = function (todo) {
  var self = this;
  var data = {
    title: todo.title,
    category: todo.category || '일반',
    assignee: todo.assignee || ASSIGN_ALL,
    status: todo.status || 'waiting',
    by: todo.by || CAPTAIN.id,
    ts: todo.ts || Date.now(),
    createdAt: this.fb.dbApi.serverTimestamp(),
    updatedAt: this.fb.dbApi.serverTimestamp()
  };
  if (todo.body) data.body = todo.body;
  if (todo.attachment) data.attachment = todo.attachment;
  if (todo.link) data.link = todo.link;
  if (todo.source) data.source = todo.source;
  return this.fb.dbApi.setDoc(
    this.fb.dbApi.doc(this.fb.db, 'workshopItems', todo.id), data
  ).catch(function (err) {
    self.fail(err);
    toast('작업을 저장하지 못했어요.', 'error');
    throw err;
  });
};

FirestoreAdapter.prototype.patchTodo = function (id, patch) {
  var self = this;
  patch.updatedAt = this.fb.dbApi.serverTimestamp();
  return this.fb.dbApi.updateDoc(
    this.fb.dbApi.doc(this.fb.db, 'workshopItems', id), patch
  ).catch(function (err) {
    self.fail(err);
    toast('작업을 저장하지 못했어요.', 'error');
    throw err;
  });
};

FirestoreAdapter.prototype.deleteTodo = function (id) {
  var self = this;
  return this.fb.dbApi.deleteDoc(
    this.fb.dbApi.doc(this.fb.db, 'workshopItems', id)
  ).catch(function (err) {
    self.fail(err);
    toast('작업을 삭제하지 못했어요.', 'error');
    throw err;
  });
};

FirestoreAdapter.prototype.saveMemo = function (memo) {
  var self = this;
  return this.fb.dbApi.setDoc(
    this.fb.dbApi.doc(this.fb.db, 'officeNotes', memo.id), {
      title: memo.title || '',
      body: memo.body || '',
      pinned: !!memo.pinned,
      by: memo.by || CAPTAIN.id,
      ts: memo.ts || Date.now(),
      updated: memo.updated || Date.now(),
      createdAt: this.fb.dbApi.serverTimestamp()
    }
  ).catch(function (err) {
    self.fail(err);
    toast('메모를 저장하지 못했어요.', 'error');
    throw err;
  });
};

FirestoreAdapter.prototype.deleteMemo = function (id) {
  var self = this;
  return this.fb.dbApi.deleteDoc(
    this.fb.dbApi.doc(this.fb.db, 'officeNotes', id)
  ).catch(function (err) {
    self.fail(err);
    toast('메모를 삭제하지 못했어요.', 'error');
    throw err;
  });
};

/* 예전 작업실 문서(요청·작성중·검수완료, owner, body 없음)도 읽을 수 있게 맞춘다 */
function normalizeTask(t) {
  var legacyStatus = { '요청': 'waiting', '작성중': 'doing', '검수완료': 'done' };
  var out = clone(t);
  out.status = legacyStatus[t.status] || t.status || 'waiting';
  if (out.status !== 'waiting' && out.status !== 'doing' && out.status !== 'done') out.status = 'waiting';
  if (!out.category) out.category = '일반';
  if (!out.assignee) {
    var owner = String(t.owner || '').trim();
    var found = null;
    for (var i = 0; i < MEMBERS.length; i++) {
      if (owner && (owner === MEMBERS[i].name || owner === MEMBERS[i].handle)) found = MEMBERS[i].id;
    }
    out.assignee = found || (owner ? ASSIGN_ALL : ASSIGN_ALL);
  }
  out.ts = Number(t.ts) || toMillis(t.createdAt) || 0;
  if (!out.title) out.title = '(제목 없음)';
  return out;
}

function describeFirestoreError(err) {
  var code = String((err && err.code) || '');
  var msg = String((err && err.message) || err || '');
  if (code.indexOf('permission-denied') >= 0 || /permission/i.test(msg)) {
    return 'Firestore 규칙이 이 계정의 읽기/쓰기를 막고 있어요. 허용된 계정(raegeel0926@gmail.com)인지, 규칙이 게시됐는지 확인해 주세요.';
  }
  if (code.indexOf('unavailable') >= 0 || /offline|network/i.test(msg)) {
    return 'Firestore에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.';
  }
  if (code.indexOf('failed-precondition') >= 0) {
    return 'Firestore 색인/설정 문제로 읽지 못했어요. (' + msg + ')';
  }
  return msg || 'Firestore 오류가 났어요.';
}

/* ─────────────── 렌더: 상단 ─────────────── */

function renderLiveBadge() {
  var badge = $('liveBadge');
  if (!badge) return;
  badge.classList.remove('live', 'local', 'connecting', 'error');
  if (state.fbError) {
    badge.classList.add('error');
    badge.textContent = '● 연결 오류';
    badge.title = state.fbError;
    $('brandSub').textContent = '이래희 님 전용 · 연결을 확인해 주세요';
  } else if (state.connected) {
    badge.classList.add('live');
    badge.textContent = '● 실시간 연결';
    badge.title = 'Firebase Firestore 실시간 동기화';
    $('brandSub').textContent = '이래희 님 전용 · 비서 3명 실시간 공유';
  } else {
    badge.classList.add('connecting');
    badge.textContent = '● 연결 중';
    badge.title = 'Firestore에 연결하고 있어요';
    $('brandSub').textContent = '이래희 님 전용 · 비서 3명';
  }
  renderConnBanner();
}

function renderConnBanner() {
  var box = $('connBanner');
  if (!box) return;
  if (state.fbError) {
    box.hidden = false;
    $('connBannerText').textContent = state.fbError;
    var btn = box.querySelector('button');
    if (btn) btn.textContent = '설정 열기';
  } else {
    box.hidden = true;
  }
}

/* ─────────────── 렌더: 오피스 평면도 (걸어다니는 피클) ─────────────── */

function buildOfficeShell() {
  var box = $('officeMap');
  if (!box) return;

  box.innerHTML =
    '<div class="om-canvas">'
    + '<div class="om-lobby">'
    + '<span class="om-logo" aria-hidden="true">🏢</span>'
    + '<span class="om-lobby-text"><b>이래희 님 합동 비서실</b><i>따뜻한 사무실 · 좌우로 밀어 구경하세요</i></span>'
    + '<span class="om-clock" id="omClock"></span>'
    + '</div>'
    + '<div class="om-floor-scroll">'
    + '<div class="om-floor">'
    + zoneHtml('meeting', '🪑', '대회의실', '')
    + zoneHtml('command', '🎯', '지휘실', '')
    + zoneHtml('lounge', '☕', '라운지', '')
    + '</div>'
    + '</div>'
    + '<p class="om-hint">방을 누르면 그 방의 회의실로 들어가고, 피클을 누르면 상태를 볼 수 있어요.</p>'
    + '</div>';

  state.mapBuilt = true;
  updateOfficeClock();
  initCritters();
}

function zoneHtml(room, emoji, name, inner) {
  var r = roomById(room);
  return '<div class="om-zone om-' + room + '" data-room="' + room + '" role="button" tabindex="0"'
    + ' style="--c:' + r.color + '" aria-label="' + escapeHtml(name) + '로 들어가기">'
    + '<span class="om-zone-head"><i aria-hidden="true">' + emoji + '</i>' + escapeHtml(name)
    + '<b class="om-count" data-count="' + room + '">0명</b></span>'
    + inner
    + '<span class="om-go">회의실로 →</span>'
    + '<span class="om-people" data-people="' + room + '"></span>'
    + '</div>';
}

function updateOfficeClock() {
  var el = $('omClock');
  if (el) el.textContent = fmtClock(Date.now());
}

/* ── 걷는 피클 엔진 ── */

var critters = [];
var mapRaf = null;
var mapLast = 0;
var mapActive = false;

function prefersReducedMotion() {
  try {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {
    return false;
  }
}

function initCritters() {
  critters = [];
  for (var i = 0; i < MEMBERS.length; i++) {
    var m = MEMBERS[i];
    var p = profileOf(m.id);
    var holder = document.querySelector('.om-people[data-people="' + p.room + '"]')
      || document.querySelector('.om-people');
    if (!holder) continue;

    var el = document.createElement('button');
    el.type = 'button';
    el.className = 'om-critter';
    el.setAttribute('data-member', m.id);
    el.setAttribute('aria-label', m.name + ' 상태 보기');
    el.style.setProperty('--c', m.color);
    el.style.setProperty('--bo', ((i % 3) * 7) + 'px');
    el.innerHTML = '<span class="om-bubble"></span>'
      + '<span class="oc-fig">'
      + '<img class="oc-sprite" src="' + m.sprite + '?v=' + BUILD_VERSION + '" alt="' + escapeHtml(m.name) + '" draggable="false">'
      + '</span>'
      + '<span class="oc-name">' + escapeHtml(m.name) + ownTag(m.id, true) + '</span>';
    holder.appendChild(el);

    critters.push({
      el: el,
      fig: el.querySelector('.oc-fig'),
      bubble: el.querySelector('.om-bubble'),
      id: m.id,
      room: p.room,
      x: 0,
      y: 0,
      tx: 0,
      ty: 0,
      sx: (0.06 + (i * 0.618) % 0.88),
      sy: (0.12 + (i * 0.382) % 0.8),
      speed: 13 + (i % 4) * 2.2,
      wait: 0.4 + i * 0.5,
      ready: false,
      left: false
    });
  }
  startMapLoop();
}

function critterBounds(c) {
  var holder = c.el.parentNode;
  if (!holder) return null;
  var W = holder.clientWidth;
  var H = holder.clientHeight;
  if (!W || !H) return null;
  var bw = c.el.offsetWidth || 46;
  var bh = c.el.offsetHeight || 52;
  return {
    minX: 5,
    maxX: Math.max(8, W - bw - 5),
    minY: 52,
    maxY: Math.max(56, H - bh - 2),
    w: W
  };
}

function clampNum(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function placeCritter(c, b) {
  if (!b) return;
  if (!c.ready) {
    var spot = freeSpot(c, b);
    c.x = spot.x;
    c.y = spot.y;
    c.tx = c.x;
    c.ty = c.y;
    c.ready = true;
  }
  c.x = clampNum(c.x, b.minX, b.maxX);
  c.y = clampNum(c.y, b.minY, b.maxY);
  c.tx = clampNum(c.tx, b.minX, b.maxX);
  c.ty = clampNum(c.ty, b.minY, b.maxY);
  c.el.style.transform = 'translate3d(' + c.x.toFixed(1) + 'px,' + c.y.toFixed(1) + 'px,0)';

  /* 말풍선이 방 밖으로 잘리지 않게 좌우로 살짝 밀어 준다 */
  if (c.bubble) {
    var cx = c.x + 23;
    var half = 58;
    var shift = 0;
    if (cx - half < 3) shift = 3 - (cx - half);
    else if (cx + half > b.w - 3) shift = (b.w - 3) - (cx + half);
    c.bubble.style.setProperty('--bx', shift.toFixed(1) + 'px');
  }
}

/* 가구 위에 올라서지 않게, office-bg.png의 가구 위치에 맞춰 피해야 하는 사각형(비율 좌표) */
var WALK_AVOID = {
  meeting: [[0.22, 0.25, 0.78, 0.74]],
  command: [
    [0.20, 0.26, 0.84, 0.46],
    [0.18, 0.56, 0.84, 0.76]
  ],
  lounge: [
    [0.06, 0.14, 0.94, 0.28],
    [0.14, 0.30, 0.72, 0.44],
    [0.40, 0.52, 0.92, 0.88]
  ]
};

function freeSpot(c, b) {
  var holder = c.el.parentNode;
  var W = holder ? holder.clientWidth : 0;
  var H = holder ? holder.clientHeight : 0;
  var bw = c.el.offsetWidth || 46;
  var bh = c.el.offsetHeight || 52;
  var room = profileOf(c.id).room;
  var rects = WALK_AVOID[room] || [];
  var fallback = { x: (b.minX + b.maxX) / 2, y: b.maxY };

  function blockedAt(x, y) {
    var fx = (x + bw / 2) / (W || 1);
    var fy = (y + bh / 2) / (H || 1);
    for (var j = 0; j < rects.length; j++) {
      var r = rects[j];
      if (fx > r[0] && fx < r[2] && fy > r[1] && fy < r[3]) return true;
    }
    return false;
  }

  for (var i = 0; i < 18; i++) {
    var x = b.minX + Math.random() * (b.maxX - b.minX);
    var y = b.minY + Math.random() * (b.maxY - b.minY);
    if (blockedAt(x, y)) continue;
    if (c.ready) {
      var cross = false;
      for (var t = 0.25; t < 1; t += 0.25) {
        if (blockedAt(c.x + (x - c.x) * t, c.y + (y - c.y) * t)) { cross = true; break; }
      }
      if (cross) continue;
    }
    return { x: x, y: y };
  }
  return fallback;
}

function stepCritters(dt) {
  for (var i = 0; i < critters.length; i++) {
    var c = critters[i];
    var b = critterBounds(c);
    if (!b) continue;
    placeCritter(c, b);
    if (prefersReducedMotion()) continue;

    if (c.wait > 0) {
      c.wait -= dt;
      continue;
    }

    var dx = c.tx - c.x;
    var dy = c.ty - c.y;
    var dist = Math.sqrt(dx * dx + dy * dy);

    if (dist < 1.5) {
      c.wait = 1.3 + Math.random() * 2.8;
      var next = freeSpot(c, b);
      c.tx = next.x;
      c.ty = next.y;
      continue;
    }

    var step = Math.min(dist, c.speed * dt);
    c.x += (dx / dist) * step;
    c.y += (dy / dist) * step;

    if (c.fig) {
      var goingLeft = dx < -0.6;
      if (goingLeft !== c.left) {
        c.left = goingLeft;
        c.fig.classList.toggle('left', goingLeft);
      }
    }
    c.el.style.transform = 'translate3d(' + c.x.toFixed(1) + 'px,' + c.y.toFixed(1) + 'px,0)';
  }
}

function mapTick(ts) {
  if (!mapActive) { mapRaf = null; return; }
  if (!mapLast) mapLast = ts;
  var dt = Math.min(0.06, Math.max(0, (ts - mapLast) / 1000));
  mapLast = ts;
  stepCritters(dt);
  mapRaf = requestAnimationFrame(mapTick);
}

function startMapLoop() {
  mapActive = true;
  if (mapRaf) return;
  mapLast = 0;
  mapRaf = requestAnimationFrame(mapTick);
}

function stopMapLoop() {
  mapActive = false;
}

function doingTitleFor(id) {
  for (var i = 0; i < state.todos.length; i++) {
    var t = state.todos[i];
    if (t.assignee === id && (t.status || 'waiting') === 'doing') return t.title;
  }
  for (var j = 0; j < state.todos.length; j++) {
    var t2 = state.todos[j];
    if (t2.assignee === ASSIGN_ALL && (t2.status || 'waiting') === 'doing') return t2.title;
  }
  return '';
}

function bubbleFor(id) {
  var p = profileOf(id);
  if (p.status === 'resting') return '잠깐 쉬는 중 ☕';
  var doing = doingTitleFor(id);
  if (p.status === 'working') return doing ? clipText(doing, 13) : '일하는 중 💻';
  if (p.status === 'waiting') return doing ? clipText(doing, 13) : '다음 지시 기다려요';
  return statusById(p.status).label;
}

function renderMap() {
  if (!state.mapBuilt) buildOfficeShell();

  var counts = {};
  for (var r = 0; r < ROOMS.length; r++) counts[ROOMS[r].id] = 0;
  for (var i = 0; i < MEMBERS.length; i++) {
    var pr = profileOf(MEMBERS[i].id);
    counts[pr.room] = (counts[pr.room] || 0) + 1;
  }
  for (var rid in counts) {
    if (!Object.prototype.hasOwnProperty.call(counts, rid)) continue;
    var badge = document.querySelector('.om-count[data-count="' + rid + '"]');
    if (badge) badge.textContent = counts[rid] + '명';
  }

  for (var k = 0; k < critters.length; k++) {
    var c = critters[k];
    var p = profileOf(c.id);
    var holder = document.querySelector('.om-people[data-people="' + p.room + '"]');
    if (holder && c.el.parentNode !== holder) {
      holder.appendChild(c.el);
      c.room = p.room;
      c.ready = false;
    }
    if (c.bubble) {
      var txt = bubbleFor(c.id);
      c.bubble.textContent = txt;
      c.bubble.title = txt;
    }
  }

  updateOfficeClock();
  renderMapTasks();
}

function renderMapTasks() {
  var el = $('mapTasks');
  if (!el) return;
  var items = state.todos.filter(function (t) { return (t.status || 'waiting') !== 'done'; });
  items.sort(function (a, b) {
    var pa = (a.status === 'doing') ? 0 : 1;
    var pb = (b.status === 'doing') ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return (Number(a.ts) || 0) - (Number(b.ts) || 0);
  });
  var top = items.slice(0, 4);
  if (!top.length) {
    el.innerHTML = '<li class="map-empty">지금 맡은 일이 없어요. 작업실에서 지시해 보세요.</li>';
    return;
  }
  var html = '';
  for (var i = 0; i < top.length; i++) {
    var t = top[i];
    var cat = catById(t.category);
    var who = (t.assignee === ASSIGN_ALL) ? '모두' : identityLabel(t.assignee);
    var dot = (t.status === 'doing') ? 's-working' : 's-waiting';
    html += '<li class="map-task"><i class="dot ' + dot + '"></i>'
      + '<span class="tag" style="--c:' + cat.color + '">' + escapeHtml(cat.id) + '</span>'
      + '<span class="mt-title">' + escapeHtml(t.title) + '</span>'
      + '<span class="mt-who">' + escapeHtml(who) + '</span></li>';
  }
  el.innerHTML = html;
}

/* ─────────────── 렌더: 회의실 ─────────────── */

function attsOf(m) {
  var out = [];
  if (Array.isArray(m.attachments)) out = m.attachments.slice();
  else if (m.attachments && typeof m.attachments === 'object') {
    out = Object.keys(m.attachments).map(function (k) { return m.attachments[k]; });
  }
  if (m.attachment && (m.attachment.data || m.attachment.dataUrl)) out.push(m.attachment);
  return out.filter(function (a) { return a && (a.data || a.dataUrl); });
}

function repliesOf(m) {
  if (!m || !Array.isArray(m.replies)) return [];
  return m.replies.filter(function (r) { return r && (r.id || r.text || r.attachment); });
}

function isInstruction(m) {
  var st = m && m.status;
  return st === INSTRUCTION_STATUS || st === INSTRUCTION_DONE || (!!m.targetId && st !== CHAT_STATUS);
}

function renderRoomTabs() {
  var html = '';
  for (var i = 0; i < ROOMS.length; i++) {
    var r = ROOMS[i];
    html += '<button class="room-tab' + (r.id === state.room ? ' active' : '') + '" type="button" data-room="' + r.id + '" style="--c:' + r.color + '">'
      + r.emoji + ' ' + escapeHtml(r.name) + '</button>';
  }
  $('roomTabs').innerHTML = html;

  var room = roomById(state.room);
  $('roomTitle').textContent = room.name;
  $('roomEmoji').textContent = room.emoji;

  var names = [];
  for (var j = 0; j < MEMBERS.length; j++) {
    if (profileOf(MEMBERS[j].id).room === room.id) names.push(MEMBERS[j].name);
  }
  $('roomWho').textContent = names.length ? ('비서 ' + names.length + '명 · ' + names.join(', ')) : '지금은 비어 있는 방이에요';

  var hint = $('composerHint');
  if (hint) {
    hint.innerHTML = (room.id === 'command')
      ? '🎯 지휘실은 <b>모든 메시지가 업무 지시</b>로 접수돼요 (지목이 없으면 당번에게) · Enter 전송'
      : '@이름 을 넣으면 그 비서에게 <b>업무 지시</b>로 접수돼요 · Enter 전송';
  }
}

function renderAnnouncement() {
  var box = $('announcement');
  var textEl = $('announceText');
  var pinnedId = state.pins ? state.pins[state.room] : null;
  var msg = pinnedId ? findById(state.chat, pinnedId) : null;
  if (!msg || (msg.room || 'meeting') !== state.room) { box.hidden = true; return; }
  box.hidden = false;
  var body = msg.text || '';
  if (!body && attsOf(msg).length) body = '[사진/파일]';
  textEl.textContent = (msg.authorName || identityLabel(msg.sender)) + ': ' + body;
}

function renderAttachmentsHtml(atts, hasText) {
  var list = Array.isArray(atts) ? atts : (atts && typeof atts === 'object' ? Object.keys(atts).map(function (k) { return atts[k]; }) : []);
  if (!list.length) return '';
  var out = '<div class="bubble-atts' + (hasText ? '' : ' only') + '">';
  for (var i = 0; i < list.length; i++) {
    var a = list[i];
    var src = a && (a.data || a.dataUrl);
    if (!a || !src) continue;
    var safeName = escapeHtml(a.name || '첨부파일');
    var safeData = escapeHtml(src);
    if (a.type && String(a.type).indexOf('image/') === 0) {
      out += '<div class="att-img-wrap">'
        + '<img class="att-img" src="' + safeData + '" alt="' + safeName + '">'
        + '<a class="att-img-save" href="' + safeData + '" download="' + safeName + '">💾 저장 (' + safeName + ')</a>'
        + '</div>';
    } else {
      out += '<a class="att-file" href="' + safeData + '" download="' + safeName + '">📎 ' + safeName + ' (' + fmtBytes(a.size) + ')</a>';
    }
  }
  out += '</div>';
  return out;
}

/* 인라인 답변 작성 폼 (한 번 만들어 옮겨 다니며 쓴다) */
var replyForm = null;
var replyFile = null;

function ensureReplyForm() {
  if (replyForm) return replyForm;
  replyForm = document.createElement('form');
  replyForm.className = 'reply-form';
  replyForm.noValidate = true;
  replyForm.innerHTML =
    '<p class="reply-form-target" data-target></p>'
    + '<textarea rows="3" placeholder="답변·작업물 내용을 적으세요. (파일만 첨부해도 등록됩니다)"></textarea>'
    + '<div class="reply-file">'
    + '  <label class="attach-btn sm" title="파일 첨부">📎<input type="file" hidden accept="image/*,.pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,.hwp,.hwpx,.zip"></label>'
    + '  <span class="reply-file-name" data-file-name>파일 없음 · 700KB 이하</span>'
    + '</div>'
    + '<p class="error" data-error hidden></p>'
    + '<div class="reply-form-row">'
    + '  <label class="check inline">답하는 사람 <select class="select sm" data-by></select></label>'
    + '  <label class="check inline"><input type="checkbox" data-archive> 작업실에도 보관</label>'
    + '</div>'
    + '<div class="reply-form-actions">'
    + '  <button class="btn ghost sm" type="button" data-cancel>취소</button>'
    + '  <button class="btn primary sm" type="submit">답변 등록</button>'
    + '</div>';

  var bySel = replyForm.querySelector('[data-by]');
  var opts = '';
  for (var i = 0; i < MEMBERS.length; i++) {
    opts += '<option value="' + MEMBERS[i].id + '">' + escapeHtml(MEMBERS[i].name) + '</option>';
  }
  bySel.innerHTML = opts;

  var fileInput = replyForm.querySelector('input[type="file"]');
  var nameEl = replyForm.querySelector('[data-file-name]');
  var errEl = replyForm.querySelector('[data-error]');

  fileInput.addEventListener('change', function () {
    var f = fileInput.files && fileInput.files[0];
    if (!f) return;
    nameEl.textContent = '읽는 중…';
    readOneFile(f).then(function (item) {
      replyFile = item;
      nameEl.textContent = item.name + ' (' + fmtBytes(item.size) + ')';
      errEl.hidden = true;
    }).catch(function (err) {
      replyFile = null;
      nameEl.textContent = '파일 없음 · 700KB 이하';
      errEl.textContent = (err && err.message) ? err.message : '파일을 읽지 못했어요.';
      errEl.hidden = false;
      fileInput.value = '';
    });
  });

  replyForm.querySelector('[data-cancel]').addEventListener('click', function () { closeReplyForm(); });
  replyForm.addEventListener('submit', submitReply);
  return replyForm;
}

function closeReplyForm() {
  state.replyFor = null;
  replyFile = null;
  if (replyForm) {
    replyForm.reset();
    var nameEl = replyForm.querySelector('[data-file-name]');
    if (nameEl) nameEl.textContent = '파일 없음 · 700KB 이하';
    var errEl = replyForm.querySelector('[data-error]');
    if (errEl) errEl.hidden = true;
    if (replyForm.parentNode) replyForm.parentNode.removeChild(replyForm);
  }
  renderChat();
}

function placeReplyForm() {
  ensureReplyForm();
  if (!state.replyFor) {
    if (replyForm.parentNode) replyForm.parentNode.removeChild(replyForm);
    return;
  }
  var msg = findById(state.chat, state.replyFor);
  if (!msg) {
    if (replyForm.parentNode) replyForm.parentNode.removeChild(replyForm);
    return;
  }
  var slot = document.querySelector('.replies[data-replies="' + state.replyFor + '"]');
  if (!slot) {
    if (replyForm.parentNode) replyForm.parentNode.removeChild(replyForm);
    return;
  }
  var target = replyForm.querySelector('[data-target]');
  target.textContent = '지시: ' + (clipText(msg.text, 50) || '(@' + (msg.targetName || '전체') + ')')
    + (attsOf(msg).length ? ' · 📎' : '');
  slot.appendChild(replyForm);
  var bySel = replyForm.querySelector('[data-by]');
  if (bySel && msg.targetId && memberById(msg.targetId)) bySel.value = msg.targetId;
}

function renderChat() {
  var list = $('chatList');
  if (!list) return;
  var nearBottom = (list.scrollHeight - list.scrollTop - list.clientHeight) < 140;

  var msgs = state.chat.filter(function (m) { return (m.room || 'meeting') === state.room; });
  msgs.sort(function (a, b) { return msgTs(a) - msgTs(b); });

  var pinnedId = state.pins ? state.pins[state.room] : null;
  var html = '';
  var restoring = !!state.replyFor;

  if (!msgs.length) {
    html = '<div class="empty"><span class="empty-emoji">💬</span>아직 이 방에는 대화가 없어요.<br>첫 말을 건네 보세요.</div>';
  }

  var lastDay = '';
  for (var i = 0; i < msgs.length; i++) {
    var m = msgs[i];
    var tsVal = msgTs(m);
    var day = tsVal ? fmtDay(tsVal) : '';
    if (day && day !== lastDay) {
      html += '<div class="day"><span>' + escapeHtml(day) + '</span></div>';
      lastDay = day;
    }

    var it = identityById(m.sender);
    var inst = isInstruction(m);
    /* 업무 지시는 카드처럼 왼쪽에 두어 답변 스레드가 바로 아래에 붙게 한다 */
    var mine = (m.sender === CAPTAIN.id) && !inst;
    var isPinned = (pinnedId === m.id);
    var done = m.status === INSTRUCTION_DONE;
    var badge;
    if (!it) {
      badge = '<span class="badge">👤 ' + escapeHtml(m.authorName || '알 수 없음') + '</span>';
    } else if (it.kind === 'captain') {
      badge = '<span class="badge captain">👑 ' + escapeHtml(CAPTAIN.label) + '</span>';
    } else {
      badge = '<span class="badge" style="--c:' + it.color + '">' + escapeHtml(it.name) + ownTag(it.id, true) + '</span>';
    }

    var head = badge;
    if (inst) {
      head += '<span class="inst-chip">지시</span>';
      var target = memberById(m.targetId);
      head += '<span class="target-chip"' + (target ? ' style="--c:' + target.color + '"' : '') + '>@'
        + escapeHtml(m.targetName || (m.targetId === 'all' ? '전체' : '전체')) + '</span>';
      if (m.autoAssigned) head += '<span class="status-chip" style="color:#0369a1;background:#e6f4fd;border-color:#cfe8fa">자동</span>';
      head += '<span class="status-chip' + (done ? ' done' : '') + '">' + (done ? '완료' : '대기') + '</span>';
      var n = repliesOf(m).length;
      if (n) head += '<span class="status-chip" style="color:#24785e;background:#eefaf5;border-color:#d3ece2">답변 ' + n + '</span>';
    }
    if (tsVal) head += '<span class="msg-time">' + fmtClock(tsVal) + '</span>';

    var bodyHtml = (m.text ? richText(m.text) : '') + renderAttachmentsHtml(attsOf(m), !!m.text);
    var isWriting = (state.replyFor === m.id);

    html += '<div class="msg' + (mine ? ' mine' : '') + (inst ? ' inst' : '') + '" data-id="' + escapeHtml(m.id) + '">'
      + '<div class="msg-head">' + head + '</div>'
      + '<div class="bubble">' + bodyHtml + '</div>';

    if (inst) {
      html += '<div class="inst-foot">'
        + '<button type="button" class="act-btn" data-act="toggle">' + (done ? '대기로 되돌리기' : '완료로 표시') + '</button>'
        + '<button type="button" class="act-btn' + (isWriting ? ' on' : '') + '" data-act="reply">' + (isWriting ? '답변 닫기' : '＋ 답변/작업물 등록') + '</button>'
        + '<button type="button" class="act-btn" data-act="copy">복사</button>'
        + '<button type="button" class="act-btn danger" data-act="del">삭제</button>'
        + '</div>'
        + '<div class="replies" data-replies="' + escapeHtml(m.id) + '">' + repliesMarkup(m) + '</div>';
    } else {
      html += '<div class="msg-tools">'
        + '<button type="button" data-act="pin" class="' + (isPinned ? 'on' : '') + '">' + (isPinned ? '📌 고정됨' : '📌 고정') + '</button>'
        + '<button type="button" data-act="del">삭제</button>'
        + '</div>';
    }

    html += '</div>';
  }

  list.innerHTML = html;
  if (restoring) placeReplyForm();
  if (nearBottom) list.scrollTop = list.scrollHeight;
  renderAnnouncement();
}

function repliesMarkup(m) {
  var out = '';
  var replies = repliesOf(m);
  for (var i = 0; i < replies.length; i++) {
    var r = replies[i];
    var pair = m.id + '|' + r.id;
    var atts = r.attachment ? [r.attachment] : (Array.isArray(r.attachments) ? r.attachments : []);
    out += '<div class="reply" data-reply-id="' + escapeHtml(r.id || '') + '">'
      + '<div class="reply-head">'
      + '<span class="reply-by">↳ ' + escapeHtml(r.by || '비서') + '</span>'
      + '<span class="reply-tag">답변</span>'
      + (r.archivedAt ? '<span class="reply-tag archived">작업실 보관</span>' : '')
      + '<span class="reply-time">' + escapeHtml(fmtStamp(r.at)) + '</span>'
      + '</div>'
      + (r.text ? '<p class="reply-text">' + richText(r.text) + '</p>' : '')
      + renderAttachmentsHtml(atts, !!r.text)
      + '<div class="reply-actions">'
      + '<button type="button" class="act-btn" data-act="copy-reply" data-pair="' + escapeHtml(pair) + '">복사</button>'
      + (r.archivedAt ? '' : '<button type="button" class="act-btn" data-act="archive" data-pair="' + escapeHtml(pair) + '">작업실에도 보관</button>')
      + '<button type="button" class="act-btn danger" data-act="del-reply" data-pair="' + escapeHtml(pair) + '">삭제</button>'
      + '</div></div>';
  }
  return out;
}

function renderChatTools() {
  var html = '<button class="tool-chip mention" type="button" data-kind="at" title="멘션 넣기">@ 멘션</button>';
  for (var j = 0; j < MEMBERS.length; j++) {
    html += '<button class="tool-chip mention" type="button" data-kind="mention" data-value="' + escapeHtml(MEMBERS[j].name) + '">@' + escapeHtml(MEMBERS[j].name) + '</button>';
  }
  $('chatTools').innerHTML = html;
}

/* ─────────────── 렌더: 작업실 ─────────────── */

function renderTasks() {
  var counts = { waiting: 0, doing: 0, done: 0 };
  for (var i = 0; i < state.todos.length; i++) {
    var st = state.todos[i].status || 'waiting';
    if (counts[st] === undefined) counts[st] = 0;
    counts[st]++;
  }

  var html = '';
  for (var c = 0; c < TASK_STATUSES.length; c++) {
    var col = TASK_STATUSES[c];
    var items = state.todos.filter(function (t) { return (t.status || 'waiting') === col.id; });
    items.sort(function (a, b) { return (Number(b.ts) || 0) - (Number(a.ts) || 0); });

    var cards = '';
    for (var j = 0; j < items.length; j++) {
      var t = items[j];
      var cat = catById(t.category);
      var who = (t.assignee === ASSIGN_ALL) ? '모두' : identityLabel(t.assignee);
      var open = !!state.openTaskBody[t.id];
      var atts = t.attachment ? [t.attachment] : [];
      cards += '<article class="task' + (col.id === 'done' ? ' done' : '') + '" data-id="' + escapeHtml(t.id) + '">'
        + '<div class="task-top"><span class="tag" style="--c:' + cat.color + '">' + escapeHtml(cat.id) + '</span>'
        + '<button class="x" type="button" data-act="delete" aria-label="삭제">✕</button></div>'
        + '<p class="task-title">' + escapeHtml(t.title) + '</p>'
        + (t.body ? '<div class="task-body' + (open ? ' open' : '') + '">' + escapeHtml(t.body) + '</div>'
          + '<button type="button" class="task-fold" data-act="fold">' + (open ? '접기' : '내용 보기') + '</button>' : '')
        + (atts.length ? renderAttachmentsHtml(atts, true) : '')
        + (t.link ? '<a class="task-att" href="' + escapeHtml(t.link) + '" target="_blank" rel="noopener noreferrer">🔗 ' + escapeHtml(t.link) + '</a>' : '')
        + '<div class="task-meta"><span>👤 ' + escapeHtml(who) + '</span><span>' + escapeHtml(fmtStamp(t.ts)) + '</span></div>'
        + '<div class="task-foot">'
        + '<select class="status-select" data-act="status" aria-label="상태">'
        + optionsHtml(TASK_STATUSES, col.id, function (x) { return x.label; })
        + '</select>'
        + '</div></article>';
    }
    if (!cards) cards = '<p class="board-empty">비어 있어요</p>';

    html += '<section class="board-col" data-col="' + col.id + '">'
      + '<div class="board-col-head">' + escapeHtml(col.label) + '<b>' + counts[col.id] + '</b></div>'
      + '<div class="board-cards">' + cards + '</div>'
      + '</section>';
  }
  $('board').innerHTML = html;

  var openCount = counts.waiting + counts.doing;
  var tab = document.querySelector('.tab[data-tab="tasks"]');
  if (tab) {
    tab.innerHTML = '📋 작업실' + (openCount > 0 ? ' <span class="tab-count">' + openCount + '</span>' : '');
  }
  renderMapTasks();
}

/* ─────────────── 렌더: AI 한도 / 당번 ─────────────── */

function weekStartMs() {
  var d = new Date();
  var day = (d.getDay() + 6) % 7; /* 월요일=0 */
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - day);
  return d.getTime();
}

/* 이번 주 회의실 답변·완료 지시·작업실 활동으로 남은 여유를 어림한다 */
function autoActivityOf(memberId) {
  var since = weekStartMs();
  var member = memberById(memberId);
  var replies = 0;
  var tasks = 0;
  var lastTs = 0;

  for (var i = 0; i < state.chat.length; i++) {
    var m = state.chat[i];
    if (!m) continue;
    var rs = repliesOf(m);
    for (var j = 0; j < rs.length; j++) {
      var r = rs[j];
      var byMe = (r.byId && r.byId === memberId) || (!r.byId && member && r.by === member.name);
      var at = Number(r.at) || 0;
      if (byMe && at >= since) {
        replies++;
        if (at > lastTs) lastTs = at;
      }
    }
    if (m.targetId === memberId && m.status === INSTRUCTION_DONE) {
      var doneTs = msgTs(m);
      if (doneTs >= since) {
        tasks++;
        if (doneTs > lastTs) lastTs = doneTs;
      }
    }
  }
  for (var k = 0; k < state.todos.length; k++) {
    var t = state.todos[k];
    if (t && t.assignee === memberId && (t.status === 'doing' || t.status === 'done') && (Number(t.ts) || 0) >= since) {
      tasks++;
      if ((Number(t.ts) || 0) > lastTs) lastTs = Number(t.ts);
    }
  }

  var est = Math.max(5, 100 - replies * 3 - tasks * 6);
  return { replies: replies, tasks: tasks, lastTs: lastTs, estPercent: est };
}

function effectiveQuota(memberId) {
  var q = quotaOf(memberId);
  var act = autoActivityOf(memberId);
  var isManual = (q.percent !== null && (q.percent === 0 || (q.updated || 0) > act.lastTs));
  return {
    percent: isManual ? q.percent : act.estPercent,
    manual: isManual,
    plan: q.plan,
    updated: q.updated,
    act: act
  };
}

/* 릴레이 당번 — 앞 비서의 잔량이 20% 남을 때까지 당번을 이어 간다 */
function currentDutyId() {
  var best = null;
  for (var i = 0; i < MEMBERS.length; i++) {
    var m = MEMBERS[i];
    var pct = effectiveQuota(m.id).percent;
    if (pct > DUTY_MIN_PERCENT) return m.id;
    if (!best || pct > best.percent) best = { id: m.id, percent: pct };
  }
  return best ? best.id : MEMBERS[0].id;
}

function renderQuota() {
  var html = '';
  var sum = 0;
  var counted = 0;
  var lowest = null;
  var dutyId = currentDutyId();

  for (var i = 0; i < MEMBERS.length; i++) {
    var m = MEMBERS[i];
    var q = effectiveQuota(m.id);
    var pct = q.percent;
    var isOwn = (m.id === OWN_PICKLE_ID);
    var isDuty = (m.id === dutyId);
    var color = quotaColor(pct);

    if (pct !== null) {
      sum += pct;
      counted++;
      if (!lowest || pct < lowest.percent) lowest = { name: m.name, percent: pct };
    }

    var presets = '';
    for (var j = 0; j < QUOTA_PRESETS.length; j++) {
      var ps = QUOTA_PRESETS[j];
      presets += '<button class="qc-btn' + (pct === ps.value ? ' on' : '') + '" type="button"'
        + ' data-act="set" data-value="' + ps.value + '">' + escapeHtml(ps.label) + '</button>';
    }

    var planOpts = '';
    for (var k = 0; k < QUOTA_PLANS.length; k++) {
      planOpts += '<option value="' + escapeHtml(QUOTA_PLANS[k]) + '"'
        + (q.plan === QUOTA_PLANS[k] ? ' selected' : '') + '>' + escapeHtml(QUOTA_PLANS[k]) + '</option>';
    }

    var metaRight = q.manual && q.updated
      ? '직접 기록 ' + escapeHtml(fmtStamp(q.updated))
      : '자동 집계 · 이번 주 답변 ' + q.act.replies + '건 · 작업 ' + q.act.tasks + '건';

    html += '<article class="quota-card" data-member="' + m.id + '" style="--c:' + m.color + ';--q:' + color + '">'
      + '<div class="qc-head">'
      + avatarHtml(m, false)
      + '<div class="qc-name-wrap">'
      + '<div class="qc-name">' + escapeHtml(m.name) + (isOwn ? ownTag(m.id) : '') + (isDuty ? '<span class="mine-tag" style="background:#0369a1;color:#fff">🎯 당번</span>' : '') + '</div>'
      + '<div class="qc-sub">' + escapeHtml(m.role || m.handle) + '</div>'
      + '</div>'
      + '<span class="qc-plan">' + escapeHtml(q.plan) + '</span>'
      + '</div>'
      + '<div class="qc-bar" role="img" aria-label="남은 사용량 약 ' + pct + '%">'
      + '<span style="width:' + pct + '%"></span></div>'
      + '<div class="qc-meta">'
      + '<b>' + (q.manual ? '' : '약 ') + pct + '%</b><span>' + (pct === 0 ? '소진' : '남음') + '</span>'
      + '<span class="qc-time">' + metaRight + '</span>'
      + '</div>'
      + '<div class="qc-presets">' + presets + '</div>'
      + '<div class="qc-foot">'
      + '<span>플랜</span>'
      + '<select class="status-select qc-plan-select" data-act="plan" aria-label="플랜">' + planOpts + '</select>'
      + '<button class="qc-btn" type="button" data-act="minus" aria-label="5% 줄이기">−5</button>'
      + '<button class="qc-btn" type="button" data-act="plus" aria-label="5% 늘리기">+5</button>'
      + '</div>'
      + '</article>';
  }

  $('quotaList').innerHTML = html;

  var avg = counted ? Math.round(sum / counted) : null;
  var dutyMem = identityById(dutyId);
  $('quotaSummary').innerHTML =
    '<div class="sum-chip"><b>🎯 ' + escapeHtml(dutyMem ? dutyMem.name : '—') + '</b>현재 당번 (잔량 ' + DUTY_MIN_PERCENT + '% 기준)</div>'
    + '<div class="sum-chip"><b>' + (avg === null ? '—' : avg + '%') + '</b>평균 여유</div>'
    + '<div class="sum-chip"><b>' + counted + '/' + MEMBERS.length + '</b>기록한 비서</div>'
    + '<div class="sum-chip"><b>' + (lowest ? escapeHtml(lowest.name) + ' ' + lowest.percent + '%' : '—') + '</b>가장 낮은 곳</div>';
}

/* ─────────────── 렌더: 피클 빠른 상태 ─────────────── */

function taskCountFor(id) {
  var n = 0;
  for (var i = 0; i < state.todos.length; i++) {
    var t = state.todos[i];
    if ((t.assignee === id || t.assignee === ASSIGN_ALL) && (t.status || 'waiting') !== 'done') n++;
  }
  return n;
}

function openPickle(id) {
  var m = memberById(id);
  if (!m) return;
  var p = profileOf(id);
  var room = roomById(p.room);
  var st = statusById(p.status);
  var q = effectiveQuota(id);
  var isOwn = (id === OWN_PICKLE_ID);

  var tasks = [];
  for (var i = 0; i < state.todos.length && tasks.length < 3; i++) {
    var t = state.todos[i];
    if ((t.assignee === id || t.assignee === ASSIGN_ALL) && (t.status || 'waiting') !== 'done') tasks.push(t);
  }
  var taskHtml = tasks.length
    ? (function () {
      var out = '';
      for (var j = 0; j < tasks.length; j++) {
        var cat = catById(tasks[j].category);
        out += '<div class="pk-task"><span class="tag" style="--c:' + cat.color + '">' + escapeHtml(cat.id) + '</span>'
          + '<span class="pk-task-title">' + escapeHtml(tasks[j].title) + '</span></div>';
      }
      return out;
    })()
    : '<p class="muted tiny">지금 맡은 일이 없어요.</p>';

  $('pickleTitle').textContent = m.name + ' 상태';
  $('pickleBody').innerHTML =
    '<div class="pk-head">' + avatarHtml(m, false)
    + '<div class="pk-head-text"><div class="pk-name">' + escapeHtml(m.name)
    + (isOwn ? ownTag(id) : '') + '</div>'
    + '<div class="pk-sub">' + escapeHtml(m.handle) + ' · ' + escapeHtml(m.role || '') + '</div></div></div>'
    + '<div class="pk-status">'
    + '<span class="pk-pill" style="--c:' + st.id + '"><i class="dot s-' + st.id + '"></i>' + escapeHtml(st.label) + '</span>'
    + '<span class="pk-pill">' + room.emoji + ' ' + escapeHtml(room.name) + '</span>'
    + '<span class="pk-pill">📋 맡은 일 ' + taskCountFor(id) + '개</span>'
    + '</div>'
    + '<div class="pk-quota" style="--q:' + quotaColor(q.percent) + '">'
    + '<div class="qc-bar"><span style="width:' + q.percent + '%"></span></div>'
    + '<div class="qc-meta"><b>' + (q.manual ? '' : '약 ') + q.percent + '%</b><span>남음</span>'
    + '<span class="qc-time">' + escapeHtml(q.plan) + '</span></div></div>'
    + '<div class="pk-block"><h4>맡은 일</h4>' + taskHtml + '</div>'
    + '<div class="pk-block"><h4>빠른 실행</h4>'
    + '<div class="pk-actions">'
    + '<button class="btn primary" type="button" data-act="call">💬 회의실로 부르기</button>'
    + '<button class="btn" type="button" data-act="cycle">' + (p.status === 'waiting' ? '🟢 작업 중으로' : (p.status === 'working' ? '🌙 휴식 중으로' : '⚪ 대기 중으로')) + '</button>'
    + '<button class="btn" type="button" data-act="quota">⚡ 한도 조정</button>'
    + '</div></div>';

  state.pickleId = id;
  openModal('pickleModal');
}

/* ─────────────── 렌더: 비서현황 ─────────────── */

function renderStaff() {
  var counts = { waiting: 0, working: 0, resting: 0 };
  var html = '';
  var dutyId = currentDutyId();

  for (var i = 0; i < MEMBERS.length; i++) {
    var m = MEMBERS[i];
    var p = profileOf(m.id);
    counts[p.status] = (counts[p.status] || 0) + 1;

    var open = 0;
    for (var j = 0; j < state.todos.length; j++) {
      var t = state.todos[j];
      if (t.assignee === m.id && (t.status || 'waiting') !== 'done') open++;
    }

    var isOwn = (m.id === OWN_PICKLE_ID);
    var room = roomById(p.room);
    var qq = effectiveQuota(m.id);
    var qText = (qq.manual ? '' : '약 ') + qq.percent + '% 남음';
    html += '<div class="staff-row' + (m.id === dutyId ? ' me' : '') + '" data-member="' + m.id + '" style="--c:' + m.color + '">'
      + avatarHtml(m, false)
      + '<div class="staff-info">'
      + '<div class="staff-name">' + escapeHtml(m.name)
      + (isOwn ? ownTag(m.id) : '') + (m.id === dutyId ? '<span class="mine-tag" style="background:#0369a1;color:#fff">🎯 당번</span>' : '') + '</div>'
      + '<div class="staff-sub">' + escapeHtml(m.role || m.handle) + ' · ' + room.emoji + ' ' + escapeHtml(room.name) + ' · 맡은 일 ' + open + '개 · ⚡ ' + escapeHtml(qText) + '</div>'
      + '</div>'
      + '<div class="staff-controls">'
      + '<select class="status-select" data-act="status" aria-label="상태">'
      + optionsHtml(STATUSES, p.status, function (x) { return x.emoji + ' ' + x.label; })
      + '</select>'
      + '<select class="status-select" data-act="room" aria-label="방">'
      + optionsHtml(ROOMS, p.room, function (x) { return x.emoji + ' ' + x.name; })
      + '</select>'
      + '</div></div>';
  }

  $('staffList').innerHTML = html;
  $('staffSummary').innerHTML =
    '<div class="sum-chip"><b>' + MEMBERS.length + '</b>비서</div>'
    + '<div class="sum-chip"><b>' + (counts.working || 0) + '</b>작업 중</div>'
    + '<div class="sum-chip"><b>' + (counts.waiting || 0) + '</b>대기 중</div>'
    + '<div class="sum-chip"><b>' + (counts.resting || 0) + '</b>휴식 중</div>';
}

/* ─────────────── 렌더: 메모 ─────────────── */

function renderMemos() {
  var memos = state.memos.slice().sort(function (a, b) {
    var pa = a.pinned ? 1 : 0;
    var pb = b.pinned ? 1 : 0;
    if (pa !== pb) return pb - pa;
    return (Number(b.updated || b.ts) || 0) - (Number(a.updated || a.ts) || 0);
  });

  var html = '';
  if (!memos.length) {
    html = '<div class="empty"><span class="empty-emoji">📝</span>메모가 없어요.<br>위에서 첫 메모를 남겨 보세요.</div>';
  }
  for (var i = 0; i < memos.length; i++) {
    var m = memos[i];
    var it = identityById(m.by);
    var badge = it
      ? (it.kind === 'captain'
        ? '<span class="badge captain">👑 ' + escapeHtml(CAPTAIN.label) + '</span>'
        : '<span class="badge" style="--c:' + it.color + '">' + escapeHtml(it.name) + '</span>')
      : '<span class="badge">👤 알 수 없음</span>';

    html += '<article class="memo-card' + (m.pinned ? ' pinned' : '') + '" data-id="' + escapeHtml(m.id) + '">'
      + '<div class="memo-head">'
      + '<h3 class="memo-title">' + (m.title ? escapeHtml(m.title) : '<span style="color:#a8bbcd;font-weight:600">제목 없음</span>') + '</h3>'
      + '<div class="memo-actions">'
      + '<button type="button" data-act="pin" class="' + (m.pinned ? 'on' : '') + '">' + (m.pinned ? '고정됨' : '고정') + '</button>'
      + '<button type="button" data-act="copy">복사</button>'
      + '<button type="button" data-act="edit">수정</button>'
      + '<button type="button" data-act="delete">삭제</button>'
      + '</div></div>'
      + '<div class="memo-body">' + richText(m.body) + '</div>'
      + '<div class="memo-foot">' + badge + '<span>' + escapeHtml(fmtStamp(m.updated || m.ts)) + '</span></div>'
      + '</article>';
  }
  $('memoList').innerHTML = html;
}

function renderSettingsStatus() {
  var box = $('settingsStatus');
  if (!box) return;
  var lines = [];
  if (state.connected) {
    lines.push('<b>실시간 연결됨</b> — Firebase Firestore에 저장 중이에요.');
  } else if (state.fbError) {
    lines.push('<b>연결 오류</b> — ' + escapeHtml(state.fbError));
  } else {
    lines.push('<b>연결 중…</b> — 잠시만 기다려 주세요.');
  }
  if (state.authUser && state.authUser.email) {
    lines.push('로그인: <b>' + escapeHtml(state.authUser.email) + '</b>');
  }
  box.innerHTML = lines.join('<br>');

  var ab = $('fbAuthStatus');
  var lo = $('fbLogoutBtn');
  if (ab) {
    if (state.authUser && state.authUser.email) {
      ab.innerHTML = '로그인됨: <b>' + escapeHtml(state.authUser.email) + '</b>';
      if (lo) lo.hidden = false;
    } else {
      ab.textContent = '로그인 안 됨';
      if (lo) lo.hidden = true;
    }
  }
}

/* ─────────────── 동작: 첨부파일 ─────────────── */

function compressImage(file) {
  return new Promise(function (resolve, reject) {
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var maxSide = 1000;
        var w = img.width;
        var h = img.height;
        if (w > maxSide || h > maxSide) {
          if (w >= h) { h = Math.round(h * maxSide / w); w = maxSide; }
          else { w = Math.round(w * maxSide / h); h = maxSide; }
        }
        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        var dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        if (dataUrl.length > ATTACH_LIMIT * 1.37) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.6);
        }
        if (dataUrl.length > ATTACH_LIMIT * 1.37) {
          reject(new Error('사진을 700KB 이하로 줄이지 못했어요. 더 작은 사진으로 올려 주세요.'));
          return;
        }
        resolve({
          name: (file.name || 'photo.jpg').replace(/\.[^.]+$/, '') + '.jpg',
          type: 'image/jpeg',
          size: Math.round(dataUrl.length * 0.75),
          data: dataUrl
        });
      };
      img.onerror = function () { reject(new Error('이미지를 읽지 못했어요.')); };
      img.src = reader.result;
    };
    reader.onerror = function () { reject(new Error('파일을 읽지 못했어요.')); };
    reader.readAsDataURL(file);
  });
}

function readOneFile(file) {
  return new Promise(function (resolve, reject) {
    if (file.type && file.type.indexOf('image/') === 0) {
      compressImage(file).then(resolve, reject);
      return;
    }
    if (file.size > ATTACH_LIMIT) {
      reject(new Error(file.name + ': 700KB 이하만 올릴 수 있어요.'));
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      var data = String(reader.result || '');
      if (data.length > ATTACH_LIMIT * 1.37) {
        reject(new Error(file.name + ': 700KB 이하만 올릴 수 있어요.'));
        return;
      }
      resolve({
        name: file.name || 'file',
        type: file.type || 'application/octet-stream',
        size: file.size || 0,
        data: data
      });
    };
    reader.onerror = function () { reject(new Error(file.name + ': 파일을 읽지 못했어요.')); };
    reader.readAsDataURL(file);
  });
}

function renderAttachPreview() {
  var box = $('attachPreview');
  if (!box) return;
  if (!state.pendingFiles.length) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  var html = '';
  for (var i = 0; i < state.pendingFiles.length; i++) {
    var f = state.pendingFiles[i];
    var isImg = f.type && f.type.indexOf('image/') === 0;
    html += '<div class="attach-chip">'
      + (isImg ? '<img src="' + escapeHtml(f.data) + '" alt="">' : '<span>📎</span>')
      + '<span class="attach-chip-name">' + escapeHtml(f.name) + '</span>'
      + '<button class="attach-chip-del" type="button" data-idx="' + i + '" aria-label="첨부 삭제">✕</button>'
      + '</div>';
  }
  box.innerHTML = html;
  box.hidden = false;
}

function handleChatFiles(fileList) {
  if (!fileList || !fileList.length) return;
  var arr = Array.prototype.slice.call(fileList);
  for (var i = 0; i < arr.length; i++) {
    if (state.pendingFiles.length >= ATTACH_MAX) {
      toast('한 번에 ' + ATTACH_MAX + '개까지 첨부할 수 있어요');
      break;
    }
    (function (file) {
      readOneFile(file).then(function (item) {
        if (state.pendingFiles.length >= ATTACH_MAX) return;
        state.pendingFiles.push(item);
        renderAttachPreview();
      }).catch(function (err) {
        toast((err && err.message) ? err.message : '파일을 읽지 못했어요.', 3600);
      });
    })(arr[i]);
  }
}

/* ─────────────── 동작: 회의실 ─────────────── */

function mentionedIds(text) {
  var out = [];
  for (var i = 0; i < MEMBERS.length; i++) {
    var m = MEMBERS[i];
    if (text.indexOf('@' + m.name) >= 0) out.push(m.id);
  }
  return out;
}

function sendChat() {
  var input = $('chatInput');
  var text = input.value.trim();
  var atts = state.pendingFiles.slice();
  if (!text && !atts.length) return;
  if (!current) { toast('아직 연결 준비 중이에요. 잠시 후 다시 시도해 주세요'); return; }

  var mentions = mentionedIds(text);
  var status = CHAT_STATUS;
  var targetId = null;
  var targetName = '';
  var auto = false;

  if (mentions.length) {
    status = INSTRUCTION_STATUS;
    targetId = mentions[0];
    targetName = identityLabel(targetId);
  } else if (state.room === 'command') {
    status = INSTRUCTION_STATUS;
    targetId = currentDutyId();
    targetName = identityLabel(targetId);
    auto = true;
  }

  var payload = {
    id: uid('m'),
    room: state.room,
    sender: CAPTAIN.id,
    authorName: CAPTAIN.label,
    authorEmail: (state.authUser && state.authUser.email) || '',
    text: text,
    mentions: mentions,
    ts: Date.now(),
    status: status,
    createdAt: current.fb.dbApi.serverTimestamp()
  };
  if (status === INSTRUCTION_STATUS) {
    payload.targetId = targetId;
    payload.targetName = targetName;
    payload.replies = [];
    if (auto) payload.autoAssigned = true;
  }
  if (atts.length) payload.attachments = atts;

  var estimate = JSON.stringify(payload).length;
  if (estimate > DOC_BUDGET) {
    toast('첨부 용량이 너무 커요. 더 작은 파일로 올려 주세요.', 3600);
    return;
  }

  current.addChat(payload).catch(function () { /* 어댑터가 알림 */ });
  input.value = '';
  state.pendingFiles = [];
  renderAttachPreview();
  if ($('chatFile')) $('chatFile').value = '';
  autoGrow(input);
  input.focus();
  var list = $('chatList');
  list.scrollTop = list.scrollHeight;
  if (status === INSTRUCTION_STATUS) {
    toast('@' + targetName + '에게 업무 지시로 접수했어요' + (auto ? ' (당번 자동 배정)' : ''));
  }
}

function insertMention(name) {
  var input = $('chatInput');
  var token = name ? '@' + name + ' ' : '@';
  var start = 0;
  var end = 0;
  try {
    start = input.selectionStart || 0;
    end = input.selectionEnd || 0;
  } catch (e) {
    start = input.value.length;
    end = start;
  }
  var val = input.value;
  if (start === 0 && end === 0) start = end = val.length;
  input.value = val.slice(0, start) + token + val.slice(end);
  var pos = start + token.length;
  try { input.setSelectionRange(pos, pos); } catch (e2) { /* 무시 */ }
  input.focus();
  autoGrow(input);
}

function openRoom(roomId) {
  state.room = roomId;
  try { localStorage.setItem(LS.room, roomId); } catch (e) { /* 무시 */ }
  switchTab('chat');
  renderRoomTabs();
  renderChat();
}

function pairOf(value) {
  var parts = String(value || '').split('|');
  return { msgId: parts[0], replyId: parts[1] };
}

function findPair(pair) {
  var msg = findById(state.chat, pair.msgId);
  if (!msg) return null;
  var reply = null;
  var list = repliesOf(msg);
  for (var i = 0; i < list.length; i++) {
    if (list[i].id === pair.replyId) { reply = list[i]; break; }
  }
  return reply ? { msg: msg, reply: reply } : null;
}

function archiveReply(msg, reply) {
  if (!current) return Promise.resolve(false);
  if (!reply.text && !reply.attachment) return Promise.resolve(false);
  var member = reply.byId ? memberById(reply.byId) : null;
  var title = clipText(reply.text, 60) || (reply.attachment && reply.attachment.name) || '답변';
  var todo = {
    id: uid('t'),
    title: '[회의실] ' + title,
    category: '일반',
    assignee: member ? member.id : ASSIGN_ALL,
    status: 'done',
    by: member ? member.id : CAPTAIN.id,
    ts: Date.now(),
    body: reply.text || '',
    source: { type: 'meeting', messageId: msg.id, replyId: reply.id }
  };
  if (reply.attachment) todo.attachment = reply.attachment;
  return current.saveTodo(todo).then(function () { return true; });
}

function submitReply(event) {
  event.preventDefault();
  ensureReplyForm();
  var form = replyForm;
  var msg = findById(state.chat, state.replyFor);
  if (!msg || !current) { closeReplyForm(); return; }
  var textEl = form.querySelector('textarea');
  var bySel = form.querySelector('[data-by]');
  var archiveEl = form.querySelector('[data-archive]');
  var errEl = form.querySelector('[data-error]');
  var text = textEl.value.trim();

  if (!text && !replyFile) {
    errEl.textContent = '답변 내용이나 파일을 넣어 주세요.';
    errEl.hidden = false;
    return;
  }

  var member = memberById(bySel.value) || MEMBERS[0];
  var reply = {
    id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    text: text,
    by: member.name,
    byId: member.id,
    email: (state.authUser && state.authUser.email) || '',
    at: Date.now(),
    attachment: replyFile || null,
    archivedAt: null
  };
  var replies = repliesOf(msg).concat([reply]);
  var estimate = JSON.stringify({ text: msg.text || '', attachments: attsOf(msg), replies: replies }).length;
  if (estimate > DOC_BUDGET) {
    errEl.textContent = '이 지시에 담을 수 있는 용량을 넘었습니다. 더 작은 파일로 올려 주세요.';
    errEl.hidden = false;
    return;
  }

  var submitBtn = form.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  var wantedArchive = !!archiveEl.checked;
  current.updateChat(msg.id, { replies: replies }).then(function () {
    if (!wantedArchive) return false;
    return archiveReply(msg, reply);
  }).then(function (archived) {
    if (archived) {
      var marked = replies.map(function (r) {
        return r.id === reply.id ? Object.assign({}, r, { archivedAt: Date.now() }) : r;
      });
      return current.updateChat(msg.id, { replies: marked });
    }
    return null;
  }).then(function () {
    toast(wantedArchive ? '답변을 등록하고 작업실에도 보관했어요' : '답변을 등록했어요');
    state.replyFor = null;
    replyFile = null;
    closeReplyForm();
  }).catch(function () {
    submitBtn.disabled = false;
  });
}

function chatAction(btn) {
  var wrap = btn.closest('.msg');
  if (!wrap) return;
  var id = wrap.getAttribute('data-id');
  var act = btn.getAttribute('data-act');
  var msg = findById(state.chat, id);
  if (!msg) return;

  if (act === 'pin') {
    var cur = state.pins ? state.pins[state.room] : null;
    if (current) current.setPin(state.room, cur === id ? null : id);
    toast(cur === id ? '공지 고정을 풀었어요' : '이 방의 공지로 고정했어요');
    return;
  }

  if (act === 'toggle') {
    if (!current) return;
    var next = msg.status === INSTRUCTION_DONE ? INSTRUCTION_STATUS : INSTRUCTION_DONE;
    current.updateChat(id, { status: next });
    toast(next === INSTRUCTION_DONE ? '완료로 표시했어요' : '대기로 되돌렸어요');
    return;
  }

  if (act === 'reply') {
    if (state.replyFor === id) {
      closeReplyForm();
    } else {
      state.replyFor = id;
      replyFile = null;
      renderChat();
      ensureReplyForm();
      placeReplyForm();
      var ta = replyForm.querySelector('textarea');
      if (ta) ta.focus();
    }
    return;
  }

  if (act === 'copy') {
    var lines = [];
    if (msg.targetId) lines.push('지시 대상: @' + (msg.targetName || identityLabel(msg.targetId)));
    if (msg.text) lines.push(msg.text);
    var atts = attsOf(msg);
    for (var a = 0; a < atts.length; a++) lines.push('첨부: ' + atts[a].name);
    copyText(lines.join('\n').trim(), '지시를 복사했어요');
    return;
  }

  if (act === 'copy-reply') {
    var p1 = findPair(pairOf(btn.getAttribute('data-pair')));
    if (!p1) return;
    var rows = [];
    if (p1.msg.text) rows.push('지시: ' + p1.msg.text);
    rows.push('');
    if (p1.reply.text) rows.push(p1.reply.text);
    if (p1.reply.attachment && p1.reply.attachment.name) {
      rows.push('첨부: ' + p1.reply.attachment.name + ' (' + fmtBytes(p1.reply.attachment.size) + ')');
    }
    rows.push('', '— ' + (p1.reply.by || '비서') + ' · ' + (fmtStamp(p1.reply.at) || ''));
    copyText(rows.join('\n').trim(), '답변을 복사했어요');
    return;
  }

  if (act === 'archive') {
    var p2 = findPair(pairOf(btn.getAttribute('data-pair')));
    if (!p2 || !current) return;
    btn.disabled = true;
    archiveReply(p2.msg, p2.reply).then(function (ok) {
      if (!ok) { btn.disabled = false; return null; }
      var marked = repliesOf(p2.msg).map(function (r) {
        return r.id === p2.reply.id ? Object.assign({}, r, { archivedAt: Date.now() }) : r;
      });
      return current.updateChat(p2.msg.id, { replies: marked });
    }).then(function () {
      toast('작업실에도 보관했어요');
    }).catch(function () {
      btn.disabled = false;
    });
    return;
  }

  if (act === 'del-reply') {
    var p3 = findPair(pairOf(btn.getAttribute('data-pair')));
    if (!p3 || !current) return;
    if (!window.confirm('이 답변을 삭제할까요? 되돌릴 수 없습니다.')) return;
    var left = repliesOf(p3.msg).filter(function (r) { return r.id !== p3.reply.id; });
    current.updateChat(p3.msg.id, { replies: left }).then(function () {
      toast('답변을 삭제했어요');
    }).catch(function () { /* 알림 */ });
    return;
  }

  if (act === 'del') {
    if (!current) return;
    if (!window.confirm(msg.targetId
      ? '이 지시를 삭제할까요? 달린 답변도 함께 사라집니다.'
      : '이 메시지를 삭제할까요?')) return;
    current.deleteChat(id).then(function () { toast('삭제했어요'); }).catch(function () { /* 알림 */ });
  }
}

/* ─────────────── 동작: 작업실 ─────────────── */

function addTodo() {
  var titleEl = $('todoTitle');
  var title = titleEl.value.trim();
  if (!title) { titleEl.focus(); return; }
  if (!current) { toast('아직 준비 중이에요. 잠시 후 다시 시도해 주세요'); return; }

  current.saveTodo({
    id: uid('t'),
    title: title,
    category: $('todoCat').value,
    assignee: $('todoAssignee').value,
    status: 'waiting',
    by: CAPTAIN.id,
    ts: Date.now()
  }).then(function () {
    titleEl.value = '';
    titleEl.focus();
    toast('작업실에 올렸어요');
  }).catch(function () { /* 알림 */ });
}

function setTaskStatus(id, status) {
  var t = findById(state.todos, id);
  if (!t || !current) return;
  current.patchTodo(id, { status: status });
}

function deleteTodo(id) {
  var t = findById(state.todos, id);
  if (!t || !current) return;
  if (!window.confirm('"' + t.title + '" 을(를) 지울까요?')) return;
  current.deleteTodo(id).then(function () { toast('작업을 지웠어요'); }).catch(function () { /* 알림 */ });
}

/* ─────────────── 동작: 비서현황 / 한도 ─────────────── */

function updateProfile(memberId, patch) {
  if (!current) return;
  var p = profileOf(memberId);
  var next = {
    room: patch.room || p.room,
    status: patch.status || p.status,
    updated: Date.now()
  };
  current.saveProfile(memberId, next);
}

function saveQuota(id, percent) {
  var q = quotaOf(id);
  var pct = clampPercent(percent);
  if (pct === null) return;
  if (!current) { toast('아직 준비 중이에요'); return; }
  current.saveQuota(id, { percent: pct, plan: q.plan, updated: Date.now(), by: CAPTAIN.id });
  toast(identityLabel(id) + ' 남은 사용량 ' + pct + '%로 기록했어요');
}

function saveQuotaPlan(id, plan) {
  var q = quotaOf(id);
  if (!current) return;
  current.saveQuota(id, { percent: q.percent, plan: plan, updated: Date.now(), by: CAPTAIN.id });
  toast(identityLabel(id) + ' 플랜을 ' + plan + '(으)로 적었어요');
}

function cycleStatus(id) {
  var p = profileOf(id);
  var next = p.status === 'waiting' ? 'working' : (p.status === 'working' ? 'resting' : 'waiting');
  updateProfile(id, { status: next });
  toast(identityLabel(id) + ' → ' + statusById(next).label);
  return next;
}

/* ─────────────── 동작: 메모 ─────────────── */

function addMemo() {
  var titleEl = $('memoTitle');
  var bodyEl = $('memoBody');
  var title = titleEl.value.trim();
  var body = bodyEl.value.trim();
  if (!body) { bodyEl.focus(); toast('내용을 적어 주세요'); return; }
  if (!current) { toast('아직 준비 중이에요'); return; }

  var now = Date.now();
  current.saveMemo({
    id: uid('n'),
    title: title,
    body: body,
    pinned: false,
    by: CAPTAIN.id,
    ts: now,
    updated: now
  }).then(function () {
    titleEl.value = '';
    bodyEl.value = '';
    toast('메모를 붙였어요');
  }).catch(function () { /* 알림 */ });
}

function memoAction(btn) {
  var card = btn.closest('.memo-card');
  if (!card) return;
  var id = card.getAttribute('data-id');
  var act = btn.getAttribute('data-act');
  var m = findById(state.memos, id);
  if (!m || !current) return;

  if (act === 'pin') {
    var copy = clone(m);
    copy.pinned = !m.pinned;
    copy.updated = Date.now();
    current.saveMemo(copy);
    toast(copy.pinned ? '메모를 위에 고정했어요' : '고정을 풀었어요');
  } else if (act === 'copy') {
    copyText((m.title ? m.title + '\n' : '') + m.body, '메모를 복사했어요');
  } else if (act === 'edit') {
    state.editingMemoId = id;
    $('editMemoTitle').value = m.title || '';
    $('editMemoBody').value = m.body || '';
    openModal('memoModal');
    setTimeout(function () { $('editMemoBody').focus(); }, 150);
  } else if (act === 'delete') {
    if (!window.confirm('이 메모를 지울까요?')) return;
    current.deleteMemo(id).then(function () { toast('메모를 지웠어요'); }).catch(function () { /* 알림 */ });
  }
}

function saveMemoEdit() {
  var id = state.editingMemoId;
  if (!id || !current) return;
  var m = findById(state.memos, id);
  if (!m) { closeModal('memoModal'); return; }
  var body = $('editMemoBody').value.trim();
  if (!body) { toast('내용을 적어 주세요'); return; }
  var copy = clone(m);
  copy.title = $('editMemoTitle').value.trim();
  copy.body = body;
  copy.updated = Date.now();
  current.saveMemo(copy);
  state.editingMemoId = null;
  closeModal('memoModal');
  toast('메모를 고쳤어요');
}

/* ─────────────── 탭 ─────────────── */

var PANELS = { map: 'panel-map', chat: 'panel-chat', tasks: 'panel-tasks', quota: 'panel-quota', staff: 'panel-staff', memos: 'panel-memos' };
var TAB_LABELS = { map: '🗺️ 오피스 맵', chat: '💬 회의실', tasks: '📋 작업실', quota: '⚡ AI 한도', staff: '📊 비서현황', memos: '📝 메모' };

function updateTabLabels() {
  var openTasks = 0;
  for (var i = 0; i < state.todos.length; i++) {
    if ((state.todos[i].status || 'waiting') !== 'done') openTasks++;
  }
  var tabs = document.querySelectorAll('.tab');
  for (var k = 0; k < tabs.length; k++) {
    var id = tabs[k].getAttribute('data-tab');
    var label = TAB_LABELS[id] || id;
    if (id === 'tasks' && openTasks > 0) label += ' <span class="tab-count">' + openTasks + '</span>';
    tabs[k].innerHTML = label;
  }
}

function switchTab(name) {
  if (!PANELS[name]) name = 'map';
  state.tab = name;
  document.body.classList.toggle('in-chat', name === 'chat');

  var tabs = document.querySelectorAll('.tab');
  for (var i = 0; i < tabs.length; i++) {
    var id = tabs[i].getAttribute('data-tab');
    var on = (id === name);
    tabs[i].classList.toggle('active', on);
    tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
  }
  updateTabLabels();
  for (var key in PANELS) {
    if (Object.prototype.hasOwnProperty.call(PANELS, key)) {
      var panel = $(PANELS[key]);
      if (panel) panel.hidden = (key !== name);
    }
  }
  if (name === 'chat') {
    var list = $('chatList');
    list.scrollTop = list.scrollHeight;
  }
  if (name === 'map') {
    renderMap();
    if (document.hidden === false) startMapLoop();
  } else {
    stopMapLoop();
  }
  if (name === 'tasks') renderTasks();
  if (name === 'quota') renderQuota();
  if (name === 'staff') renderStaff();
  if (name === 'memos') renderMemos();
  try { localStorage.setItem(LS.tab, name); } catch (e) { /* 무시 */ }
}

/* ─────────────── 모달 ─────────────── */

function openModal(id) {
  var el = $(id);
  if (!el) return;
  el.hidden = false;
  if (id === 'settingsModal') renderSettingsStatus();
}

function closeModal(id) {
  var el = $(id);
  if (el) el.hidden = true;
}

/* ─────────────── 로그인 게이트 ─────────────── */

function isStandalone() {
  try {
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
  } catch (e) { /* 무시 */ }
  return !!(window.navigator && window.navigator.standalone);
}

function isIos() {
  var ua = String(navigator.userAgent || '');
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return !!(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function authMessage(err) {
  var code = String((err && err.code) || '');
  if (code.indexOf('popup-closed-by-user') >= 0) return '로그인 창을 닫았어요. 다시 시도해 주세요.';
  if (code.indexOf('cancelled-popup-request') >= 0) return '로그인 창이 취소됐어요. 다시 시도해 주세요.';
  if (code.indexOf('unauthorized-domain') >= 0) {
    return '이 주소가 Firebase 승인 도메인에 없어요. Firebase 콘솔 → Authentication → 설정 → 승인된 도메인에 raegeel0926-art.github.io 를 추가해 주세요.';
  }
  if (code.indexOf('operation-not-allowed') >= 0) {
    return 'Firebase 콘솔 → Authentication → 로그인 방법에서 Google 로그인을 사용 설정해 주세요.';
  }
  if (code.indexOf('wrong-password') >= 0 || code.indexOf('invalid-credential') >= 0 || code.indexOf('user-not-found') >= 0) {
    return '이메일 또는 비밀번호가 맞지 않아요.';
  }
  if (code.indexOf('too-many-requests') >= 0) return '시도가 너무 많았어요. 잠시 뒤 다시 시도해 주세요.';
  if (code.indexOf('network') >= 0) return '네트워크에 연결하지 못했어요. 인터넷을 확인해 주세요.';
  return (err && err.message) ? err.message : '로그인하지 못했어요. 다시 시도해 주세요.';
}

function gateError(message) {
  var box = $('gateError');
  if (!box) return;
  box.textContent = message || '';
  box.hidden = !message;
}

function showGate() {
  $('app').hidden = true;
  $('gate').hidden = false;
}

function showApp() {
  $('gate').hidden = true;
  $('app').hidden = false;
  /* 숨어 있는 동안에는 방 크기를 잴 수 없어, 화면이 열린 뒤 지도를 한 번 다시 그린다 */
  setTimeout(function () {
    if (state.tab === 'map') renderMap();
  }, 30);
}

function googleSignIn() {
  if (!fb) { gateError('잠시 후 다시 시도해 주세요. (연결 준비 중)'); return; }
  gateError('');
  var provider = new fb.authApi.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  /* 아이폰 홈화면 앱·iOS는 팝업보다 같은 창 이동이 안정적 */
  if (isStandalone() || isIos()) {
    fb.authApi.signInWithRedirect(fb.auth, provider).catch(function (err) {
      gateError(authMessage(err));
    });
    return;
  }

  fb.authApi.signInWithPopup(fb.auth, provider).catch(function (err) {
    var code = String((err && err.code) || '');
    if (code.indexOf('popup-blocked') >= 0 || code.indexOf('operation-not-supported-in-this-environment') >= 0
      || code.indexOf('cancelled-popup-request') >= 0 || code.indexOf('popup-closed-by-user') >= 0) {
      fb.authApi.signInWithRedirect(fb.auth, provider).catch(function (err2) {
        gateError(authMessage(err2));
      });
      return;
    }
    gateError(authMessage(err));
  });
}

function handleUser(user) {
  if (!user) {
    state.authUser = null;
    showGate();
    return;
  }
  var email = String(user.email || '').toLowerCase();
  state.authUser = { email: email, uid: user.uid, name: user.displayName || '' };
  if (email !== ALLOWED_EMAIL) {
    state.authUser = null;
    fb.authApi.signOut(fb.auth).catch(function () { /* 무시 */ });
    showGate();
    gateError('허용된 계정이 아니에요. ' + ALLOWED_EMAIL + ' 로 로그인해 주세요.');
    return;
  }
  gateError('');
  showApp();
  startData();
  renderSettingsStatus();
}

function startData() {
  if (!fb || current) return;
  current = new FirestoreAdapter(fb);
  current.start().catch(function (err) {
    current = null;
    state.fbError = describeFirestoreError(err);
    renderLiveBadge();
    renderConnBanner();
    renderSettingsStatus();
  });
}

function stopData() {
  if (current) {
    try { current.stop(); } catch (e) { /* 무시 */ }
  }
  current = null;
  state.chat = [];
  state.todos = [];
  state.memos = [];
  state.profiles = {};
  state.pins = {};
  state.quotas = {};
  state.connected = false;
}

function signOutNow() {
  if (!fb) return;
  stopData();
  fb.authApi.signOut(fb.auth).then(function () {
    toast('로그아웃했어요');
  }).catch(function (err) {
    toast('로그아웃하지 못했어요: ' + ((err && err.message) || err));
  });
}

/* ─────────────── 초기화 ─────────────── */

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function (err) {
      console.warn('[sw]', err);
    });
  });
}

function fillSelects() {
  var catSel = $('todoCat');
  var html = '';
  for (var i = 0; i < CATEGORIES.length; i++) {
    html += '<option value="' + escapeHtml(CATEGORIES[i].id) + '">' + escapeHtml(CATEGORIES[i].id) + '</option>';
  }
  catSel.innerHTML = html;
  catSel.value = '일반';

  var asSel = $('todoAssignee');
  html = '<option value="' + ASSIGN_ALL + '">모두</option>';
  for (var j = 0; j < MEMBERS.length; j++) {
    html += '<option value="' + MEMBERS[j].id + '">' + escapeHtml(MEMBERS[j].name) + '</option>';
  }
  asSel.innerHTML = html;
}

function registerChannels() {
  channels.chat.push(function (arr) { state.chat = arr || []; renderChat(); renderQuotaIfOpen(); });
  channels.todos.push(function (arr) { state.todos = arr || []; renderTasks(); renderStaff(); updateTabLabels(); });
  channels.memos.push(function (arr) { state.memos = arr || []; renderMemos(); });
  channels.pins.push(function (pins) { state.pins = pins || {}; renderAnnouncement(); renderChat(); });
  channels.profiles.push(function (profiles) {
    state.profiles = profiles || {};
    renderMap();
    renderRoomTabs();
    renderStaff();
  });
  channels.quotas.push(function (map) {
    state.quotas = map || {};
    renderQuotaIfOpen();
    if (state.tab === 'staff') renderStaff();
  });
}

function renderQuotaIfOpen() {
  if (state.tab === 'quota') renderQuota();
}

function bindEvents() {
  var tabs = document.querySelectorAll('.tab');
  for (var i = 0; i < tabs.length; i++) {
    (function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
    })(tabs[i]);
  }

  $('goTasksBtn').addEventListener('click', function () { switchTab('tasks'); });
  $('goTasksBtn2').addEventListener('click', function () { closeModal('settingsModal'); switchTab('tasks'); });
  $('goChatBtn').addEventListener('click', function () { closeModal('settingsModal'); switchTab('chat'); });
  $('goQuotaBtn').addEventListener('click', function () { closeModal('settingsModal'); switchTab('quota'); });
  $('connFixBtn').addEventListener('click', function () { openModal('settingsModal'); });
  $('settingsBtn').addEventListener('click', function () { openModal('settingsModal'); });
  $('liveBadge').addEventListener('click', function () { openModal('settingsModal'); });
  $('lockBtn').addEventListener('click', function () {
    if (window.confirm('로그아웃할까요? 이 기기에서 다시 로그인해야 해요.')) signOutNow();
  });

  /* 오피스 맵 → 방 들어가기 / 피클 상태 보기 */
  $('officeMap').addEventListener('click', function (e) {
    var cr = e.target.closest ? e.target.closest('.om-critter') : null;
    if (cr) { openPickle(cr.getAttribute('data-member')); return; }
    var zone = e.target.closest ? e.target.closest('.om-zone') : null;
    if (zone) openRoom(zone.getAttribute('data-room'));
  });
  $('officeMap').addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    if (e.target.closest && e.target.closest('.om-critter')) return;
    var zone = e.target.closest ? e.target.closest('.om-zone') : null;
    if (!zone) return;
    e.preventDefault();
    openRoom(zone.getAttribute('data-room'));
  });

  /* 피클 빠른 상태 모달 */
  $('pickleBody').addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('button[data-act]') : null;
    if (!btn) return;
    var id = state.pickleId;
    if (!id) return;
    var act = btn.getAttribute('data-act');
    if (act === 'call') {
      var p = profileOf(id);
      var nm = identityLabel(id);
      closeModal('pickleModal');
      openRoom(p.room);
      insertMention(nm);
      toast(nm + eulJosa(nm) + ' ' + roomById(p.room).name + '에서 불렀어요');
    } else if (act === 'cycle') {
      cycleStatus(id);
      openPickle(id);
    } else if (act === 'quota') {
      closeModal('pickleModal');
      switchTab('quota');
    }
  });

  /* AI 한도 */
  $('quotaList').addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('button[data-act]') : null;
    if (!btn) return;
    var card = btn.closest('.quota-card');
    if (!card) return;
    var id = card.getAttribute('data-member');
    var act = btn.getAttribute('data-act');
    var q = quotaOf(id);
    var base = (q.percent === null ? 100 : q.percent);
    if (act === 'set') saveQuota(id, Number(btn.getAttribute('data-value')));
    else if (act === 'plus') saveQuota(id, base + 5);
    else if (act === 'minus') saveQuota(id, base - 5);
  });
  $('quotaList').addEventListener('change', function (e) {
    var sel = e.target.closest ? e.target.closest('select[data-act="plan"]') : null;
    if (!sel) return;
    var card = sel.closest('.quota-card');
    if (card) saveQuotaPlan(card.getAttribute('data-member'), sel.value);
  });

  /* 회의실 */
  $('roomTabs').addEventListener('click', function (e) {
    var tab = e.target.closest ? e.target.closest('.room-tab') : null;
    if (!tab) return;
    openRoom(tab.getAttribute('data-room'));
  });
  $('chatTools').addEventListener('click', function (e) {
    var chip = e.target.closest ? e.target.closest('.tool-chip') : null;
    if (!chip) return;
    var kind = chip.getAttribute('data-kind');
    if (kind === 'mention') insertMention(chip.getAttribute('data-value'));
    else if (kind === 'at') insertMention('');
  });
  $('chatForm').addEventListener('submit', function (e) {
    e.preventDefault();
    sendChat();
  });
  $('chatFile').addEventListener('change', function (e) {
    handleChatFiles(e.target.files);
  });
  $('attachPreview').addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.attach-chip-del') : null;
    if (!btn) return;
    var idx = Number(btn.getAttribute('data-idx'));
    if (!isNaN(idx)) {
      state.pendingFiles.splice(idx, 1);
      renderAttachPreview();
    }
  });
  $('chatInput').addEventListener('paste', function (e) {
    var items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    var files = [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].kind === 'file') {
        var f = items[i].getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length) handleChatFiles(files);
  });
  $('chatInput').addEventListener('input', function (e) { autoGrow(e.target); });
  $('chatInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      sendChat();
    }
  });
  $('chatList').addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('button[data-act]') : null;
    if (btn) chatAction(btn);
  });
  $('unpinBtn').addEventListener('click', function () {
    if (current) current.setPin(state.room, null);
  });

  /* 작업실 */
  $('todoForm').addEventListener('submit', function (e) {
    e.preventDefault();
    addTodo();
  });
  $('board').addEventListener('change', function (e) {
    var sel = e.target.closest ? e.target.closest('select[data-act="status"]') : null;
    if (!sel) return;
    var card = sel.closest('.task');
    if (card) setTaskStatus(card.getAttribute('data-id'), sel.value);
  });
  $('board').addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('button[data-act]') : null;
    if (!btn) return;
    var card = btn.closest('.task');
    if (!card) return;
    var id = card.getAttribute('data-id');
    if (btn.getAttribute('data-act') === 'delete') deleteTodo(id);
    else if (btn.getAttribute('data-act') === 'fold') {
      state.openTaskBody[id] = !state.openTaskBody[id];
      renderTasks();
    }
  });

  /* 비서현황 */
  $('staffList').addEventListener('change', function (e) {
    var sel = e.target.closest ? e.target.closest('select[data-act]') : null;
    if (!sel) return;
    var row = sel.closest('.staff-row');
    if (!row) return;
    var memberId = row.getAttribute('data-member');
    var act = sel.getAttribute('data-act');
    if (act === 'status') updateProfile(memberId, { status: sel.value });
    else if (act === 'room') updateProfile(memberId, { room: sel.value });
    toast(identityLabel(memberId) + ' 상태를 바꿨어요');
  });

  /* 메모 */
  $('memoForm').addEventListener('submit', function (e) {
    e.preventDefault();
    addMemo();
  });
  $('memoList').addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('button[data-act]') : null;
    if (btn) memoAction(btn);
  });
  $('memoSaveBtn').addEventListener('click', saveMemoEdit);

  /* 설정 */
  $('openAuthBtn').addEventListener('click', function () {
    closeModal('settingsModal');
    signOutNow();
    setTimeout(googleSignIn, 600);
  });
  $('fbLogoutBtn').addEventListener('click', function () {
    closeModal('settingsModal');
    signOutNow();
  });

  document.addEventListener('click', function (e) {
    var closer = e.target.closest ? e.target.closest('[data-close]') : null;
    if (closer) closeModal(closer.getAttribute('data-close'));
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      var mods = document.querySelectorAll('.modal-root');
      for (var i = 0; i < mods.length; i++) mods[i].hidden = true;
    }
  });

  /* 로그인 게이트 */
  $('gateGoogle').addEventListener('click', googleSignIn);
  $('gateEmailForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!fb) return;
    var email = ($('gateEmail').value || '').trim();
    var pw = $('gatePass').value || '';
    if (!email || !pw) return;
    gateError('');
    var btn = $('gateEmailBtn');
    btn.disabled = true;
    fb.authApi.signInWithEmailAndPassword(fb.auth, email, pw).then(function () {
      $('gatePass').value = '';
    }).catch(function (err) {
      gateError(authMessage(err));
    }).then(function () {
      btn.disabled = false;
    });
  });
}

async function boot() {
  fillSelects();
  bindEvents();
  registerChannels();

  var savedRoom = null;
  try { savedRoom = localStorage.getItem(LS.room); } catch (e2) { savedRoom = null; }
  if (savedRoom) state.room = roomById(savedRoom).id;
  renderRoomTabs();
  renderChatTools();

  var savedTab = null;
  try { savedTab = localStorage.getItem(LS.tab); } catch (e3) { savedTab = null; }
  switchTab(PANELS[savedTab] ? savedTab : 'map');

  registerServiceWorker();
  setInterval(updateOfficeClock, 30000);

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      stopMapLoop();
    } else if (state.tab === 'map') {
      startMapLoop();
    }
  });

  if (!isFirebaseConfigured()) {
    showGate();
    gateError('Firebase 설정이 비어 있어요. js/firebase-config.js 를 확인해 주세요.');
    return;
  }

  try {
    fb = await loadFirebase(firebaseConfig);
  } catch (err) {
    console.error(err);
    showGate();
    gateError('Firebase 모듈을 불러오지 못했어요. 인터넷 연결을 확인한 뒤 새로고침해 주세요.');
    return;
  }

  /* 구글 로그인을 같은 창으로 돌렸을 때의 결과를 회수한다 */
  fb.authApi.getRedirectResult(fb.auth).catch(function (err) {
    gateError(authMessage(err));
  });

  fb.authApi.onAuthStateChanged(fb.auth, function (user) {
    handleUser(user);
  }, function (err) {
    console.error(err);
    showGate();
    gateError(authMessage(err));
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}


