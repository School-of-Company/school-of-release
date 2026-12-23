import * as core from '@actions/core';
import { context } from '@actions/github';
import type { Octokit } from './github.ts';
import type { Texts } from './texts.ts';

/** 릴리스에 포함된 PR에 버전을 댓글로 남긴다. 댓글 때문에 릴리스가 실패로 보이지 않도록 던지지 않는다. */
export async function commentOnPulls(
  octokit: Octokit,
  { version, url, pulls }: { version: string; url: string; pulls: number[] },
  t: Texts,
): Promise<void> {
  const marker = `<!-- school-of-release:comment ${version} -->`;
  const body = `${t.pull.comment(version, url)}\n\n${marker}`;
  // GitHub 는 댓글을 한꺼번에 많이 달면 막으므로 하나씩 단다.
  for (const number of pulls) {
    const issue = { ...context.repo, issue_number: number };
    try {
      const comments = await octokit.paginate(octokit.rest.issues.listComments, { ...issue, per_page: 100 });
      if (comments.some((comment) => comment.body?.includes(marker))) continue;
      await octokit.rest.issues.createComment({ ...issue, body });
    } catch (error) {
      core.warning(`#${number}에 버전 댓글을 남기지 못했습니다: ${(error as Error).message}`);
    }
  }
}
