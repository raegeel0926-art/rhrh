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

  // 모바일 Safari/PWA에서도 새로고침 후 로그인이 유지되도록
  // 로그인 세션을 브라우저 로컬 저장소에 보관합니다. (로그인 시도 전에 설정해야 합니다)
  try {
    await authApi.setPersistence(auth, authApi.browserLocalPersistence);
  } catch (error) {
    console.warn("로그인 유지 설정을 적용하지 못했습니다. 기본값으로 진행합니다.", error);
  }

  cached = { app, auth, db, authApi, dbApi };
  return cached;
}
