// Firebase v10 모듈러 SDK 로더 (CDN)
// 설정이 채워진 뒤에만 동적으로 불러오므로, 설정 전에는 아무 것도 초기화하지 않습니다.

const VERSION = "10.12.2";
const BASE = `https://www.gstatic.com/firebasejs/${VERSION}`;

let cached = null;

export async function loadFirebase(config) {
  if (cached) return cached;

  const [appApi, authApi, dbApi] = await Promise.all([
    import(`${BASE}/firebase-app.js`),
    import(`${BASE}/firebase-auth.js`),
    import(`${BASE}/firebase-firestore.js`)
  ]);

  const app = appApi.initializeApp(config);
  const auth = authApi.getAuth(app);
  const db = dbApi.getFirestore(app);

  cached = { app, auth, db, authApi, dbApi };
  return cached;
}
