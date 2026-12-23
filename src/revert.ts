import * as core from '@actions/core';
import { context } from '@actions/github';
import { findWarnings } from './checklist.ts';
import { filesBetween, listTags } from './git.ts';
import { explainRefusal, isPullRefused } from './github.ts';
import { schemeOf, type Target } from './release.ts';
import { latestTag, type Scheme } from './scheme.ts';
import { TEXTS, type Texts } from './texts.ts';

interface RevertInput {
  repo: string;
  pullNumber: number;
  version: string;
  branches: Target['branches'];
  warnings: string[];
}

export function revertBody(
  { repo, pullNumber, version, branches, warnings }: RevertInput,
  { revert: t }: Texts,
): string {
  const { from, to } = branches;
  return [
    // GitHub 의 Revert 버튼이 쓰는 문구와 같다. 이미 연 PR을 찾을 때도 쓴다.
    `Reverts ${repo}#${pullNumber}`,
    t.reason(version),
    [...warnings.map((note) => `- ⚠️ ${note}`), `- ${t.database}`].join('\n'),
    [`**${t.afterMerge}**`, `- ${t.noVersion(to)}`, `- ${t.restore(from, to)}`].join('\n'),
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

type Account = { login?: string } | null;

/**
 * 봇의 커밋만 있는 브랜치인지. 사람이 고친 커밋은 작성자가 봇이어도 커미터가 사람이다.
 * `web-flow` 는 GitHub 가 대신 만든 커밋의 커미터다.
 */
export const isUntouched = (login: string, commits: { author: Account; committer: Account }[]): boolean =>
  login.endsWith('[bot]') &&
  commits.length > 0 &&
  commits.every(({ author, committer }) => author?.login === login && [login, 'web-flow'].includes(committer?.login ?? ''));

const listBranches = async (octokit: Target['octokit'], prefix: string) =>
  octokit.paginate(octokit.rest.git.listMatchingRefs, { ...context.repo, ref: `heads/${prefix}`, per_page: 100 });

/**
 * GitHub 는 PR을 거부해도 먼저 만든 브랜치를 남긴다. 이번 실행이 만든 것이 확실할 때만 지운다.
 * 원래 오류를 가리지 않도록 던지지 않는다.
 */
async function cleanBranch(
  { octokit, branches }: Target,
  { prefix, before, repositoryId, error }: { prefix: string; before: string[] | undefined; repositoryId: string; error: Error },
): Promise<void> {
  let names = `${prefix}*`;
  try {
    const created = (await listBranches(octokit, prefix)).filter(({ ref }) => !before?.includes(ref));
    const [branch] = created;
    if (!branch) return;
    names = created.map(({ ref }) => ref.replace('refs/heads/', '')).join('`, `');
    // 다른 오류는 PR이 열렸는지 알 수 없고, 둘 이상이면 어느 것을 만들었는지 알 수 없다.
    if (before && created.length === 1 && isPullRefused(error)) {
      const { viewer } = await octokit.graphql<{ viewer: { login: string } }>('{ viewer { login } }');
      const { data } = await octokit.rest.repos.compareCommitsWithBasehead({
        ...context.repo,
        basehead: `${branches.to}...${branch.object.sha}`,
      });
      if (data.total_commits === data.commits.length && isUntouched(viewer.login, data.commits)) {
        // 확인한 뒤에 누가 push했으면 `beforeOid` 가 달라 지워지지 않는다.
        await octokit.graphql(
          `mutation ($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }`,
          { input: { repositoryId, refUpdates: [{ name: branch.ref, beforeOid: branch.object.sha, afterOid: '0'.repeat(40) }] } },
        );
        return core.info(`거부된 되돌리기의 브랜치를 지웠습니다: \`${names}\``);
      }
    }
    core.warning(`이번 실행이 만든 브랜치인지 확실하지 않아 지우지 않았습니다. 필요 없으면 직접 지우세요: \`${names}\``);
  } catch (cause) {
    core.warning(`되돌리기 브랜치를 정리하지 못했습니다. 남아 있으면 직접 지우세요: \`${names}\` (${(cause as Error).message})`);
  }
}

/** 릴리스 PR을 되돌리는 PR의 주소. 이미 있으면 새로 열지 않는다. 열 수 없으면 이유를 던진다. */
export async function openRevert(target: Target, version: string, sha: string): Promise<string> {
  const { octokit, config, branches } = target;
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

  const texts = TEXTS[config.language];
  const previous = latestTag(schemeOf(config), listTags(), version);
  const prefix = `revert-${release.number}-`;
  // 읽지 못해도 PR은 연다. 거부되면 브랜치를 지우지 않고 로그에만 남긴다.
  const before = await listBranches(octokit, prefix).then(
    (refs) => refs.map(({ ref }) => ref),
    () => undefined,
  );
  const { revertPullRequest } = await octokit.graphql<{ revertPullRequest: { revertPullRequest: { url: string } } }>(
    `mutation ($input: RevertPullRequestInput!) {
      revertPullRequest(input: $input) { revertPullRequest { url } }
    }`,
    {
      input: {
        pullRequestId: release.node_id,
        title: texts.revert.title(version),
        body: revertBody(
          {
            repo,
            pullNumber: release.number,
            version,
            branches,
            warnings: findWarnings(config.checklist, filesBetween(previous ?? `${sha}^1`, sha)),
          },
          texts,
        ),
      },
    },
  ).catch(async (error: Error) => {
    await cleanBranch(target, { prefix, before, repositoryId: release.base.repo.node_id, error });
    throw explainRefusal(error, texts);
  });
  const { url } = revertPullRequest.revertPullRequest;
  core.info(`되돌리기 PR: ${url}`);
  return url;
}
