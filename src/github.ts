import { context, getOctokit } from '@actions/github';
import type { PullRequest } from './notes.ts';

export type Octokit = ReturnType<typeof getOctokit>;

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
