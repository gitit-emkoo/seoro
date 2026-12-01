# SEORO — Agent & Collaboration Guide

이 문서는 사람과 AI 에이전트가 같은 방식으로 git 협업하도록 적습니다.  
Cursor 규칙: `.cursor/rules/git-collaboration.mdc`, `.cursor/rules/document-review-gate.mdc`.

## 문서 검증 (절대 원칙)

1. **1차 업로드 게이트** — 통일 양식 항목만 칸·골격 세팅. 그 외 거절. **매 업로드 AI 호출 금지.**
2. **2차 내용 추출** — 게이트 통과분만 AI가 읽고 필드 추출.
3. 거절 = 기준 양식 불일치 (문서명 “재직증명/급여명세라서”가 아님).
4. **학력 예외** — 1차 거부 없음. 2차에서 학교명·성명·위조만 가볍게.

상세: `docs/submission-acquisition.md`  
출시 인수인계(남은 작업·본인인증 실명 기준): `docs/collaborator-handoff.md`

## Branch model (GitHub Flow)

| 브랜치 | 역할 |
|--------|------|
| `main` | 공유 기준선. 직접 커밋/푸시하지 않음 |
| `feature/<topic>` | 실제 작업 단위 — **아래 영역 표의 이름 사용** |

`main`은 PR로만 갱신합니다.

### 영역별 브랜치 (필수)

한 브랜치 = 한 영역 위주. 랜딩·웹·API를 한 브랜치에 섞지 않습니다.

| 영역 | 브랜치 | 주요 경로 |
|------|--------|-----------|
| 랜딩 | `feature/landing` | `apps/landing` |
| 웹앱 | `feature/web` | `apps/web` |
| API·DB·배포 | `feature/api` | `apps/api`, `fly.toml`, Dockerfile, `.dockerignore`, `render.yaml` |
| 공유 패키지 | 영향 피처에 포함 / `feature/shared` | `packages/shared` |
| 문서·규칙만 | `feature/docs` | `docs/`, `AGENTS.md`, `.cursor/rules/` |

교차 변경은 브랜치를 나누거나, 의존 순서로 작은 PR을 잇습니다 (예: api 머지 → web에서 URL 반영).

```bash
# 새 작업
git fetch origin
git checkout main && git pull
git checkout -b feature/<영역>   # 이미 있으면 checkout 후 main 동기화
```

## Day-to-day

1. **영역과 맞는** `feature/<topic>`에서 작업하고 커밋합니다. (커밋은 사용자 요청 시)
2. 협업 공유는 **피처 브랜치를 remote에 푸시**하면 됩니다. main 머지 전에도 상대가 pull 가능합니다.
3. 푸시 / PR / main 머지는 **사용자가 요청할 때만** 실행합니다.

```bash
# 공유
git push -u origin HEAD

# 상대가 이어받기
git fetch origin
git checkout feature/<topic>
git pull
```

## Syncing with a teammate’s branch

피처끼리 맞춰도 됩니다 (main을 거치지 않아도 됨).

```bash
git fetch origin
git merge origin/feature/<other-topic>
```

충돌은 해당 피처에서 해결한 뒤 다시 푸시합니다.

## Merging into main

기능이 공식 기준이 될 때 PR로 합칩니다.

```bash
gh pr create --base main --head feature/<topic>
```

- `main`에 force push 금지
- `--no-verify`로 훅 건너뛰기 금지 (사용자 명시 제외)
- AI는 파일 수정 전 영역↔브랜치가 맞는지 확인하고, 틀리면 브랜치를 먼저 맞춥니다.

## Remotes

- 기본 remote: `origin` → `https://github.com/gitit-emkoo/seoro.git`
