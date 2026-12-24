# school-of-release

릴리스 PR을 열면 버전과 릴리스 노트를 채우고, 머지하면 태그와 GitHub Release를 만드는 GitHub Action입니다.

## 적용하기

레포에 파일 두 개를 추가합니다.

**`.github/school-of-release.yml`**

```yaml
version: 1
scheme: calver # calver(날짜) | semver(커밋으로 계산)
branches:
  from: develop
  to: main
```

**`.github/workflows/school-of-release.yml`**

```yaml
name: school-of-release
on:
  pull_request:
    branches: [main]
    types: [opened, reopened, synchronize, edited, closed]
  push:
    branches: [main]
  workflow_dispatch:
    inputs:
      version:
        description: 직접 정할 버전 (비우면 자동 계산)
        type: string
  schedule:
    - cron: '0 7 * * 5' # 매주 금요일 16시 (한국 시간)
  workflow_run:
    workflows: [CI, CD] # 테스트와 배포 workflow의 name
    types: [completed]
    branches: [develop, main] # 태그로 배포하면 이 줄을 뺀다
jobs:
  release:
    permissions: # 하나라도 빠지면 실행되지 않는다
      checks: read
      contents: write
      pull-requests: write
    uses: School-of-Company/school-of-release/.github/workflows/release.yml@v1
    with:
      version: ${{ inputs.version }}
    secrets: # 둘 다 없어도 된다
      discord_webhook: ${{ secrets.DISCORD_WEBHOOK_URL }}
      app_private_key: ${{ secrets.SCHOOL_OF_RELEASE_PRIVATE_KEY }}
```

브랜치, `cron`, `workflow_run.workflows`의 이름은 레포에 맞게 바꿉니다.

## 릴리스하기

1. `develop → main` PR을 엽니다. 봇이 제목에 버전을, 본문에 노트를 씁니다.
2. **merge commit으로 머지합니다.** 봇이 태그와 Release를 만듭니다.

- 버전을 직접 정하려면 PR 제목을 `v2.0.0`처럼 바꿉니다.
- PR 없이 릴리스하려면 Actions 화면에서 `school-of-release`를 `main`으로 실행합니다.

## 설정

필수는 `version`과 `scheme`입니다. 필요한 키만 추가합니다.

```yaml
format: YYYYMMDD.N         # calver의 모양
bump: { update: minor }    # semver에서 커밋 type별로 올릴 자리
file: app.json             # semver에서 커밋 대신 이 파일의 버전을 사용
notes: scope               # 노트 방식. scope | type | list | summary
language: ko               # 봇이 쓰는 언어. ko | en

# 릴리스 PR에 표시 (기본으로 켜짐)
risk: true                 # 위험도 🟢🟡🔴
checks: true               # 위험도에 체크 결과 반영
hotfix: true               # develop에 없는 긴급 수정 경고
migration: true            # 위험한 Flyway 마이그레이션 경고

# 아래는 적어야 켜짐
ci: [CI]                   # 끝나면 체크 결과를 다시 반영할 workflow
checklist:                 # 이 경로가 바뀌면 보여줄 경고
  - paths: ["infra/**"]
    note: 인프라 변경 포함
open: true                 # 일정에 맞춰 릴리스 PR 열기 (App 필요)
remind: { pulls: 10, days: 7 } # 릴리스가 밀리면 Discord로 알림
comment: true              # 포함된 PR에 버전 댓글
deploy: [CD]               # 배포 결과를 Discord로 알릴 workflow
health:                    # 배포 후 상태 확인. 비정상이면 되돌리기 PR 열기 (App 필요)
  url: https://api.example.com/health
  minutes: 3
```

Discord 알림은 웹훅을 등록하면 켜지고, `discord: false`로 끕니다.

## GitHub App

봇이 PR을 열거나, 봇이 만든 태그로 배포를 시작하려면 필요합니다.

1. **Contents**와 **Pull requests**에 **Read and write** 권한이 있는 App을 만들어 레포에 설치합니다.
2. Client ID를 변수 `SCHOOL_OF_RELEASE_CLIENT_ID`에, 비공개 키를 시크릿 `SCHOOL_OF_RELEASE_PRIVATE_KEY`에 등록합니다.

## 개발

```bash
npm ci
npm run typecheck
npm test
npm run build # dist/ 도 함께 커밋
```
