#!/usr/bin/env bash
# 서버 올리기. 휴대폰에서도 구글 Cloud Shell에 한 줄만 붙여 넣으면 된다(README 참고).
set -euo pipefail
cd "$(dirname "$0")/.."
PROJECT=ho0911seong-56638
ENV_FILE="functions/.env.$PROJECT"   # .gitignore에 들어 있어 레포에 올라가지 않는다
fb() { npx -y firebase-tools@14 "$@"; }

if [ ! -s "$ENV_FILE" ]; then
  EMAIL=""
  until [[ "$EMAIL" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]]; do
    read -rp "LMS 관리자 로그인 이메일을 적고 엔터를 누르세요: " EMAIL
  done
  echo "TEACHER_EMAILS=$EMAIL" > "$ENV_FILE"
fi

echo "[1/3] 필요한 파일을 받습니다."
npm install --prefix functions --no-audit --no-fund --loglevel=error

echo "[2/3] Firebase 로그인을 확인합니다."
if ! fb functions:list --project "$PROJECT" >/dev/null 2>&1; then
  fb login --reauth --no-localhost
fi

echo "[3/3] 서버를 올립니다. 몇 분 걸릴 수 있습니다."
# --force: 옛 빌드 파일을 며칠 뒤에 지울지 묻는 질문을 건너뛴다. 이 레포의 함수에만 걸린다.
fb deploy --only functions,firestore --project "$PROJECT" --force

if curl -fsS -X POST "https://asia-northeast3-$PROJECT.cloudfunctions.net/classFinder" \
  -H "Origin: https://hoseong911.github.io" -H "Content-Type: application/json" -d '{"action":"status"}' | grep -q '"ok":true'; then
  echo "성공했습니다. 서버가 켜졌습니다."
else
  echo "올리기는 끝났지만 서버가 아직 대답하지 않습니다. 이 화면을 Claude에게 보여 주세요."
fi
