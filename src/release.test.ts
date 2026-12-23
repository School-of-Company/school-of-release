import { beforeEach, expect, test, vi } from 'vitest';
import type { Config } from './config.ts';

const git = vi.hoisted(() => ({
  mergeCommit: vi.fn(),
  fileAt: vi.fn(),
  parentsOf: vi.fn(),
  commitsBetween: vi.fn(),
  commitsMissingFrom: vi.fn(),
  filesBetween: () => ['a'],
  listTags: () => ['v0.1.0'],
  oldestDate: () => new Date(0),
}));
const readChecks = vi.hoisted(() => vi.fn());
vi.mock('./git.ts', () => git);
vi.mock('./checks.ts', () => ({ readChecks }));
vi.mock('./github.ts', () => ({ closedPulls: async () => [] }));
vi.mock('@actions/core', () => ({ info: vi.fn() }));
vi.mock('@actions/github', () => ({ context: { repo: { owner: 'o', repo: 'r' }, serverUrl: 'https://gh' } }));

const { refresh } = await import('./release.ts');
const commit = (subject: string) => ({ sha: 'abcdef0', subject, body: '', isMerge: false });
const update = vi.fn();
const run = (head = 'develop의 최신') => {
  const get = async () => ({ data: { state: 'open', title: '릴리스', body: '', head: { ref: 'develop', sha: head } } });
  const octokit = { rest: { pulls: { get, update } } } as never;
  return refresh({ octokit, config: {} as Config, branches: { from: 'develop', to: 'main' } }, 2);
};

beforeEach(() => {
  vi.clearAllMocks();
  git.mergeCommit.mockReturnValue('새 머지');
  git.parentsOf.mockReturnValue(['main의 최신', 'develop의 최신']);
  git.fileAt.mockReturnValue('version: 1\nscheme: semver\nmigration: false\n');
  git.commitsBetween.mockReturnValue([commit('feat: 가')]);
  git.commitsMissingFrom.mockReturnValue([commit('fix: 긴급')]);
  readChecks.mockResolvedValue({ hasFailed: false, reasons: [] });
});

test('checkout한 커밋 대신 두 브랜치의 최신 커밋으로 경고, 노트, 설정, 체크 결과를 읽는다', async () => {
  await run();
  expect(git.mergeCommit).toHaveBeenCalledWith('origin/main', 'origin/develop');
  expect(git.commitsMissingFrom).toHaveBeenCalledWith('develop의 최신', 'main의 최신');
  expect(git.commitsBetween).toHaveBeenCalledWith('v0.1.0', '새 머지');
  expect(git.fileAt).toHaveBeenCalledWith('새 머지', '.github/school-of-release.yml');
  expect(readChecks.mock.calls[0]?.[0]).toBe('develop의 최신');
  expect(update.mock.calls[0]?.[0].body).toContain('fix: 긴급');
});

test('충돌하거나, 받은 뒤에 커밋이 추가됐거나, 이미 릴리스한 PR은 고치지 않는다', async () => {
  git.mergeCommit.mockReturnValueOnce(undefined);
  await run();
  await run('더 새로운 커밋');
  git.commitsBetween.mockReturnValue([]);
  await run();
  expect(update).not.toHaveBeenCalled();
});
