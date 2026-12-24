import { expect, test } from 'vitest';
import { missingWarning } from './checklist.ts';
import { type CheckRun, summarizeChecks } from './checks.ts';
import { deployMessage, unhealthyMessage } from './discord.ts';
import { checkMigrations, migrationWarnings } from './migration.ts';
import { renderNotes } from './notes.ts';
import { reminderMessage } from './remind.ts';
import { isRevertOf, revertBody } from './revert.ts';
import { riskLine } from './risk.ts';
import { TEXTS } from './texts.ts';

const { en } = TEXTS;
const HANGUL = /\p{Script=Hangul}/u;

/** 문구를 모두 꺼낸다. 함수는 단수와 복수가 다를 수 있어 1과 2로 부른다. */
function render(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'function') return [1, 2].map((n) => value(...Array(value.length).fill(n)));
  return Object.values(value as object).flatMap(render);
}

test('영어 문구에 한글이 없다', () => {
  const texts = render(en);
  expect(texts.length).toBeGreaterThan(50);
  expect(texts.filter((text) => HANGUL.test(text))).toEqual([]);
  // 검사가 한글을 실제로 찾는지 확인한다.
  expect(render(TEXTS.ko).every((text) => HANGUL.test(text))).toBe(true);
});

const commit = (subject: string) => ({ sha: 'abcdef1234', subject, body: '', isMerge: false });
const pull = (number: number) => ({ number, title: 'Fix login', author: 'hamin', mergeSha: 'm', head: 'a', base: 'b' });
const notes = (input: Partial<Parameters<typeof renderNotes>[0]>) =>
  renderNotes({ style: 'type', pulls: [], commits: [], warnings: [], ...input }, en);

test('영어 릴리스 노트', () => {
  const commits = ['docs: d', 'refactor: c', 'fix(user): b', 'feat!: a'].map(commit);
  expect(notes({ commits, compareUrl: 'https://x' })).toBe(
    '## Breaking changes\n- a\n\n## Bug fixes\n- user: b\n\n## Internal improvements\n- c\n\n## Other\n- d\n\n' +
      '[Compare with the previous version](https://x)',
  );
  expect(notes({ style: 'scope', pulls: [pull(1)] })).toBe('## Other\n- Fix login (#1)');
  expect(notes({ style: 'summary', pulls: [pull(1)] })).toBe('Merges the changes from #1 into the default branch.');
  expect(notes({ style: 'summary', pulls: [pull(1), pull(3)] })).toContain('from #1 to #3 into');
  expect(notes({ style: 'list', pulls: [{ ...pull(1), title: 'a'.repeat(60_000) }] })).toMatch(/\(Shortened[^)]*\)$/);
  expect(notes({})).toBe('No changes were found.');
});

const check = (name: string, conclusion: string | null): CheckRun => ({
  name, status: conclusion ? 'completed' : 'queued', conclusion, app: null, check_suite: null,
});

test('영어 위험도는 수에 맞춰 단수와 복수를 쓴다', () => {
  const risk = (overrides = {}) =>
    riskLine(
      { commits: [], fileCount: 1, checklist: [], isNotRaised: false, hasMissing: false, checks: undefined, hasChangedMigration: false, hasRiskyMigration: false, ...overrides },
      en,
    );
  expect(risk()).toBe('🟢 **Nothing unusual found**: no changes matched the items that were checked');
  expect(risk({ commits: Array(50).fill(commit('a')) })).toBe('🟡 **Check before you release**: large change (50 commits, 1 file)');
  expect(risk({ commits: [commit('a')], fileCount: 100, hasMissing: true })).toBe(
    '🔴 **Release with caution**: hotfixes not merged back, large change (1 commit, 100 files)',
  );
  expect(summarizeChecks([check('a', 'failure'), check('b', 'failure'), check('c', null)], en).reasons).toEqual([
    'failed checks (`a`, `b`)',
    'unfinished check (`c`)',
  ]);
  const many = Array.from({ length: 12 }, (_, index) => check(`t${index}`, 'cancelled'));
  expect(summarizeChecks(many, en).reasons[0]).toMatch(/^interrupted checks \(.*`t9` and 2 more\)$/);
});

test('영어 경고', () => {
  const missing = (count: number) => missingWarning(Array(count).fill(commit('a')), { from: 'develop', to: 'main' }, en)[0];
  expect(missing(1)).toBe('`main` has 1 commit that is not in `develop`. Merge `main` into `develop`.\n  - abcdef1 a');
  expect(missing(12)).toMatch(/^`main` has 12 commits that are not in `develop`\.[\s\S]*\n {2}- and 2 more$/);

  const file = (name: string, sql: string) => ({ path: `db/migration/${name}`, sql });
  const { changed, risky } = checkMigrations(
    [{ before: file('V1__a.sql', '') }, { after: file('V2__b.sql', 'DROP TABLE a; ALTER TABLE b DROP c;') }],
    en,
  );
  expect(changed).toEqual(['`db/migration/V1__a.sql`: deleted']);
  expect(risky).toEqual(['`db/migration/V2__b.sql`: table dropped, column dropped']);
  const [one = '', two = ''] = migrationWarnings({ changed, risky: [...risky, ...risky] }, en);
  expect(one).toMatch(/^1 already deployed migration file was changed\./);
  expect(two).toMatch(/^2 new migration files have changes that/);
});

test('영어 되돌리기 PR도 DB를 되돌리지 않는다고 적고, 언어를 바꿔도 찾는다', () => {
  for (const texts of Object.values(TEXTS)) {
    const body = revertBody(
      { repo: 'o/r', pullNumber: 12, version: 'v1.2.0', branches: { from: 'develop', to: 'main' }, warnings: [] },
      texts,
    );
    expect(isRevertOf('o/r', 12, { body, head: 'x', headRepo: 'o/r' })).toBe(true);
    if (texts === en) expect(body).toContain('- The DB is not reverted.');
  }
});

test('영어 Discord 메시지', () => {
  const deploy = (conclusion: string) => deployMessage('server', 'v1', { name: 'CD', conclusion, html_url: 'https://x' }, en);
  expect(deploy('success')).toBe('✅ Deployment succeeded: **server** `v1` (CD)\nhttps://x');
  expect(deploy('cancelled')).toMatch(/^⚪ Deployment cancelled:/);
  expect(deploy('timed_out')).toMatch(/^❌ Deployment failed:/);
  expect(unhealthyMessage('server', 'v1', 'https://run', {}, en)).toBe(
    '🚨 Health check failed after deployment: **server** `v1`\nCould not open a revert PR. You must revert the release yourself.\nhttps://run',
  );
  expect(unhealthyMessage('server', 'v1', 'https://run', { newer: 'v2' }, en)).toContain('no revert PR was opened');
  expect(reminderMessage('server', { pulls: 1, commits: 3, days: 1 }, 'https://x', en)).toBe(
    '⏰ **server** has 1 PR waiting to be released. The oldest change is 1 day old.\nhttps://x',
  );
  expect(reminderMessage('server', { pulls: 0, commits: 3, days: 9 }, 'https://x', en)).toContain('3 commits waiting');
});
