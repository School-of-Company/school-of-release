import { expect, test } from 'vitest';
import { type CheckRun, latestChecks, summarizeChecks, workflowRunKind } from './checks.ts';
import { TEXTS } from './texts.ts';

const check = (name: string, conclusion: string | null = 'success', extra: Partial<CheckRun> = {}): CheckRun => ({
  name,
  status: conclusion === null ? 'in_progress' : 'completed',
  conclusion,
  app: { id: 1 },
  check_suite: { id: 1 },
  ...extra,
});
const suites = [
  { id: 1, created_at: '2026-12-23T00:00:00Z' },
  { id: 2, created_at: '2026-12-23T00:00:02Z' },
  { id: 3, created_at: '2026-12-23T00:01:00Z' },
];
const own = check('릴리스 / release', null);
const latest = (...runs: CheckRun[]) =>
  latestChecks(runs, suites, own).map(({ name, conclusion }) => `${name}:${conclusion}`);

test('봇 자신의 체크는 예전 실행까지 빼고, 이름이 같은 다른 앱의 체크는 남긴다', () => {
  const old = check(own.name, 'cancelled', { check_suite: { id: 3 } });
  expect(latest(own, old, check('test'), check(own.name, 'failure', { app: { id: 2 } }))).toEqual([
    'test:success',
    '릴리스 / release:failure',
  ]);
});

test('나중에 다시 실행한 체크만 남긴다', () => {
  expect(latest(check('test', 'failure'), check('test', 'success', { check_suite: { id: 3 } }))).toEqual(['test:success']);
  expect(latest(check('test', null, { check_suite: { id: 3 } }), check('test'))).toEqual(['test:null']);
});

test('같은 이벤트로 함께 실행된 다른 workflow의 실패를 숨기지 않는다', () => {
  expect(latest(check('build', 'failure'), check('build', 'success', { check_suite: { id: 2 } }))).toEqual([
    'build:failure',
    'build:success',
  ]);
});

test.each<[string, CheckRun[], boolean, string[]]>([
  ['모두 통과', [check('a'), check('b', 'skipped'), check('c', 'neutral')], false, []],
  ['체크 없음', [], false, ['테스트하지 않은 커밋(체크 없음)']],
  ['모두 건너뜀', [check('a', 'skipped')], false, ['테스트하지 않은 커밋(체크 없음)']],
  ['실행 중', [check('a'), check('b', null)], false, ['아직 끝나지 않은 체크(`b`)']],
  ['취소', [check('a', 'cancelled')], false, ['중단된 체크(`a`)']],
  ['모르는 결과는 통과로 보지 않는다', [check('a', 'stale')], false, ['중단된 체크(`a`)']],
  [
    '실패',
    ['failure', 'timed_out', 'startup_failure', 'action_required'].map((conclusion) => check(conclusion, conclusion)),
    true,
    ['실패한 체크(`failure`, `timed_out`, `startup_failure`, `action_required`)'],
  ],
  ['실패와 실행 중', [check('a', null), check('b', 'failure')], true, ['실패한 체크(`b`)', '아직 끝나지 않은 체크(`a`)']],
])('%s', (_, runs, hasFailed, reasons) => {
  expect(summarizeChecks(runs, TEXTS.ko)).toEqual({ hasFailed, reasons });
});

test('체크 이름이 Markdown을 깨뜨리거나 사람을 부르지 않는다', () => {
  const { reasons } = summarizeChecks([check('a` @everyone\n## <b>', 'failure'), check('가'.repeat(200), 'failure')], TEXTS.ko);
  expect(reasons).toEqual([`실패한 체크(\`a' @everyone ## <b>\`, \`${'가'.repeat(80)}…\`)`]);
});

test('이름은 한 번씩, 10개까지만 적는다', () => {
  const runs = Array.from({ length: 12 }, (_, index) => check(`t${index}`, 'failure'));
  const [reason] = summarizeChecks([...runs, ...runs], TEXTS.ko).reasons;
  expect(reason).toMatch(/`t9` 외 2개\)$/);
});

const run = { name: 'CI', event: 'pull_request', head_repository: { full_name: 'o/r' } };
test.each([
  ['설정에 적은 CI', run, 'ci'],
  ['push로 실행한 CI도 배포가 아니다', { ...run, event: 'push' }, 'ci'],
  ['fork의 CI', { ...run, head_repository: { full_name: 'x/r' } }, undefined],
  ['지워진 fork의 CI', { ...run, head_repository: null }, undefined],
  ['배포', { ...run, name: 'CD', event: 'push' }, 'deploy'],
  ['배포 workflow의 PR 실행', { ...run, name: 'CD' }, undefined],
  ['설정에 적지 않은 workflow', { ...run, name: 'Lint', event: 'push' }, undefined],
])('%s', (_, input, kind) => {
  expect(workflowRunKind(input, { ci: ['CI'], deploy: ['CD'] }, 'o/r')).toBe(kind);
});
