import * as core from '@actions/core';
import { context } from '@actions/github';
import { findWarnings } from './checklist.ts';
import { filesBetween, listTags } from './git.ts';
import { schemeOf, type Target } from './release.ts';
import { latestTag, type Scheme } from './scheme.ts';

export function revertBody({ repo, pullNumber, version, branches, warnings }: {
  repo: string;
  pullNumber: number;
  version: string;
  branches: Target['branches'];
  warnings: string[];
}): string {
  const { from, to } = branches;
  return [
    // GitHub 의 Revert 버튼이 쓰는 문구와 같다. 이미 연 PR을 찾을 때도 쓴다.
    `Reverts ${repo}#${pullNumber}`,
    `\`${version}\` 배포 후 상태 확인에 실패해 이 릴리스를 되돌리는 PR입니다. 자동으로 머지하거나 배포하지 않습니다.`,
    [...warnings.map((note) => `- ⚠️ ${note}`), '- DB는 되돌리지 않습니다. 이전 코드가 지금 DB와 맞는지 확인하세요.'].join('\n'),
    [
      '**머지한 뒤**',
      `- 이 PR을 머지해도 새 버전은 생기지 않습니다. 버전이 필요하면 Actions에서 \`${to}\`을(를) 골라 릴리스하세요.`,
      `- \`${from}\`을(를) 다시 머지해도 되돌린 변경은 돌아오지 않습니다. 고친 뒤 \`${to}\`을(를) \`${from}\`에 머지하고, \`${from}\`에서 이 되돌리기를 다시 되돌리세요.`,
    ].join('\n'),
  ].join('\n\n');
}

/** 닫혔거나 사람이 연 것도 찾는다. fork 의 PR은 누구나 같은 문구로 열 수 있어 뺀다. */
export const isRevertOf = (
  repo: string,
  pullNumber: number,
  pull: { body: string | null; head: string; headRepo: string | undefined },
): boolean =>
  pull.headRepo === repo &&
  (pull.head.startsWith(`revert-${pullNumber}-`) ||
    (pull.body ?? '').split(/\r?\n/).some((line) => line.trim() === `Reverts ${repo}#${pullNumber}`));

/** `version` 보다 높은 버전 중 가장 높은 것. 있으면 상태 확인 실패가 `version` 의 문제인지 알 수 없다. */
export function newerVersion(scheme: Scheme, tags: string[], version: string): string | undefined {
  const latest = latestTag(scheme, tags);
  if (!latest) throw new Error('GitHub에서 최신 릴리스를 찾지 못했습니다.');
  return scheme.compare(latest, version) > 0 ? latest : undefined;
}

/** 받아 온 이력은 상태를 확인하는 동안 낡으므로 GitHub 에서 지금의 태그를 읽는다. */
export async function findNewer({ octokit, config }: Target, version: string): Promise<string | undefined> {
  const tags = await octokit.paginate(octokit.rest.repos.listTags, { ...context.repo, per_page: 100 });
  return newerVersion(schemeOf(config), tags.map(({ name }) => name), version);
}

/** 릴리스 PR을 되돌리는 PR의 주소. 이미 있으면 새로 열지 않는다. 열 수 없으면 이유를 던진다. */
export async function openRevert({ octokit, config, branches }: Target, version: string, sha: string): Promise<string> {
  const { data: pulls } = await octokit.rest.repos.listPullRequestsAssociatedWithCommit({
    ...context.repo,
    commit_sha: sha,
  });
  const release = pulls.find(
    ({ head, base, merge_commit_sha }) =>
      head.ref === branches.from && base.ref === branches.to && merge_commit_sha === sha,
  );
  if (!release?.merged_at) throw new Error('버튼으로 한 릴리스라 되돌릴 릴리스 PR이 없습니다.');

  const repo = `${context.repo.owner}/${context.repo.repo}`;
  const pages = octokit.paginate.iterator(octokit.rest.pulls.list, {
    ...context.repo,
    state: 'all',
    base: branches.to,
    sort: 'created',
    direction: 'desc',
    per_page: 100,
  });
  search: for await (const { data } of pages) {
    for (const { body, head, html_url, created_at } of data) {
      // 되돌리는 PR은 릴리스 PR을 머지한 뒤에만 생긴다.
      if (created_at < release.merged_at) break search;
      if (isRevertOf(repo, release.number, { body, head: head.ref, headRepo: head.repo?.full_name })) {
        core.info(`이미 되돌리기 PR이 있어 새로 열지 않습니다: ${html_url}`);
        return html_url;
      }
    }
  }

  const previous = latestTag(schemeOf(config), listTags(), version);
  const { revertPullRequest } = await octokit.graphql<{ revertPullRequest: { revertPullRequest: { url: string } } }>(
    `mutation ($input: RevertPullRequestInput!) {
      revertPullRequest(input: $input) { revertPullRequest { url } }
    }`,
    {
      input: {
        pullRequestId: release.node_id,
        title: `[global] ${version} 되돌리기`,
        body: revertBody({
          repo,
          pullNumber: release.number,
          version,
          branches,
          warnings: findWarnings(config.checklist, filesBetween(previous ?? `${sha}^1`, sha)),
        }),
      },
    },
  );
  const { url } = revertPullRequest.revertPullRequest;
  core.info(`되돌리기 PR: ${url}`);
  return url;
}
