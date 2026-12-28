# CLAUDE.md

반편성 조회 웹앱. 빌드 없는 HTML/CSS/JS(GitHub Pages) + Firebase 서버 함수.
대화, 주석, 화면 문구는 한국어(화면은 ~습니다체). 이모지, 가운뎃점, 줄표, 화살표를 쓰지 않는다.
수정하면 시험을 돌리고 커밋과 푸시까지 한다. 선생님은 비개발자이므로 쉬운 말로 설명한다.

## 개인정보 (어기면 안 되는 것)
- **실제 명단, 엑셀, 조회 코드를 레포에 올리지 않는다.** 이 레포는 공개다. 시험은 `tools/fake.mjs`의 가짜 자료로만 한다.
- 화면은 데이터베이스를 직접 읽지 않는다. 모든 것이 서버 함수 `classFinder`를 지난다. `firestore.rules`는 전부 닫혀 있다.
- **기본 Firestore와 RTDB에 명단을 넣지 않는다.** 두 곳은 hoistory 규칙에 따라 기본이 읽기 공개다. 그래서 `class-finder`라는 이름의 데이터베이스를 따로 쓴다.
- 관리자 확인은 로그인 여부가 아니라 이메일(`TEACHER_EMAILS`)로 한다.
- 틀렸을 때 무엇이 틀렸는지 알려 주지 않는다. 명단에 없는 이름도 똑같이 세고 똑같이 잠근다.
- 쪽지에 새 반과 생년월일을 찍지 않는다.

## 구조
- `index.*` 학생, `admin.*` 관리자, `config.js` 서버 주소와 호출, `sheet.js` 엑셀 읽기
- `functions/core.js` 순수 함수(이름 견주기, 명단 검사, 코드 만들기), `functions/index.js` 서버 함수 둘(`classFinder`, 날마다 지우는 `classFinderCleanup`)
- 데이터: `settings/config` { rosterId, openAt, closeAt }, `rosters/{id}/students/{해시}`, `attempts`(틀린 횟수)
- 다시 올리면 이름과 생년월일이 같은 학생의 코드는 유지된다. 둘 다 같은 동명이인만 새 코드를 받는다.
- js를 고치면 `?v=` 날짜를 html과 js 안의 import에서 같이 올린다.

## 배포
- 화면은 `main`에 푸시. 서버는 `firebase deploy --only functions,firestore`.
- `firebase.json`에 hosting을 넣지 않는다(같은 프로젝트의 기본 사이트를 덮어쓴다). functions의 codebase 이름도 바꾸지 않는다(hoistory 함수와 섞이지 않게 하는 칸막이다).
