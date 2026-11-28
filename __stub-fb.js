/* 임시 UI 검증용 스텁 — Firebase 대신 메모리 저장소를 씁니다.
 * 실제 배포에는 포함되지 않습니다. (검증 후 삭제)
 */
const store = { meetingMessages: {}, officeState: {}, workshopItems: {}, officeNotes: {} };
const listeners = [];
window.__stubStore = store;

function clone(x) {
  if (x === null || typeof x !== 'object') return x;
  return typeof structuredClone === 'function' ? structuredClone(x) : JSON.parse(JSON.stringify(x));
}
function isStamp(v) { return v && typeof v === 'object' && v.__stamp === true; }
function resolveStamps(data) {
  const out = clone(data);
  (function walk(o) {
    if (!o || typeof o !== 'object') return;
    for (const k of Object.keys(o)) {
      if (isStamp(o[k])) o[k] = new Date();
      else walk(o[k]);
    }
  })(out);
  return out;
}
function deepMerge(base, patch) {
  const out = base && typeof base === 'object' ? clone(base) : {};
  for (const k of Object.keys(patch || {})) {
    const v = patch[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && !isStamp(v)) {
      out[k] = deepMerge(out[k], v);
    } else {
      out[k] = isStamp(v) ? new Date() : clone(v);
    }
  }
  return out;
}
function notify(coll) {
  for (const l of listeners.slice()) {
    if (l.coll === coll) setTimeout(l.fire, 0);
  }
}
function docSnap(coll, id) {
  const data = store[coll] && store[coll][id];
  return { exists: () => !!data, id, data: () => clone(data) };
}
function colSnap(coll) {
  const all = store[coll] || {};
  const docs = Object.keys(all).map((id) => ({ id, data: () => clone(all[id]) }));
  return { docs, size: docs.length, empty: docs.length === 0 };
}

const dbApi = {
  doc: (db, coll, id) => ({ kind: 'doc', coll, id }),
  collection: (db, coll) => ({ kind: 'col', coll }),
  query: (ref) => ref,
  limit: () => ({}),
  orderBy: () => ({}),
  where: () => ({}),
  getDoc: async (ref) => docSnap(ref.coll, ref.id),
  onSnapshot: (ref, cb, errCb) => {
    const entry = {
      coll: ref.coll,
      fire: () => {
        try { cb(ref.kind === 'doc' ? docSnap(ref.coll, ref.id) : colSnap(ref.coll)); }
        catch (e) { console.error('[stub snapshot]', e); if (errCb) errCb(e); }
      }
    };
    listeners.push(entry);
    setTimeout(entry.fire, 0);
    return () => {
      const i = listeners.indexOf(entry);
      if (i >= 0) listeners.splice(i, 1);
    };
  },
  setDoc: async (ref, data, opts) => {
    store[ref.coll] = store[ref.coll] || {};
    const prev = store[ref.coll][ref.id];
    store[ref.coll][ref.id] = (opts && opts.merge) ? deepMerge(prev, data) : resolveStamps(data);
    notify(ref.coll);
  },
  updateDoc: async (ref, patch) => {
    store[ref.coll] = store[ref.coll] || {};
    store[ref.coll][ref.id] = deepMerge(store[ref.coll][ref.id] || {}, patch);
    notify(ref.coll);
  },
  deleteDoc: async (ref) => {
    if (store[ref.coll]) delete store[ref.coll][ref.id];
    notify(ref.coll);
  },
  serverTimestamp: () => ({ __stamp: true })
};

class GoogleAuthProvider { setCustomParameters() { return this; } }

const fakeUser = { email: 'raegeel0926@gmail.com', uid: 'stub-user', displayName: '이래희' };
const authApi = {
  GoogleAuthProvider,
  getRedirectResult: async () => null,
  onAuthStateChanged: (auth, cb) => {
    setTimeout(() => cb(fakeUser), 60);
    return () => {};
  },
  signInWithEmailAndPassword: async () => ({ user: fakeUser }),
  signInWithPopup: async () => ({ user: fakeUser }),
  signInWithRedirect: async () => null,
  signOut: async () => null
};

export async function loadFirebase() {
  return { app: {}, auth: {}, db: {}, authApi, dbApi };
}
