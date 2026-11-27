// ─────────────────────────────────────────────────────────────
//  Firebase 연결 설정
//  Firebase 콘솔 → 프로젝트 설정(⚙) → 내 앱 → 웹 앱 → SDK 설정 및 구성
//  에서 복사한 값을 아래 빈 문자열에 그대로 붙여넣으세요.
//
//  ⚠ 이 파일에는 Firebase "설정값"만 넣습니다.
//    회사 실제 데이터, 업무 내용, 명단, 문서는 절대 넣지 마세요.
//    이 저장소는 공개(public) 상태입니다.
// ─────────────────────────────────────────────────────────────

export const firebaseConfig = {
  apiKey: "AIzaSyDdz1tv81HxcER-Zdjv8mmOcFpayLnC3JE",
  authDomain: "pickle-office-91ed3.firebaseapp.com",
  projectId: "pickle-office-91ed3",
  storageBucket: "pickle-office-91ed3.firebasestorage.app",
  messagingSenderId: "29660491852",
  appId: "1:29660491852:web:227f0b8129af148b5704e9"
};

// 필수 값이 채워졌는지 확인합니다. 비어 있으면 로그인 화면 대신
// "Firebase 설정 연결 대기 중" 안내만 표시됩니다.
export function isFirebaseConfigured() {
  const required = ["apiKey", "authDomain", "projectId", "appId"];
  return required.every((key) => {
    const value = firebaseConfig[key];
    return typeof value === "string" && value.trim() !== "" && !value.includes("YOUR_");
  });
}
