import { beforeEach, expect, test, vi } from 'vitest';
import { commentOnPulls } from './comment.ts';
import type { Octokit } from './github.ts';
import { TEXTS } from './texts.ts';

const warning = vi.hoisted(() => vi.fn());
vi.mock('@actions/core', () => ({ warning }));

const released = { version: 'v1.0.1', url: 'https://x/v1.0.1', pulls: [1, 2, 3] };

/** PR 번호별 댓글을 담는 가짜 GitHub. `blocked` 에는 댓글을 달 수 없다. */
function fake(comments: Record<number, string[]> = {}, blocked?: number) {
  const octokit = {
    paginate: async (_: unknown, { issue_number }: { issue_number: number }) =>
      (comments[issue_number] ?? []).map((body) => ({ body })),
    rest: {
      issues: {
        createComment: async ({ issue_number, body }: { issue_number: number; body: string }) => {
          if (issue_number === blocked) throw new Error('403');
          comments[issue_number] = [...(comments[issue_number] ?? []), body];
        },
      },
    },
  };
  return { octokit: octokit as unknown as Octokit, comments };
}

beforeEach(() => {
  vi.stubEnv('GITHUB_REPOSITORY', 'o/r');
  warning.mockClear();
});

test('PR마다 버전과 Release 주소를 남긴다', async () => {
  const { octokit, comments } = fake();
  await commentOnPulls(octokit, released, TEXTS.ko);
  expect(Object.keys(comments)).toEqual(['1', '2', '3']);
  expect(comments[1]?.[0]).toMatch(/^이 PR은 \[v1\.0\.1\]\(https:\/\/x\/v1\.0\.1\) 릴리스에 포함되었습니다\./);
});

test('다시 실행하면 빠진 댓글만 채운다', async () => {
  const { octokit, comments } = fake();
  await commentOnPulls(octokit, { ...released, pulls: [1] }, TEXTS.ko);
  await commentOnPulls(octokit, released, TEXTS.ko);
  expect(Object.values(comments).map(({ length }) => length)).toEqual([1, 1, 1]);
});

test('비슷한 다른 버전의 댓글은 같은 것으로 보지 않는다', async () => {
  const { octokit, comments } = fake();
  await commentOnPulls(octokit, { ...released, version: 'v1.0.10', pulls: [1] }, TEXTS.ko);
  await commentOnPulls(octokit, { ...released, pulls: [1] }, TEXTS.ko);
  expect(comments[1]).toHaveLength(2);
});

test('한 PR에서 실패해도 경고만 남기고 나머지에 단다', async () => {
  const { octokit, comments } = fake({}, 2);
  await commentOnPulls(octokit, released, TEXTS.ko);
  expect(Object.keys(comments)).toEqual(['1', '3']);
  expect(warning).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('#2'));
});
