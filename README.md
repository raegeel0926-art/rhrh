# Pickle Office — 합동 비서실

회사 업무용 합동 비서실 웹페이지입니다. 정적 HTML/CSS/JS + **Firebase v10 (modular CDN)** 으로 동작하며,
모든 데이터는 Firebase Authentication 통과 후 Firestore에서만 읽고 씁니다.

> ⚠ **이 저장소는 공개(public)입니다.** 회사 실제 데이터, 문서 내용, 명단, 거래처 정보는
> 코드나 설정 파일에 절대 넣지 마세요. 저장소에는 "빈 틀 + 로그인 화면"만 있어야 합니다.

- 배포 주소: `https://raegeel0926-art.github.io/rhrh/`
  (저장소 이름을 `pickle-office`로 바꾸면 `https://raegeel0926-art.github.io/pickle-office/` 로 바뀌고, 옛 주소는 리다이렉트됩니다)
- 로그인 없이는 어떤 업무 데이터도 화면에 나타나지 않습니다.

---

## 1. 구성

```
index.html            화면 틀 (설정 대기 / 로그인 / 대시보드)
css/style.css         스타일
js/firebase-config.js Firebase 설정값 (여기에만 설정을 넣습니다)
js/fb.js              Firebase 모듈 로더 (설정이 있을 때만 초기화)
js/main.js            로그인 게이트 · 화면 라우팅
js/office.js          오피스 맵 · 멤버 역할 · 릴레이 당번
js/meeting.js         회의실 (@지목 업무 지시)
js/workshop.js        작업실 (문서 · 자료함)
js/calendar.js        캘린더 (마감 · 회의 일정)
firestore.rules       보안 규칙 (이메일 화이트리스트)
```

## 2. Firebase 연결 순서

### ① Firebase 프로젝트 만들기
1. <https://console.firebase.google.com> → **프로젝트 추가**
2. 프로젝트 이름은 자유 (예: `pickle-office`)

### ② 웹 앱 등록 → 설정값 복사
1. 프로젝트 개요 → **앱 추가(</> 웹)**
2. 앱 닉네임 입력 → 등록
3. 표시되는 `firebaseConfig` 값을 복사

### ③ `js/firebase-config.js`에 붙여넣기
```js
export const firebaseConfig = {
  apiKey: "AIza...",
  authDomain: "pickle-office-xxxx.firebaseapp.com",
  projectId: "pickle-office-xxxx",
  storageBucket: "pickle-office-xxxx.appspot.com",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:xxxxxxxx"
};
```
> `apiKey`는 공개되어도 되는 식별자입니다. 실제 보호는 ④의 보안 규칙과 ⑤의 로그인 설정이 담당합니다.
> 설정을 넣기 전에는 사이트에 "Firebase 설정 연결 대기 중" 안내만 표시됩니다.

### ④ Authentication 켜기
1. **Authentication → 시작하기**
2. **Sign-in method**에서 아래 두 가지 사용 설정
   - **이메일/비밀번호**
   - **Google**
3. **Users → 사용자 추가**로 접근할 계정을 직접 만듭니다. (웹 화면에는 회원가입 기능이 없습니다)
4. **Authentication → Settings → 승인된 도메인**에 `raegeel0926-art.github.io` 추가
   (없으면 Google 로그인이 `auth/unauthorized-domain`으로 실패합니다)

### ⑤ Firestore 만들기
1. **Firestore Database → 데이터베이스 만들기**
2. 위치 선택 후 **프로덕션 모드**로 시작 (규칙은 아래에서 직접 넣습니다)

### ⑥ 보안 규칙 게시
`firestore.rules`의 화이트리스트를 **실제 사용할 이메일(소문자)** 로 바꾼 뒤 게시합니다.

```javascript
function allowedEmails() {
  return [
    'leelaehui@example.com',   // ← 실제 이메일로 교체
    'second@example.com'
  ];
}
```

게시 방법 중 하나:
- **콘솔에서**: Firestore → 규칙 탭 → `firestore.rules` 내용 전체 붙여넣기 → **게시**
- **CLI에서**:
  ```bash
  npm i -g firebase-tools
  firebase login
  firebase init firestore      # 기존 프로젝트 선택, rules 파일은 firestore.rules
  firebase deploy --only firestore:rules
  ```

> 화이트리스트에 없는 계정은 로그인에 성공해도 데이터가 보이지 않고,
> 화면 상단에 "데이터 접근이 거부되었습니다" 안내가 뜹니다. 그때는 규칙의 이메일 목록을 확인하세요.

### ⑦ GitHub Pages
`main` 브랜치 루트를 그대로 배포합니다. (빌드 과정 없음)

- 저장소 → **Settings → Pages → Source: Deploy from a branch → `main` / `/ (root)` → Save**
- 또는 CLI:
  ```bash
  gh api -X POST repos/raegeel0926-art/rhrh/pages \
    -f "source[branch]=main" -f "source[path]=/"
  ```
- 1~2분 뒤 <https://raegeel0926-art.github.io/rhrh/> 접속
- 이후 `main`에 push할 때마다 자동으로 다시 배포됩니다.

## 3. 사용 흐름

| 화면 | 기능 |
| --- | --- |
| **오피스 맵** | 멤버 카드(이래희·햄꼬봉·래희2·래희3)와 역할(미정/자료조사/수치분석/문서작성/검수) 수정, 멤버 추가·삭제, 현재 당번 표시, **다음 당번으로 교대**, 교대 기록 |
| **회의실** | `@햄꼬봉` 처럼 비서를 지목해 업무 지시 입력, 실시간 대화 목록, 대기/완료 상태 전환 |
| **작업실** | 제목·담당자·상태(요청/작성중/검수완료)·본문·참고 링크 등록, 상태별 필터, 상태 전환, **원클릭 복사** |
| **캘린더** | 월간 달력, 날짜별 일정 추가·완료 체크·삭제, 이번 달 전체 일정 목록 |

### 데이터 구조 (Firestore)

| 컬렉션 | 필드 |
| --- | --- |
| `members/{id}` | `name`, `handle`, `role`, `isRepresentative`, `order` |
| `office/duty` | `currentId`, `updatedAt` — 현재 당번 비서 |
| `dutyHistory/{id}` | `fromId`, `fromName`, `toId`, `toName`, `by`, `at` |
| `meetingMessages/{id}` | `text`, `targetId`, `targetName`, `status`(대기/완료), `authorEmail`, `authorName`, `createdAt` |
| `workshopItems/{id}` | `title`, `owner`, `status`(요청/작성중/검수완료), `body`, `link`, `createdAt`, `updatedAt` |
| `calendarEvents/{id}` | `title`, `date`(YYYY-MM-DD), `time`, `done`, `createdAt` |

첫 로그인 시 멤버 카드 4개와 당번(햄꼬봉)이 자동으로 만들어집니다.

## 4. 보안 체크리스트

- [ ] 저장소에 실제 업무 데이터·문서·명단이 커밋되지 않았다
- [ ] `firestore.rules`의 `allowedEmails()`가 실제 사용 이메일만 담고 있다
- [ ] Firestore 규칙을 게시했다 (테스트 모드 그대로 두지 않았다)
- [ ] Authentication에서 이메일/비밀번호 + Google만 켜 두었다
- [ ] 승인된 도메인에 `raegeel0926-art.github.io`가 있다
- [ ] 화면에는 로그인 전 아무 데이터도 렌더링되지 않는다 (`index.html`은 빈 틀)
