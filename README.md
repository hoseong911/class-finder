# 반편성 조회

학생이 생년월일 8자리, 이름, 조회 코드 6자리를 넣으면 자기 반과 번호만 보는 웹앱입니다.

- 학생 화면: `https://hoseong911.github.io/class-finder/`
- 관리자 화면: `https://hoseong911.github.io/class-finder/admin.html` (LMS와 같은 선생님 계정)

## 처음 한 번 서버 올리기

Firebase 로그인이 되어 있는 컴퓨터에서 이 폴더를 열고 차례로 실행합니다.

```
npm install -g firebase-tools
npm install --prefix functions
firebase deploy --only functions,firestore
```

중간에 `TEACHER_EMAILS`를 물어보면 관리자 화면에 로그인할 이메일을 적습니다(여러 명이면 쉼표로 구분).

휴대폰에서는 [Cloud Shell](https://shell.cloud.google.com/?show=terminal)에 이 한 줄을 붙여 넣습니다(레포가 공개여야 합니다).

```
cd ~; git clone https://github.com/hoseong911/class-finder; git -C class-finder pull; bash class-finder/tools/deploy.sh
```

## 쓰는 순서

1. 관리자 화면 [엑셀 올리기]에서 반편성 엑셀을 고르고, 칸이 맞는지 본 다음 올립니다.
2. [조회 기간]에서 시작과 끝 시각을 저장합니다.
3. [명단]에서 [쪽지 인쇄]를 눌러 잘라 나눠 줍니다.
4. 조회가 끝나고 7일이 지나면 명단이 저절로 지워집니다.

## 가짜 자료로 시험하기

```
npm run fake          가짜명단.xlsx 만들기(168명)
npm test              엑셀 읽기와 검사
npm run test:server   가짜 서버에서 조회, 잠금, 권한, 자동 삭제
npm run local         가짜 자료가 든 화면을 내 컴퓨터에서 열기
```
서버 시험에는 `firebase-tools`와 Java가 필요합니다. firebase-tools 15 이상에서 Java 버전 오류가 나면 14 버전을 씁니다.
