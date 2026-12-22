import * as core from '@actions/core';
import { context } from '@actions/github';
import { calver } from './calver.ts';
import { findWarnings } from './checklist.ts';
import type { Commit } from './commits.ts';
import type { Config } from './config.ts';
import { commitsBetween, filesBetween, listTags, oldestDate } from './git.ts';
import { closedPulls, type Octokit } from './github.ts';
import { type PullRequest, pullsInRange, renderNotes } from './notes.ts';
import { botVersionIn, writeNotes } from './pr-body.ts';
import { latestTag, type Scheme } from './scheme.ts';
import { semver } from './semver.ts';
import { nextVersion, versionFromTitle } from './version.ts';

export interface Target {
  octokit: Octokit;
  config: Config;
  branches: { from?: string; to: string };
}

export const schemeOf = (config: Config): Scheme =>
  config.scheme === 'calver' ? calver(config.format) : semver(config.bump);

interface Changes {
  commits: Commit[];
  pulls: PullRequest[];
  warnings: string[];
}

async function changesBetween(
  { octokit, config, branches }: Target,
  from: string,
  to: string,
): Promise<Changes> {
  const commits = commitsBetween(from, to);
  if (commits.length === 0) throw new Error('릴리스할 변경이 없습니다.');
  return {
    commits,
    pulls: pullsInRange(await closedPulls(octokit, oldestDate(from, to)), commits, branches),
    warnings: findWarnings(config.checklist, filesBetween(from, to)),
  };
}

function notesFor(config: Config, changes: Changes, version: string, previous?: string): string {
  const { owner, repo } = context.repo;
  return renderNotes({
    style: config.notes,
    ...changes,
    ...(previous && {
      compareUrl: `${context.serverUrl}/${owner}/${repo}/compare/${previous}...${version}`,
    }),
  });
}

/** 릴리스 PR의 제목과 본문을 다음 버전과 노트로 채운다. */
export async function preview(target: Target, pullNumber: number): Promise<void> {
  const { octokit, config } = target;
  const scheme = schemeOf(config);
  const pull_number = pullNumber;
  // 이벤트가 생긴 뒤에 사람이 고쳤을 수 있어 최신 내용을 다시 읽는다.
  const { data: pull } = await octokit.rest.pulls.get({ ...context.repo, pull_number });
  const oldBody = pull.body ?? '';
  const botVersion = botVersionIn(oldBody);
  const requested = versionFromTitle(scheme, pull.title, botVersion);

  const tags = listTags();
  const previous = latestTag(scheme, tags);
  // HEAD 는 PR을 머지했을 때의 커밋이고, 첫 부모가 지금의 `to` 브랜치다.
  const changes = await changesBetween(target, previous ?? 'HEAD^1', 'HEAD');
  const version = nextVersion({
    scheme,
    tags,
    commits: changes.commits,
    now: new Date(),
    ...(requested && { requested }),
  });

  // 사람이 정한 버전은 봇이 쓴 것으로 적지 않는다. 적으면 다음 실행에서 계산한 값으로 덮어쓴다.
  const marker = requested ? (botVersion ?? 'none') : version;
  const body = writeNotes(oldBody, marker, notesFor(config, changes, version, previous));
  if (pull.title !== version || oldBody !== body) {
    await octokit.rest.pulls.update({ ...context.repo, pull_number, title: version, body });
  }
  core.info(`다음 버전: ${version}${requested ? ' (직접 지정)' : ''}, 이전 버전: ${previous ?? '없음'}`);
}
