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
  tagsAt: vi.fn(),
  isMergeCommit: vi.fn(),
  oldestDate: () => new Date(0),
}));
const readChecks = vi.hoisted(() => vi.fn());
const ensureRelease = vi.hoisted(() => vi.fn());
vi.mock('./git.ts', () => git);
vi.mock('./checks.ts', () => ({ readChecks }));
vi.mock('./github.ts', () => ({ closedPulls: async () => [], ensureRelease }));
vi.mock('@actions/core', () => ({ info: vi.fn(), warning: vi.fn() }));
vi.mock('@actions/github', () => ({ context: { repo: { owner: 'o', repo: 'r' }, serverUrl: 'https://gh' } }));

const { publish, refresh } = await import('./release.ts');
const commit = (subject: string) => ({ sha: 'abcdef0', subject, body: '', isMerge: false });
const update = vi.fn();
const run = (head = 'develop의 최신', title = '릴리스') => {
  const get = async () => ({ data: { state: 'open', title, body: '', head: { ref: 'develop', sha: head } } });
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
  git.tagsAt.mockReturnValue([]);
  git.isMergeCommit.mockReturnValue(true);
  ensureRelease.mockResolvedValue('https://release');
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

const CONFIG = 'version: 1\nscheme: semver\nfile: app.json\nmigration: false\n';
const useFile = (version: string) =>
  git.fileAt.mockImplementation((_, path) => (path === 'app.json' ? JSON.stringify({ expo: { version } }) : CONFIG));

test('릴리스 PR의 버전은 커밋이나 제목 대신 머지한 파일에서 읽는다', async () => {
  useFile('0.1.5');
  await run(undefined, 'v9.0.0');
  expect(git.fileAt).toHaveBeenCalledWith('새 머지', 'app.json');
  expect(update.mock.calls[0]?.[0]).toMatchObject({ title: 'v0.1.5', body: expect.stringContaining('start v0.1.5 -->') });
});

test.each(['0.1.0', '0.0.9'])('파일의 버전 %s를 올리지 않았으면 제목에 버전을 쓰지 않고 경고한다', async (version) => {
  useFile(version);
  await run(undefined, `v${version}`);
  const { title, body } = update.mock.calls[0]?.[0] ?? {};
  expect(title).toBe('develop → main 릴리스');
  expect(body).toMatch(/🔴.*올리지 않은 버전.*\n\n- ⚠️ `app\.json`/);
  expect(body).not.toContain('/compare/');
});

const publishFile = (source: Parameters<typeof publish>[2], title = '릴리스') => {
  const get = async () => ({ data: { number: 2, title, body: '', head: { sha: 'develop의 최신' } } });
  const octokit = { rest: { pulls: { get, update } } } as never;
  const config = { scheme: 'semver', bump: new Map(), file: 'app.json', language: 'ko', checklist: [] } as unknown as Config;
  return publish({ octokit, config, branches: { from: 'develop', to: 'main' } }, '릴리스 커밋', source);
};

test('squash로 머지해도 릴리스한 커밋의 파일로 발행한다', async () => {
  useFile('0.1.5');
  git.isMergeCommit.mockReturnValue(false);
  expect((await publishFile({ pullNumber: 2 }, 'v9.0.0')).version).toBe('v0.1.5');
  expect(git.fileAt).toHaveBeenCalledWith('릴리스 커밋', 'app.json');
});

test('파일의 버전을 올리지 않았거나, 읽지 못하거나, 버튼에 적은 버전과 다르면 발행하지 않는다', async () => {
  useFile('0.1.0');
  await expect(publishFile({ pullNumber: 2 }, 'v9.0.0')).rejects.toThrow('높지 않아');
  useFile('0.1.5');
  await expect(publishFile({ requested: 'v0.2.0' })).rejects.toThrow('다릅니다');
  git.fileAt.mockImplementation(() => {
    throw new Error('fatal');
  });
  await expect(publishFile({ pullNumber: 2 })).rejects.toThrow('`app.json` 파일을 읽지 못했습니다');
  expect(ensureRelease).not.toHaveBeenCalled();
});

test('이미 릴리스한 커밋은 파일의 버전과 상관없이 그대로 끝난다', async () => {
  useFile('0.0.9');
  git.tagsAt.mockReturnValue(['v0.1.0']);
  expect((await publishFile({ pullNumber: 2 }, 'v9.0.0')).version).toBe('v0.1.0');
});
