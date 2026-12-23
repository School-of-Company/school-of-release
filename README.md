# school-of-release

버전, 릴리스 노트, 태그를 설정 파일 하나로 자동화하는 School of Company의 GitHub Action입니다.

릴리스 PR을 열면 봇이 다음 버전과 릴리스 노트를 채웁니다. PR을 머지하면 태그와 GitHub Release를 만들고 Discord로 알립니다.

> 아직 `v1`을 배포하기 전입니다. 지금은 `@main`으로 불러 씁니다.

## 적용하기

레포에 파일 두 개를 추가합니다. 기능은 설정 파일에서만 켜고 끕니다. workflow는 한 번 복사하면 기능을 바꿀 때 다시 고치지 않습니다.

**`.github/school-of-release.yml`**: 필수 키와 브랜치만 적은 설정입니다. 다른 기능은 [모든 키의 예시](#설정)에서 골라 추가합니다.

```yaml
version: 1
scheme: calver       # calver | semver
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
    branches: [main] # 긴급 수정이 들어오면 열린 릴리스 PR을 다시 확인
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
    permissions:
      checks: read
      contents: write
      pull-requests: write
    uses: School-of-Company/school-of-release/.github/workflows/release.yml@main
    with:
      version: ${{ inputs.version }}
    secrets:
      discord_webhook: ${{ secrets.DISCORD_WEBHOOK_URL }}
      app_private_key: ${{ secrets.SCHOOL_OF_RELEASE_PRIVATE_KEY }}
```

- 복사할 때 **브랜치 이름, `cron` 시각, `workflow_run.workflows`의 이름**을 레포에 맞춥니다. GitHub가 workflow에서만 읽는 값이라 설정 파일로 옮길 수 없습니다. 시크릿도 설정 파일에 적지 않습니다.
- 꺼진 기능의 이벤트가 오면 로그만 남기고 성공으로 끝납니다.
- 일정과 `workflow_run`은 두 파일이 모두 기본 브랜치에, `push`는 `main`에 있어야 동작합니다.
- `permissions`는 셋 다 적어야 합니다. 하나라도 빠지면 GitHub가 실행을 거부합니다. 거부된 실행은 PR의 체크에 나오지 않을 수 있으니 Actions 화면에서 확인합니다. 예전에 복사한 workflow에 빠진 권한이 있으면 위의 파일로 바꿉니다.
- 시크릿은 둘 다 없어도 됩니다. Discord 웹훅이 없으면 알리지 않고, App 키가 없으면 기본 토큰을 씁니다.

### 팀 GitHub App 연결하기

App을 연결하면 PR과 Release를 App 이름으로 작성하고, 봇이 만든 태그와 PR이 다른 workflow를 실행합니다.

1. 조직 설정의 **Developer settings → GitHub Apps**에서 App을 만듭니다. Webhook은 끄고, Repository permissions에서 **Contents**와 **Pull requests**만 **Read and write**로 정합니다.
2. App의 비공개 키를 만들고, **릴리스할 레포에만** App을 설치합니다.
3. App의 Client ID를 변수 `SCHOOL_OF_RELEASE_CLIENT_ID`로, 비공개 키를 시크릿 `SCHOOL_OF_RELEASE_PRIVATE_KEY`로 등록합니다. 공개 레포는 조직에 한 번만 등록하면 됩니다. 무료 플랜에서는 조직의 값을 비공개 레포에서 읽지 못하므로 비공개 레포는 레포마다 등록합니다.

이 키를 읽을 수 있는 workflow는 App을 설치한 모든 레포를 고칠 수 있습니다.

## 릴리스하기

**`develop`에서 `main`으로 릴리스하는 레포**

1. `develop → main` PR을 엽니다. 제목은 아무렇게나 적어도 됩니다.
2. 봇이 제목을 버전으로 바꾸고 본문에 노트를 씁니다. 직접 쓴 글은 그대로 둡니다.
3. **merge commit으로 머지합니다.** squash나 rebase로 머지하면 다음 릴리스에 같은 변경이 또 나옵니다.

릴리스 PR을 봇이 열게 할 수도 있습니다. App을 연결해야 합니다. 연결하지 않아 GitHub가 거부하면 App을 연결하라는 오류로 끝납니다.

- **일정에 맞춰 열기**: 설정에 `open: true`를 적습니다. 변경이 없거나 이미 열린 릴리스 PR이 있으면 건너뜁니다.
- **버튼으로 열기**: Actions 화면에서 `school-of-release`를 실행할 때 브랜치를 `develop`으로 고릅니다. `main`을 고르면 PR 없이 바로 릴리스합니다.

**`main`만 쓰는 레포**

설정에서 `branches`를 빼고, Actions 화면에서 `school-of-release`를 실행합니다.

**버전을 직접 정할 때**

PR 제목을 `v2.0.0`처럼 원하는 버전으로 바꾸거나, 버튼을 누를 때 버전을 적습니다. 다시 자동으로 계산하려면 제목을 버전이 아닌 글로 바꿉니다.

## 설정

모든 키를 적은 예시입니다. 필수는 `version`과 `scheme`뿐이니 필요한 키만 옮겨 적습니다.

```yaml
version: 1                # 필수. 항상 1
scheme: calver            # 필수. calver(날짜) | semver(커밋으로 계산)
format: YYYYMMDD.N        # calver 전용. 버전의 모양
# bump: { update: minor } # semver 전용. 커밋 type별로 올릴 자리
notes: scope              # 릴리스 노트 방식. scope | type | list | summary
language: ko              # 봇이 쓰는 문구의 언어. ko | en
branches:
  from: develop           # 릴리스 PR을 보내는 브랜치. 없으면 버튼으로만 릴리스
  to: main                # 릴리스하는 브랜치

# 릴리스 PR 맨 위에 보여줄 것
risk: true                # 위험도 신호등
checks: true              # 위험도에 체크 결과 넣기
ci: [CI]                  # 끝나면 체크 결과를 다시 반영할 테스트 workflow
hotfix: true              # 빠진 긴급 수정 경고
migration: true           # 위험한 마이그레이션 경고
checklist:                # 바뀐 파일의 경로에 따라 보여줄 경고
  - paths: ["**/db/migration/**"]
    note: DB 마이그레이션 포함

# 일정에 할 일
open: true                # 릴리스 PR 열기
remind:                   # 릴리스가 밀리면 알림. 둘 중 하나만 적어도 된다
  pulls: 10               # 기다리는 PR 수
  days: 7                 # 가장 오래된 변경의 날수

# 릴리스와 배포 뒤에 할 일
discord: true             # Discord 알림 전체
comment: true             # 포함된 PR에 버전 댓글
deploy: [CD]              # 결과를 알릴 배포 workflow
health:                   # 배포 후 상태 확인. 비정상이면 되돌리기 PR을 연다
  url: https://api.example.com/health
  minutes: 3              # 확인할 시간
```

`true`나 `false`를 적는 기능은 값을 바꿔 켜고 끕니다. 나머지는 키를 지우면 꺼집니다.

| 키 | 기본값 | 설명 |
|---|---|---|
| `version` | 필수 | 설정 형식의 버전. 항상 `1` |
| `scheme` | 필수 | `calver` 또는 `semver` |
| `format` | `YYYYMMDD.N` | `calver` 전용. `YYYY`, `YY`, `MM`, `DD`, `N`과 구분자 `.`, `-` |
| `bump` | `feat`, `add`는 `minor` | `semver` 전용. 커밋 type별로 올릴 자리. 적지 않은 type은 `patch` |
| `notes` | `scope` | [릴리스 노트 방식](#릴리스-노트-방식) |
| `language` | `ko` | [봇이 쓰는 문구의 언어](#문구의-언어). `ko` 또는 `en` |
| `branches.from` | 없음 | 릴리스 PR을 보내는 브랜치. 없으면 버튼으로만 릴리스 |
| `branches.to` | 기본 브랜치 | 릴리스하는 브랜치 |
| `risk` | `true` | [위험도 신호등](#위험도-신호등) |
| `checks` | `true` | 위험도에 [체크 결과](#체크-결과-반영) 넣기. `risk`를 끄면 함께 꺼짐 |
| `ci` | 없음 | 끝나면 체크 결과를 다시 반영할 테스트 workflow의 `name` 목록 |
| `hotfix` | `true` | [빠진 긴급 수정 경고](#빠진-긴급-수정-경고) |
| `migration` | `true` | [위험한 마이그레이션 경고](#위험한-마이그레이션-경고) |
| `checklist` | 없음 | 바뀐 파일의 경로에 따라 노트 맨 위에 보여줄 경고 |
| `open` | `false` | 일정에 맞춰 릴리스 PR 열기. `branches.from`이 필요 |
| `remind` | 없음 | [릴리스 밀림 알림](#릴리스-밀림-알림)의 기준. `pulls`(PR 수)와 `days`(날수) 중 하나 이상 |
| `discord` | `true` | Discord 알림 전체. 웹훅 시크릿이 필요 |
| `comment` | `false` | 릴리스에 포함된 PR에 [버전 댓글](#pr에-버전-댓글) 작성 |
| `deploy` | 없음 | [결과를 알릴](#배포-결과-알림) 배포 workflow의 `name` 목록 |
| `health.url` | 없음 | [배포 후 확인할](#배포-후-상태-확인과-되돌리기) `http` 또는 `https` 주소. `deploy`가 필요 |
| `health.minutes` | `3` | 확인할 시간(분). `1`부터 `5`까지 |

### 버전 방식

- **`calver`**: 릴리스한 날의 날짜를 씁니다. 한국 시간 기준이고, 같은 날 다시 릴리스하면 `N`이 오릅니다. 예: `v20261222.1`, `v20261222.2`
- **`semver`**: 커밋을 읽어 정합니다. `BREAKING CHANGE:`나 `feat!:`는 major, `feat`와 `add`는 minor, 나머지는 patch를 올립니다. 첫 버전은 `v0.1.0`이고, `1.0.0`은 직접 정합니다.

방식을 바꾸면 새 방식의 태그만 이전 버전으로 봅니다. `semver` 태그가 없는 레포를 `semver`로 바꾸면 `v0.1.0`부터 시작합니다. 단, `YYYY.MM.N`처럼 숫자 세 개로 된 `calver` 태그는 `semver` 버전으로 읽힐 수 있습니다. 예전 방식으로 돌아오면 그사이에 릴리스한 변경이 노트에 또 나오고 버전 댓글도 또 달립니다.

### 릴리스 노트 방식

| 값 | 내용 |
|---|---|
| `scope` | PR 제목의 `[scope]`별 묶음 |
| `type` | 커밋 종류별 묶음 (새 기능, 버그 수정 등) |
| `list` | PR 제목과 작성자 목록 |
| `summary` | PR 번호의 범위 한 줄 |

노트 끝의 비교 링크는 새 태그를 쓰므로 릴리스한 뒤에 열립니다.

### 문구의 언어

`language: en`을 적으면 봇이 GitHub와 Discord에 쓰는 문구가 영어로 나옵니다. 릴리스 노트, 릴리스 PR의 위험도와 경고, 되돌리기 PR, PR 댓글, Discord 알림에 적용합니다. 언어를 바꿔도 봇이 전에 쓴 노트, 댓글, 되돌리기 PR을 그대로 찾습니다.

- PR 제목과 본문, 커밋 제목, `checklist`의 문구, 체크와 workflow와 브랜치의 이름은 사람이 쓴 그대로 둡니다.
- Actions 실행 로그와 설정 파일의 오류는 한국어로 나옵니다.
- 이미 발행한 Release와 이미 단 댓글은 다시 쓰지 않습니다.

### 배포 결과 알림

`deploy`에 적은 workflow가 끝나면 결과를 Discord로 알립니다. 배포 workflow는 고치지 않습니다. 릴리스한 커밋의 배포만 알립니다.

- **push나 태그로 시작한 배포**: 배포가 끝났을 때 그 커밋에 버전이 있으면 알립니다. `main` push로 배포한 뒤에 버튼으로 릴리스하면 배포할 때 버전이 없었으므로 배포 알림과 상태 확인이 없습니다.
- **CI가 끝난 뒤 `workflow_run`으로 시작한 배포**: `main`의 최신 커밋에 버전이 있고, 그 커밋의 workflow가 끝나자마자 시작한 배포만 알립니다. 배포 중에 `main`이 바뀌었거나 다른 브랜치의 CI와 겹쳐 확실하지 않으면 이유를 로그에 남기고 알리지 않습니다.

`workflow_run.workflows`에 있어도 `ci`나 `deploy`에 적지 않은 workflow는 로그만 남기고 건너뜁니다.

### 배포 후 상태 확인과 되돌리기

`health`를 적으면 `deploy`의 배포가 성공한 뒤 서버의 상태 주소를 확인합니다. Discord 알림을 꺼도 확인하고 되돌리기 PR을 엽니다.

- 정한 시간 동안 15초마다 확인합니다. 2xx 응답만 정상이고, 리다이렉트도 실패로 봅니다. 시간이 끝난 뒤 4번 연속 실패한 상태면 비정상입니다. 끝날 때 실패 중이면 결론이 날 때까지 최대 1분쯤 더 확인합니다.
- 비정상이면 릴리스 PR을 되돌리는 PR을 열고 Discord로 알립니다. 머지와 배포는 하지 않습니다. DB도 되돌리지 않습니다. 실행은 성공으로 끝나므로, Discord 웹훅이 없으면 실행 화면의 경고와 되돌리기 PR로만 알 수 있습니다.
- 확인하는 동안 더 높은 버전이 나왔거나 예전 버전을 다시 배포했다면 PR을 열지 않고, 직접 확인하라고 알립니다.
- 버튼으로 한 릴리스이거나 충돌, 권한 문제로 PR을 열 수 없으면 직접 되돌리라고 알립니다. 이유는 실행 로그에 남깁니다. App을 연결하지 않아 GitHub가 PR을 거부하면 알림에도 App을 연결하라고 적습니다. 이때 GitHub가 만든 `revert-...` 브랜치는 지우고, 봇이 만든 것이 확실하지 않으면 남겨 로그에 이름을 적습니다. 되돌릴 변경에 workflow 파일이 있으면 App에 Workflows 권한이 없어 열지 못할 수 있습니다.
- 되돌리기 PR을 머지해도 새 버전은 생기지 않습니다. 버전이 필요하면 버튼으로 `main`을 릴리스합니다.

**확인하는 동안 Actions 실행 시간을 씁니다.** 비공개 레포에서는 배포할 때마다 `minutes`만큼 무료 사용량이 줄어듭니다.

### 위험도 신호등

릴리스 PR의 노트 맨 위에 얼마나 조심해야 하는 릴리스인지 이유와 함께 보여줍니다. 머지를 막지 않고, Release 노트에는 남기지 않습니다. 끈 경고와 체크 결과는 이유로 세지 않습니다.

| 표시 | 조건 |
|---|---|
| 🟢 | 아래 이유가 없음 |
| 🟡 | `checklist` 경고, 이전 버전과 맞지 않는 새 마이그레이션, 큰 변경(머지 커밋을 뺀 커밋 50개 이상이거나 파일 100개 이상), 체크 없음, 끝나지 않은 체크, 중단된 체크, 읽지 못한 체크 결과 중 하나 |
| 🔴 | 이유가 둘 이상, 또는 호환성이 깨지는 변경, 빠진 긴급 수정, 배포한 마이그레이션 변경, 실패한 체크 중 하나가 있음 |

### 체크 결과 반영

위험도 신호등은 릴리스 PR의 최신 커밋에 있는 체크 결과도 봅니다. 봇 자신의 체크는 세지 않습니다. 테스트가 봇보다 늦게 끝나도 결과를 반영하려면 테스트 workflow의 `name`을 `ci`에 적습니다.

- 취소된 체크는 실패가 아니라 중단으로 표시합니다. 건너뛴 체크만 있으면 체크가 없는 것으로 봅니다.
- Vercel처럼 체크 대신 커밋 상태(commit status)만 남기는 서비스의 결과는 보지 않습니다.
- 여러 workflow의 job 이름이 같으면 결과를 구분하지 못할 수 있으니 서로 다르게 짓습니다.

### 위험한 마이그레이션 경고

`db/migration` 폴더의 Flyway SQL 파일(`V12__이름.sql`)을 읽어 아래 변경이 있으면 릴리스 PR 맨 위에 파일과 이유를 보여줍니다.

- **배포한 파일의 수정, 삭제, 이름 변경**: 이전 릴리스에 있던 파일이 바뀌면 서버가 시작되지 않을 수 있습니다. `R__` 파일은 보지 않습니다.
- **이전 버전과 맞지 않는 새 파일**: 테이블이나 컬럼을 지우거나 이름을 바꾸거나, 기본값 없는 `NOT NULL` 컬럼을 추가하면 이전 버전으로 되돌렸을 때 오류가 날 수 있습니다.

프로시저 안의 SQL처럼 판단할 수 없는 것은 알리지 않으므로, 경고가 없어도 안전하다는 뜻은 아닙니다. 이 경고가 있으면 마이그레이션 파일에만 해당하는 `checklist` 경고는 위험도에 따로 세지 않습니다.

### PR에 버전 댓글

릴리스가 끝난 뒤 포함된 PR마다 버전과 Release 주소를 댓글로 남깁니다. 댓글을 남기지 못해도 릴리스는 성공으로 끝나고, 다시 실행하면 빠진 댓글만 채웁니다.

### 릴리스 밀림 알림

일정으로 실행할 때 릴리스를 기다리는 PR이 `pulls`개 이상이거나 가장 오래된 변경이 `days`일 이상 지났으면 Discord로 알립니다. App은 없어도 되지만 Discord 웹훅은 있어야 합니다.

`open`도 켜면 릴리스 PR을 먼저 엽니다. 새로 열었으면 PR이 열렸다는 알림만 보내고, 이미 열려 있으면 밀렸는지 확인해 알립니다.

`main`만 쓰는 레포는 마지막 릴리스 이후의 변경을 봅니다. 첫 릴리스 전에는 알리지 않습니다.

### 빠진 긴급 수정 경고

`main`에 바로 넣고 `develop`으로 옮기지 않은 커밋이 있으면 릴리스 PR 맨 위에 보여줍니다. 릴리스 PR이 열린 뒤에 넣어도 자동으로 나타납니다. `main`을 `develop`에 머지하거나 cherry-pick으로 옮기면 사라집니다.

## 알아둘 점

- **App을 연결하지 않으면 태그로 시작하는 배포가 자동으로 실행되지 않습니다.** GitHub 기본 토큰으로 만든 태그는 다른 workflow를 실행하지 못합니다. `needs: release`로 배포 job을 이어 붙이고 `needs.release.outputs.tag`를 쓰세요. `main` push로 시작하는 배포는 그대로 실행됩니다.
- **PR 제목 검사가 필수 체크라면 릴리스 PR을 검사에서 빼야 합니다.** 버전만 적힌 제목은 `[scope] 설명` 형식이 아니라서 머지가 막힙니다.
- **실패한 릴리스는 그대로 다시 실행하면 됩니다.** 같은 커밋에 버전이 두 번 생기지 않습니다.

## 개발

```bash
npm ci
npm run typecheck
npm test
npm run build
```

Action은 `dist/`를 실행합니다. 소스를 고치면 `npm run build`를 실행하고 `dist/`도 함께 커밋해야 합니다.
