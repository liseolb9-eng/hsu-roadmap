# 같이 작업하는 법

## 처음 한 번

1. 저장소 초대를 수락합니다(GitHub 알림 또는 메일).
2. [Node.js](https://nodejs.org) 24를 설치합니다(22.18 이상이면 됩니다).
3. 저장소를 받고 설치합니다.

```bash
git clone https://github.com/liseolb9-eng/hsu-roadmap.git
cd hsu-roadmap
npm install
```

4. `.env.example`을 복사해 이름을 `.env`로 바꿉니다. 관리자 화면에 들어갈 키가 들어 있습니다.
5. 시연용 자료가 필요하면 `npm run seed:demo`를 한 번 실행합니다.

## 개발할 때

터미널 두 개를 열고 하나씩 실행합니다. 저장하면 화면에 바로 반영됩니다.

```bash
npm run dev:api
```

```bash
npm run dev
```

화면 주소는 http://localhost:5173 입니다.

## 작업 순서

`main`에는 바로 올리지 않습니다. 작업마다 브랜치를 만들고 Pull Request로 합칩니다.

```bash
git switch main
git pull
git switch -c feat/작업이름
```

고친 뒤에는 확인하고 올립니다.

```bash
npm run build
npm test
git add -A
git commit -m "무엇을 바꿨는지 한 줄"
git push -u origin HEAD
```

GitHub에서 Pull Request를 만들면 빌드와 테스트가 자동으로 돕니다. 초록색이 되고 팀원 한 명이 확인하면 합칩니다. 한 작업은 하루 이틀 안에 끝날 크기로 나누면 충돌이 적습니다.

## 어디를 고치나

| 하고 싶은 일 | 파일 |
|---|---|
| 화면과 문구 | `src/` (화면마다 파일 하나), 모양은 `src/styles.css` |
| 졸업 기준, 비교과 목록, 관심사 점수 | `data/rules.json`, `activities.json`, `interests.json` |
| 졸업요건 계산, 초안, 최적화, 검증 | `shared/` (고치면 `npm test` 필수) |
| 저장, 관리자 기능 | `server/` |

`src/styles.css`와 `src/Board.tsx`는 여러 작업이 겹치기 쉬우니 고치기 전에 팀에 알려 주세요.

## 올리지 않는 것

- `.env`, 비밀번호, 실제 학생의 이름·학번·성적
- `storage/`의 데이터베이스(각자 컴퓨터에만 있습니다)
- 공모전 안내 영상과 다른 학교 매뉴얼 PDF(용량이 크고 우리 자료가 아닙니다. 팀 드라이브로 공유)
