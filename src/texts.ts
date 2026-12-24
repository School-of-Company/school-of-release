import type { Language } from './config.ts';

/** 봇이 GitHub와 Discord에 쓰는 문구. 실행 로그와 설정 파일의 오류는 언어와 상관없이 한국어라 여기에 없다. */
const ko = {
  notes: {
    breaking: '호환성이 깨지는 변경',
    features: '새 기능',
    improvements: '개선',
    fixes: '버그 수정',
    internal: '내부 개선',
    others: '기타',
    summary: (first: number, last: number) =>
      `${first === last ? `#${first}` : `#${first} ~ #${last}`} 의 변경사항을 기본 브랜치에 병합합니다.`,
    empty: '변경 내역을 찾지 못했습니다.',
    compare: '이전 버전과 비교',
    shortened: '(길어서 줄였습니다)',
    first: '첫 릴리스입니다.',
  },
  /** 10개까지만 보여주고 남은 수. */
  more: (count: number) => `외 ${count}개`,
  risk: {
    none: '🟢 **특이 사항이 없습니다**: 점검한 항목에 해당하는 변경이 없습니다',
    low: '🟡 **확인하고 릴리스하세요**',
    high: '🔴 **주의해서 릴리스하세요**',
    notRaised: '올리지 않은 버전',
    breaking: '호환성이 깨지는 변경',
    missing: '빠진 긴급 수정',
    changedMigration: '배포한 마이그레이션 변경',
    riskyMigration: '이전 버전과 맞지 않는 마이그레이션',
    large: (commits: number, files: number) => `큰 변경(커밋 ${commits}개, 파일 ${files}개)`,
  },
  checks: {
    none: '테스트하지 않은 커밋(체크 없음)',
    failed: (names: string, _count: number) => `실패한 체크(${names})`,
    running: (names: string, _count: number) => `아직 끝나지 않은 체크(${names})`,
    stopped: (names: string, _count: number) => `중단된 체크(${names})`,
    unread: '체크 결과를 읽지 못함',
  },
  notRaised: (file: string, version: string, latest: string, from: string) =>
    `\`${file}\`의 버전 \`${version}\`이(가) 최신 릴리스 \`${latest}\`보다 높지 않습니다. 이대로 머지하면 릴리스하지 않습니다. \`${from}\`에서 파일의 버전을 올리세요.`,
  missingCommits: (from: string, to: string, count: number) =>
    `\`${from}\`에 없는 \`${to}\` 커밋이 ${count}개 있습니다. \`${to}\`을(를) \`${from}\`에 머지하세요.`,
  migration: {
    changed: (count: number) =>
      `이미 배포한 마이그레이션 파일 ${count}개가 바뀌었습니다. Flyway 검증에 실패해 서버가 시작되지 않을 수 있습니다. 원래대로 되돌리고 새 파일을 추가하세요.`,
    risky: (count: number) =>
      `새 마이그레이션 파일 ${count}개에 이전 버전과 맞지 않는 변경이 있습니다. 배포한 뒤 이전 버전으로 되돌리면 이전 코드가 오류를 낼 수 있습니다.`,
    deleted: '삭제',
    renamed: '이름 변경',
    modified: '수정',
    tableRenamed: '테이블 이름 변경',
    tableDropped: '테이블 삭제',
    columnRenamed: '컬럼 이름 변경',
    columnDropped: '컬럼 삭제',
    notNullAdded: '기본값 없는 `NOT NULL` 컬럼 추가',
  },
  pull: {
    title: (from: string, to: string) => `${from} → ${to} 릴리스`,
    comment: (version: string, url: string) => `이 PR은 [${version}](${url}) 릴리스에 포함되었습니다.`,
  },
  revert: {
    title: (version: string) => `[global] ${version} 되돌리기`,
    reason: (version: string) =>
      `\`${version}\` 배포 후 상태 확인에 실패해 이 릴리스를 되돌리는 PR입니다. 자동으로 머지하거나 배포하지 않습니다.`,
    database: 'DB는 되돌리지 않습니다. 이전 코드가 지금 DB와 맞는지 확인하세요.',
    afterMerge: '머지한 뒤',
    noVersion: (to: string) =>
      `이 PR을 머지해도 새 버전은 생기지 않습니다. 버전이 필요하면 Actions에서 \`${to}\`을(를) 골라 릴리스하세요.`,
    restore: (from: string | undefined, to: string) =>
      `\`${from}\`을(를) 다시 머지해도 되돌린 변경은 돌아오지 않습니다. 고친 뒤 \`${to}\`을(를) \`${from}\`에 머지하고, \`${from}\`에서 이 되돌리기를 다시 되돌리세요.`,
  },
  /** `target` 은 레포 이름이고, 배포처럼 버전이 있으면 버전까지다. */
  discord: {
    released: (target: string) => `🚀 ${target} 릴리스`,
    opened: (target: string) => `📦 ${target} 릴리스 PR이 열렸습니다`,
    releaseFailed: (target: string) => `❌ ${target} 릴리스 실패`,
    openFailed: (target: string) => `❌ ${target} 릴리스 PR 열기 실패`,
    remindFailed: (target: string) => `❌ ${target} 릴리스 밀림 확인 실패`,
    deployed: (target: string) => `✅ 배포 성공 ${target}`,
    deployCancelled: (target: string) => `⚪ 배포 취소 ${target}`,
    deployFailed: (target: string) => `❌ 배포 실패 ${target}`,
    unhealthy: (target: string) => `🚨 ${target} 배포 후 상태 확인 실패`,
    newer: (version: string) =>
      `더 높은 버전 \`${version}\`이(가) 있어 되돌리기 PR을 열지 않았습니다. 어느 버전의 문제인지 직접 확인하세요.`,
    reverted: '되돌리기 PR을 확인하세요.',
    notReverted: '되돌리기 PR을 열지 못했습니다. 직접 되돌려야 합니다.',
    pulls: (count: number) => `PR이 ${count}개`,
    commits: (count: number) => `커밋이 ${count}개`,
    remind: (target: string, waiting: string, days: number) =>
      `⏰ ${target} 릴리스를 기다리는 ${waiting} 있습니다. 가장 오래된 변경은 ${days}일 전입니다.`,
  },
  /** Discord 실패 알림에 그대로 들어가는 오류. */
  errors: {
    shallow: '커밋 이력이 모두 필요합니다. actions/checkout에 `fetch-depth: 0`을 넣으세요.',
    noChanges: '릴리스할 변경이 없습니다.',
    notPermitted:
      'GitHub 기본 토큰으로는 이 레포에 PR을 열 수 없습니다. 팀 GitHub App을 연결하세요. 방법은 school-of-release README의 "팀 GitHub App 연결하기"에 있습니다.',
    noFrom: '릴리스 PR을 열려면 설정에 `branches.from`을 적어야 합니다.',
    released: (existing: string, requested: string) =>
      `이 커밋은 이미 \`${existing}\`(으)로 릴리스되어 \`${requested}\`(으)로 다시 릴리스할 수 없습니다.`,
    titleFormat: (title: string) =>
      `PR 제목 \`${title}\`이(가) 이 레포의 버전 형식과 다릅니다. 고치거나, 자동 계산을 쓰려면 버전이 아닌 제목으로 바꾸세요.`,
    versionFormat: (version: string) => `지정한 버전 \`${version}\`이(가) 이 레포의 버전 형식과 다릅니다.`,
    tooLow: (version: string, current: string) =>
      `\`${version}\`은(는) 현재 버전 \`${current}\`보다 높아야 합니다. 더 높은 버전을 직접 지정하세요.`,
    fileUnreadable: (file: string) =>
      `릴리스할 커밋에서 \`${file}\` 파일을 읽지 못했습니다. 설정의 \`file\`에 적은 경로에 파일이 있는지 확인하세요.`,
    fileNotJson: (file: string) => `\`${file}\`이(가) 올바른 JSON 파일이 아닙니다.`,
    fileNoVersion: (file: string) => `\`${file}\`에 \`expo.version\`이나 \`version\`이 없습니다.`,
    fileVersionFormat: (file: string, value: string) =>
      `\`${file}\`의 버전 \`${value}\`이(가) \`1.6.1\`처럼 점으로 나눈 숫자 세 개가 아닙니다.`,
    fileMismatch: (file: string, version: string, requested: string) =>
      `지정한 버전 \`${requested}\`이(가) \`${file}\`의 버전 \`${version}\`과(와) 다릅니다. 버전을 비우고 실행하거나 파일의 버전을 고치세요.`,
    fileNotRaised: (file: string, version: string, latest: string) =>
      `\`${file}\`의 버전 \`${version}\`이(가) 최신 릴리스 \`${latest}\`보다 높지 않아 릴리스하지 않았습니다. 파일의 버전을 올려 다시 릴리스하면 이번 변경도 노트에 함께 나옵니다.`,
  },
};

