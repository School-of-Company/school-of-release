import { context, getOctokit } from '@actions/github';
import type { PullRequest } from './notes.ts';
import type { Texts } from './texts.ts';

export type Octokit = ReturnType<typeof getOctokit>;

/** 기본 토큰으로 PR을 여는 것을 GitHub 가 거부한 오류인지. */
export const isPullRefused = (error: unknown): boolean =>
  (error as Error).message.includes('GitHub Actions is not permitted to create or approve pull requests');

/** PR 열기가 거부된 오류면 원문 뒤에 해결 방법을 붙인다. */
export const explainRefusal = (error: Error, { errors }: Texts): Error =>
  isPullRefused(error) ? new Error(`${error.message}\n${errors.notPermitted}`, { cause: error }) : error;

/** `since` 이후에 바뀐 닫힌 PR. PR은 머지된 뒤에만 범위에 들어오므로 그보다 오래된 것은 볼 필요가 없다. */
export async function closedPulls(octokit: Octokit, since: Date): Promise<PullRequest[]> {
  const pulls: PullRequest[] = [];
  const pages = octokit.paginate.iterator(octokit.rest.pulls.list, {
    ...context.repo,
    state: 'closed',
    sort: 'updated',
    direction: 'desc',
    per_page: 100,
  });
  for await (const { data } of pages) {
    for (const pull of data) {
      if (new Date(pull.updated_at) < since) return pulls;
      pulls.push({
        number: pull.number,
        title: pull.title,
        author: pull.user?.login ?? 'ghost',
        mergeSha: pull.merged_at ? pull.merge_commit_sha : null,
        head: pull.head.ref,
        base: pull.base.ref,
      });
    }
  }
  return pulls;
}

/** Release를 만들고 주소를 돌려준다. 태그는 GitHub 가 Release와 함께 만들어 태그만 남지 않는다. */
export async function ensureRelease(
  octokit: Octokit,
  { version, sha, notes, exists }: { version: string; sha: string; notes: string; exists: boolean },
): Promise<string> {
  if (exists) {
    try {
      const { data } = await octokit.rest.repos.getReleaseByTag({ ...context.repo, tag: version });
      return data.html_url;
    } catch (error) {
      if ((error as { status?: number }).status !== 404) throw error;
    }
  }
  const { data } = await octokit.rest.repos.createRelease({
    ...context.repo,
    tag_name: version,
    target_commitish: sha,
    name: version,
    body: notes,
  });
  return data.html_url;
}
