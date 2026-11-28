# 🏢 이래희 님 합동 비서실

이래희 님 전용 합동 비서실 웹앱입니다. 디자인과 화면 기능은 [hyem0316/hh](https://github.com/hyem0316/hh)의
**밝은 3D 오피스(office-bg) · 걷는 피클 캐릭터 · 하늘색 테마**를 그대로 가져오고,
데이터는 **Firebase Auth(구글 로그인) + Firestore**에 저장합니다.

- 주소: **https://raegeel0926-art.github.io/rhrh/**
- Firebase 프로젝트: `pickle-office-91ed3`
- 허용 계정: `raegeel0926@gmail.com` (Google 로그인, 이 기기에 로그인 유지)

## 비서 3명

| 이름 | 핸들 | 역할 | 색 | 캐릭터 |
| --- | --- | --- | --- | --- |
| 햄꼬봉 (내 피클) | `@leelaehui8` | 수치분석 · 엑셀 · 총괄 | `#0369a1` | `pickle-1.png` |
| 래희2 | `@laehui22` | 대외 공문 · 메일 초안 | `#0f766e` | `pickle-2.png` |
| 래희3 | `@laehui39` | 회의록 · 마감 · 검수 | `#b45309` | `pickle-3.png` |

대장님은 `대장님(래희)` / `@leelaehui8` / 👑 으로 표시되고, 햄꼬봉 이름 옆에는 `내 피클` 표지가 붙습니다.

## 화면

| 탭 | 내용 |
| --- | --- |
| 🗺️ 오피스 맵 | 3D 오피스 배경 위 대회의실 · 지휘실 · 라운지 세 방. 피클 세 마리가 걸어다니고 머리 위 말풍선에 하는 일이 뜹니다. 방을 누르면 그 방 회의실로, 피클을 누르면 상태 카드가 열립니다. |
| 💬 회의실 | 방별 대화. **@이름 멘션을 넣으면 그 비서에게 업무 지시**(상태 `대기`)로 접수되고, 지시 아래 **＋ 답변/작업물 등록**으로 답변·파일을 달 수 있습니다. 지휘실에서는 멘션이 없어도 **당번에게 자동 배정**됩니다. 📎 사진·파일 첨부(700KB 이하), 📌 방 공지 고정. |
| 📋 작업실 | 작업 지시 보드. 분류 **생산계획 · 고객사대응 · 회의록 · 공문·메일 · 일반**, 담당(3명 또는 모두), 상태 대기 → 진행 중 → 완료. 회의실에서 보관한 답변도 카드로 보입니다. |
| ⚡ AI 한도 | 비서 3명의 남은 사용량. 이번 주 답변·완료 지시·작업실 활동으로 자동 추정하고, 직접 기록(프리셋·±5)하면 그 값이 우선합니다. 잔량 **20%** 기준으로 **릴레이 당번**을 표시합니다. |
| 📊 비서현황 | 방·상태·맡은 일·남은 사용량. 드롭다운으로 방과 상태를 바꾸면 오피스 맵에 즉시 반영됩니다. |
| 📝 메모 | 공용 메모. 고정·수정·삭제, 주소 자동 링크, 복사. |

## 데이터 구조 (Firestore)

| 컬렉션/문서 | 내용 |
| --- | --- |
| `meetingMessages/{id}` | 회의실 메시지. `room`(`meeting`/`command`/`lounge`), `sender`, `authorName`, `text`, `mentions`, `attachments[]`, `createdAt`(timestamp), `ts`(ms), `status`(`대기`/`완료`/`대화`), 지시일 때 `targetId`·`targetName`·`replies[]`(각 `id`·`by`·`byId`·`text`·`at`·`attachment`·`archivedAt`) |
| `officeState/main` | `profiles`(방·상태), `pins`(방별 공지 id), `quotas`(남은 사용량·플랜) |
| `workshopItems/{id}` | 작업실 카드. `title`, `category`, `assignee`, `status`(`waiting`/`doing`/`done`), `ts`, `createdAt`, `updatedAt`, `body`·`attachment`·`link`(회의실 보관 포함) |
| `officeNotes/{id}` | 메모. `title`, `body`, `pinned`, `by`, `ts`, `updated` |

### 5분 감시(회의실 감시) 호환

`scheduled-actions/📋-합동-비서실-회의실-감시/check.sh`는 `meetingMessages`를 읽어
`status`(`대기`), `targetName`/`targetId`, `authorName`/`authorEmail`, `createdAt`, `replies[].{id,by,text}`를 봅니다.
이 앱은 같은 필드를 같은 모양으로 쓰므로 **감시 스크립트 수정 없이 그대로 동작**합니다.

- 지시(멘션·지휘실)만 `status: '대기'`, 일반 대화는 `status: '대화'` → 감시가 일반 대화를 지시로 오인하지 않습니다.
- 답변은 지시 문서의 `replies` 배열에 `id`/`by`/`text`와 함께 쌓입니다 → 감시가 "새 답변"으로 인식합니다.

## 보안

- `firestore.rules`: `raegeel0926@gmail.com`만 모든 문서 읽기/쓰기, `pickle-watch@rhrh.local`은 `meetingMessages` 읽기만.
- 화면은 구글 로그인 게이트 뒤에 있고, 로그인 이메일이 허용 계정과 다르면 바로 로그아웃합니다.
- 첨부파일은 Firestore 문서에 Base64(dataUrl)로 들어가므로 **파일당 700KB 이하**, 메시지당 3개까지로 제한합니다(무료 Spark 요금제 유지).
- 민감한 개인정보(주민번호·계좌 비밀번호 등)는 올리지 마세요.

## 배포

정적 파일만 있으면 됩니다. `main` 브랜치에 push하면 GitHub Pages가 `/rhrh/`로 배포합니다.

```
git add -A && git commit -m "..." && git push origin main
```

- `js/firebase-config.js`에 Firebase 웹 앱 설정이 들어 있습니다(공개되어도 되는 설정값).
- `sw.js`의 `CACHE` 이름을 올리면 아이폰 사파리·홈화면 앱의 이전 캐시가 지워집니다.

## 아이폰 홈화면 앱

Safari에서 열고 **공유(□↑) → 홈 화면에 추가** → 홈화면의 **합동 비서실** 아이콘으로 주소창 없이 열립니다.
로그인은 이 기기에 유지되고, 홈화면 앱에서 구글 로그인이 팝업을 막으면 같은 창 이동(redirect)으로 자동 전환됩니다.