export type Texts = typeof ko;

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;
const checks = (state: string) => (names: string, count: number) => `${state} check${count === 1 ? '' : 's'} (${names})`;

const en: Texts = {
  notes: {
    breaking: 'Breaking changes',
    features: 'New features',
    improvements: 'Improvements',
    fixes: 'Bug fixes',
    internal: 'Internal improvements',
    others: 'Other',
    summary: (first, last) =>
      `Merges the changes from ${first === last ? `#${first}` : `#${first} to #${last}`} into the default branch.`,
    empty: 'No changes were found.',
    compare: 'Compare with the previous version',
    shortened: '(Shortened because the notes were too long)',
    first: 'This is the first release.',
  },
  more: (count) => `and ${count} more`,
  risk: {
    none: '🟢 **Nothing unusual found**: no changes matched the items that were checked',
    low: '🟡 **Check before you release**',
    high: '🔴 **Release with caution**',
    notRaised: 'version not raised',
    breaking: 'breaking changes',
    missing: 'hotfixes not merged back',
    changedMigration: 'already deployed migration changed',
    riskyMigration: 'migration not compatible with the previous version',
    large: (commits, files) => `large change (${plural(commits, 'commit')}, ${plural(files, 'file')})`,
  },
  checks: {
    none: 'untested commit (no checks)',
    failed: checks('failed'),
    running: checks('unfinished'),
    stopped: checks('interrupted'),
    unread: 'check results could not be read',
  },
  notRaised: (file, version, latest, from) =>
    `The version \`${version}\` in \`${file}\` is not higher than the latest release \`${latest}\`. If you merge now, nothing is released. Raise the version in the file on \`${from}\`.`,
  missingCommits: (from, to, count) =>
    `\`${to}\` has ${plural(count, 'commit')} that ${count === 1 ? 'is' : 'are'} not in \`${from}\`. Merge \`${to}\` into \`${from}\`.`,
  migration: {
    changed: (count) =>
      `${plural(count, 'already deployed migration file')} ${count === 1 ? 'was' : 'were'} changed. Flyway validation may fail and the server may not start. Undo the change and add a new migration file instead.`,
    risky: (count) =>
      `${plural(count, 'new migration file')} ${count === 1 ? 'has' : 'have'} changes that are not compatible with the previous version. If you deploy and then roll back, the previous code may fail.`,
    deleted: 'deleted',
    renamed: 'renamed',
    modified: 'modified',
    tableRenamed: 'table renamed',
    tableDropped: 'table dropped',
    columnRenamed: 'column renamed',
    columnDropped: 'column dropped',
    notNullAdded: '`NOT NULL` column added without a default',
  },
  pull: {
    title: (from, to) => `Release ${from} → ${to}`,
    comment: (version, url) => `This PR was included in release [${version}](${url}).`,
  },
  revert: {
    title: (version) => `[global] Revert ${version}`,
    reason: (version) =>
      `This PR reverts release \`${version}\` because the health check failed after deployment. It is not merged or deployed automatically.`,
    database: 'The DB is not reverted. Check that the previous code works with the current DB.',
    afterMerge: 'After you merge',
    noVersion: (to) =>
      `Merging this PR does not create a new version. If you need one, run the release from Actions on \`${to}\`.`,
    restore: (from, to) =>
      `Merging \`${from}\` again does not bring the reverted changes back. After you fix the problem, merge \`${to}\` into \`${from}\`, then revert this revert on \`${from}\`.`,
  },
  discord: {
    released: (target) => `🚀 Released: ${target}`,
    opened: (target) => `📦 Release PR opened: ${target}`,
    releaseFailed: (target) => `❌ Release failed: ${target}`,
    openFailed: (target) => `❌ Could not open the release PR: ${target}`,
    remindFailed: (target) => `❌ Could not check for an overdue release: ${target}`,
    deployed: (target) => `✅ Deployment succeeded: ${target}`,
    deployCancelled: (target) => `⚪ Deployment cancelled: ${target}`,
    deployFailed: (target) => `❌ Deployment failed: ${target}`,
    unhealthy: (target) => `🚨 Health check failed after deployment: ${target}`,
    newer: (version) =>
      `A higher version (\`${version}\`) exists, so no revert PR was opened. Check which version has the problem.`,
    reverted: 'Review the revert PR.',
    notReverted: 'Could not open a revert PR. You must revert the release yourself.',
    pulls: (count) => plural(count, 'PR'),
    commits: (count) => plural(count, 'commit'),
    remind: (target, waiting, days) =>
      `⏰ ${target} has ${waiting} waiting to be released. The oldest change is ${plural(days, 'day')} old.`,
  },
  errors: {
    shallow: 'The full commit history is required. Add `fetch-depth: 0` to actions/checkout.',
    noChanges: 'There are no changes to release.',
    notPermitted:
      'The default GitHub token cannot open PRs in this repository. Connect the team GitHub App. The school-of-release README explains how.',
    noFrom: 'To open a release PR, set `branches.from` in the config file.',
    released: (existing, requested) =>
      `This commit is already released as \`${existing}\` and cannot be released again as \`${requested}\`.`,
    titleFormat: (title) =>
      `The PR title \`${title}\` does not match the version format of this repository. Fix it, or change it to a title that is not a version to calculate the version automatically.`,
    versionFormat: (version) => `The requested version \`${version}\` does not match the version format of this repository.`,
    tooLow: (version, current) =>
      `\`${version}\` must be higher than the current version \`${current}\`. Specify a higher version.`,
    fileUnreadable: (file) =>
      `Could not read \`${file}\` from the commit to release. Check that the file exists at the path set in \`file\` in the config file.`,
    fileNotJson: (file) => `\`${file}\` is not a valid JSON file.`,
    fileNoVersion: (file) => `\`${file}\` has no \`expo.version\` or \`version\`.`,
    fileVersionFormat: (file, value) =>
      `The version \`${value}\` in \`${file}\` is not three numbers separated by dots, like \`1.6.1\`.`,
    fileMismatch: (file, version, requested) =>
      `The requested version \`${requested}\` is different from the version \`${version}\` in \`${file}\`. Leave the version empty or change the version in the file.`,
    fileNotRaised: (file, version, latest) =>
      `Nothing was released because the version \`${version}\` in \`${file}\` is not higher than the latest release \`${latest}\`. Raise the version in the file and release again. The notes will include these changes.`,
  },
};

export const TEXTS: Record<Language, Texts> = { ko, en };
