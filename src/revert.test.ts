import { expect, test } from 'vitest';
import { calver } from './calver.ts';
import { isRevertOf, isUntouched, newerVersion, revertBody } from './revert.ts';
import { semver } from './semver.ts';
import { TEXTS } from './texts.ts';

const body = (warnings: string[] = []) =>
  revertBody({ repo: 'o/r', pullNumber: 12, version: 'v1.2.0', branches: { from: 'develop', to: 'main' }, warnings }, TEXTS.ko);

test('되돌리기 PR 본문에 DB를 되돌리지 않는다고 적는다', () => {
  expect(body()).toContain('DB는 되돌리지 않습니다');
  expect(body()).not.toContain('⚠️');
  expect(body(['DB 마이그레이션 포함'])).toContain('- ⚠️ DB 마이그레이션 포함');
});

test.each([
  ['봇이 쓴 본문', { body: body(), head: 'x', headRepo: 'o/r' }, true],
  ['GitHub 버튼으로 연 PR', { body: 'Reverts o/r#12', head: 'x', headRepo: 'o/r' }, true],
  ['본문을 지운 PR', { body: null, head: 'revert-12-develop', headRepo: 'o/r' }, true],
  ['다른 PR을 되돌림', { body: 'Reverts o/r#123', head: 'revert-123-develop', headRepo: 'o/r' }, false],
  ['되돌리기를 말로만 언급', { body: '이전에 Reverts o/r#12 를 했습니다', head: 'fix', headRepo: 'o/r' }, false],
  ['fork에서 온 PR', { body: 'Reverts o/r#12', head: 'revert-12-develop', headRepo: 'x/r' }, false],
])('같은 릴리스를 되돌리는 PR인지: %s', (_, pull, expected) => {
  expect(isRevertOf('o/r', 12, pull)).toBe(expected);
});

test.each([
  ['가장 높은 버전', semver(new Map()), ['v1.9.0', 'v1.10.0'], 'v1.10.0', undefined],
  ['더 높은 버전이 있음', semver(new Map()), ['v1.10.0', 'v1.9.0'], 'v1.9.0', 'v1.10.0'],
  ['다른 방식의 태그는 무시', semver(new Map()), ['v20261222.1', 'v1.9.0', 'latest'], 'v1.9.0', undefined],
  ['calver', calver('YYYYMMDD.N'), ['v20261222.9', 'v20261222.10'], 'v20261222.9', 'v20261222.10'],
])('확인한 버전보다 높은 버전: %s', (_, scheme, tags, version, expected) => {
  expect(newerVersion(scheme, tags, version)).toBe(expected);
});

test('릴리스 태그가 없으면 최신 버전을 모르므로 던진다', () => {
  expect(() => newerVersion(semver(new Map()), ['latest'], 'v1.0.0')).toThrow('최신 릴리스');
});

const BOT = 'github-actions[bot]';
const by = (author: string | null, committer: string | null) => ({
  author: author === null ? null : { login: author },
  committer: committer === null ? null : { login: committer },
});

test.each([
  ['GitHub가 봇 이름으로 만든 커밋', BOT, [by(BOT, 'web-flow')], true],
  ['봇이 직접 만든 커밋', BOT, [by(BOT, BOT)], true],
  ['사람이 커밋을 더 올림', BOT, [by(BOT, 'web-flow'), by('hamin', 'hamin')], false],
  ['사람이 봇의 커밋을 고쳐 올림', BOT, [by(BOT, 'hamin')], false],
  ['사람이 누른 Revert 버튼', BOT, [by('hamin', 'web-flow')], false],
  ['다른 봇', BOT, [by('other[bot]', 'web-flow')], false],
  ['계정을 알 수 없는 커밋', BOT, [by(null, null)], false],
  ['커밋이 없음', BOT, [], false],
  ['개인 토큰은 봇과 사람을 구분할 수 없음', 'hamin', [by('hamin', 'web-flow')], false],
])('되돌리기 브랜치에 봇의 커밋만 있는지: %s', (_, login, commits, expected) => {
  expect(isUntouched(login, commits)).toBe(expected);
});
