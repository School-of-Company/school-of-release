import { isDeepStrictEqual } from 'node:util';
import * as core from '@actions/core';
import { context } from '@actions/github';
import { calver } from './calver.ts';
import { countedWarnings, findWarnings, missingWarning } from './checklist.ts';
import { readChecks } from './checks.ts';
import type { Commit } from './commits.ts';
import { CONFIG_PATH, type Config, parseConfig } from './config.ts';
import {
  commitsBetween,
  commitsMissingFrom,
  fileAt,
  filesBetween,
  isMergeCommit,
  listTags,
  mergeCommit,
  migrationChanges,
  oldestDate,
  parentsOf,
  tagsAt,
} from './git.ts';
import { closedPulls, ensureRelease, explainRefusal, type Octokit } from './github.ts';
import { checkMigrations, migrationWarnings } from './migration.ts';
import { type PullRequest, pullsInRange, renderNotes } from './notes.ts';
import { botVersionIn, writeNotes } from './pr-body.ts';
import { riskLine } from './risk.ts';
import { latestTag, type Scheme } from './scheme.ts';
import { semver } from './semver.ts';
import { TEXTS } from './texts.ts';
import { nextVersion, versionFromFile, versionFromTitle } from './version.ts';

export interface Target {
  octokit: Octokit;
  config: Config;
  branches: { from?: string; to: string };
}

export const schemeOf = (config: Config): Scheme =>
  config.scheme === 'calver' ? calver(config.format) : semver(config.bump);

/** 설정의 `file` 에 적힌 버전. 작업 폴더가 아니라 릴리스할 커밋에서 읽는다. `file` 이 없으면 비운다. */
function fileVersionAt({ config }: Target, sha: string): { file: string; version: string } | undefined {
  const { file } = config;
  if (!file) return;
  const texts = TEXTS[config.language];
  let text: string;
  try {
    text = fileAt(sha, file);
  } catch (cause) {
    throw new Error(texts.errors.fileUnreadable(file), { cause });
  }
  return { file, version: versionFromFile(schemeOf(config), text, file, texts) };
}

interface Changes {
  commits: Commit[];
  pulls: PullRequest[];
  warnings: string[];
  files: string[];
  risk?: string;
}

async function changesBetween(
  { octokit, config, branches }: Target,
  from: string,
  to: string,
): Promise<Changes> {
  const commits = commitsBetween(from, to);
  if (commits.length === 0) throw new Error(TEXTS[config.language].errors.noChanges);
  const files = filesBetween(from, to);
  return {
    commits,
    pulls: pullsInRange(await closedPulls(octokit, oldestDate(from, to)), commits, branches),
    warnings: findWarnings(config.checklist, files),
    files,
  };
}

function notesFor(config: Config, changes: Changes, version?: string, previous?: string): string {
  const { owner, repo } = context.repo;
  const compareUrl = version && previous && `${context.serverUrl}/${owner}/${repo}/compare/${previous}...${version}`;
  return renderNotes({ style: config.notes, ...changes, ...(compareUrl && { compareUrl }) }, TEXTS[config.language]);
}

/** 이미 열린 릴리스 PR. */
export async function openedPull({ octokit, branches: { from, to } }: Target) {
  if (!from) return;
  const { data } = await octokit.rest.pulls.list({
    ...context.repo,
    state: 'open',
    head: `${context.repo.owner}:${from}`,
    base: to,
  });
  return data[0];
}

/** `from` 에서 `to` 로 가는 릴리스 PR을 연다. 제목과 노트는 PR이 열리면서 시작되는 미리보기가 채운다. */
export async function openPull(target: Target): Promise<string | undefined> {
  const { octokit, config, branches } = target;
  const { from, to } = branches;
  const texts = TEXTS[config.language];
  if (!from) throw new Error(texts.errors.noFrom);
  const opened = await openedPull(target);
  if (opened) {
    core.info(`이미 열린 릴리스 PR이 있어 건너뜁니다: ${opened.html_url}`);
    return;
  }
  if (commitsBetween(`origin/${to}`, `origin/${from}`).length === 0) {
    core.info('릴리스할 변경이 없어 건너뜁니다.');
    return;
  }
  const { data: pull } = await octokit.rest.pulls
    .create({ ...context.repo, head: from, base: to, title: texts.pull.title(from, to) })
    .catch((error: Error) => {
      throw explainRefusal(error, texts);
    });
  core.info(`릴리스 PR: ${pull.html_url}`);
  return pull.html_url;
}

/**
 * 두 브랜치의 최신 커밋으로 릴리스 PR을 다시 확인한다.
 * PR 이벤트가 받는 머지 커밋은 `to` 가 바뀌어도 그대로일 수 있어 직접 만들고, 설정도 거기서 읽는다.
 */
export async function refresh(target: Target, pullNumber: number): Promise<void> {
  const { from, to } = target.branches;
  const merge = mergeCommit(`origin/${to}`, `origin/${from}`);
  if (!merge) return core.info('릴리스 PR에 충돌이 있어 건너뜁니다.');
  await preview({ ...target, config: parseConfig(fileAt(merge, CONFIG_PATH)) }, pullNumber, merge);
}

/** 릴리스 PR의 제목과 본문을 다음 버전과 노트로 채운다. `merge` 는 PR을 머지했을 때의 커밋이다. */
async function preview(target: Target, pullNumber: number, merge: string): Promise<void> {
  const { octokit, config, branches } = target;
  const scheme = schemeOf(config);
  const texts = TEXTS[config.language];
  const pull_number = pullNumber;
  const [base = '', head = ''] = parentsOf(merge);
  // 이벤트가 생긴 뒤에 사람이 고쳤을 수 있어 최신 내용을 다시 읽는다.
  const { data: pull } = await octokit.rest.pulls.get({ ...context.repo, pull_number });
  // 머지한 뒤에 실행되면 이미 릴리스한 PR을 다음 버전으로 바꾸게 된다.
  if (pull.state === 'closed') return core.info('이미 닫힌 PR이라 건너뜁니다.');
  // 새 커밋의 이벤트가 따로 온다. 체크 결과와 노트가 다른 커밋을 보지 않게 한다.
  if (pull.head.sha !== head) return core.info('릴리스 PR의 최신 커밋이 아니라 건너뜁니다.');
  if (commitsBetween(base, head).length === 0) return core.info('이미 머지한 PR이라 건너뜁니다.');
  const oldBody = pull.body ?? '';
  const botVersion = botVersionIn(oldBody);
  const inFile = fileVersionAt(target, merge);
  // 파일에서 읽으면 제목에 적은 버전은 쓰지 않는다.
  const requested = inFile ? undefined : versionFromTitle(scheme, pull.title, texts, botVersion);

  const tags = listTags();
  const previous = latestTag(scheme, tags);
  const since = previous ?? base;
  const notRaised =
    inFile && previous && scheme.compare(inFile.version, previous) <= 0
      ? [texts.notRaised(inFile.file, inFile.version, previous, pull.head.ref)]
      : [];
  const changes = await changesBetween(target, since, merge);
  // 아래는 머지하기 전에 볼 내용이라 PR에만 보여주고 Release 노트에는 남기지 않는다.
  const missing = config.hotfix
    ? missingWarning(commitsMissingFrom(head, base), { from: pull.head.ref, to: branches.to }, texts)
    : [];
  const migrations = checkMigrations(config.migration ? migrationChanges(since, merge) : [], texts);
  const migrationNotes = migrationWarnings(migrations, texts);
  // 체크 결과는 위험도에만 나온다.
  const currentChecks = async () => (config.risk && config.checks ? readChecks(head, texts) : undefined);
  const checks = await currentChecks();
  if (config.risk) {
    changes.risk = riskLine(
      {
        commits: changes.commits,
        fileCount: changes.files.length,
        checklist: countedWarnings(config.checklist, changes.files, migrationNotes.length > 0),
        isNotRaised: notRaised.length > 0,
        hasMissing: missing.length > 0,
        checks,
        hasChangedMigration: migrations.changed.length > 0,
        hasRiskyMigration: migrations.risky.length > 0,
      },
      texts,
    );
  }
  changes.warnings.unshift(...notRaised, ...missing, ...migrationNotes);
  const fixed = inFile?.version ?? requested;
  const version =
    notRaised.length > 0
      ? undefined
      : nextVersion({ scheme, tags, commits: changes.commits, now: new Date(), ...(fixed && { requested: fixed }) }, texts);
  // 릴리스하지 않을 버전을 제목에 남기지 않는다.
  const title = version ?? texts.pull.title(pull.head.ref, branches.to);

  // 사람이 정한 버전은 봇이 쓴 것으로 적지 않는다. 적으면 다음 실행에서 계산한 값으로 덮어쓴다.
  const marker = (requested ? botVersion : version) ?? 'none';
  const body = writeNotes(oldBody, marker, notesFor(config, changes, version, previous));
  if (pull.title !== title || oldBody !== body) {
    await octokit.rest.pulls.update({ ...context.repo, pull_number, title, body });
    // 먼저 읽은 실행이 늦게 쓰면 낡은 결과가 남는다. 쓰는 동안 체크가 끝났으면 다시 쓴다.
    if (!isDeepStrictEqual(await currentChecks(), checks)) return preview(target, pullNumber, merge);
  }
  core.info(`다음 버전: ${version ?? '없음 (파일의 버전을 올리지 않음)'}${requested ? ' (직접 지정)' : ''}, 이전 버전: ${previous ?? '없음'}`);
}

export interface Released {
  repo: string;
  version: string;
  previous: string | null;
  url: string;
  commits: string[];
  pulls: number[];
  warnings: string[];
}

/** 머지된 릴리스 PR이거나, 버튼으로 실행하며 적은 버전이다. */
type Source = { pullNumber: number } | { requested?: string };

/**
 * `sha` 커밋에 태그와 Release를 만든다.
 * 같은 커밋에서 다시 실행하면 새 버전을 만들지 않고 빠진 것만 채운다.
 */
export async function publish(target: Target, sha: string, source: Source): Promise<Released> {
  const { octokit, config, branches } = target;
  const scheme = schemeOf(config);
  const texts = TEXTS[config.language];
  const pull =
    'pullNumber' in source
      ? (await octokit.rest.pulls.get({ ...context.repo, pull_number: source.pullNumber })).data
      : undefined;
  // 파일에서 읽으면 제목에 적은 버전은 쓰지 않는다.
  const requested = pull
    ? config.file
      ? undefined
      : versionFromTitle(scheme, pull.title, texts, botVersionIn(pull.body ?? ''))
    : (source as { requested?: string }).requested;

  const tags = listTags();
  const existing = latestTag(scheme, tagsAt(sha));
  if (existing && requested && requested !== existing) {
    throw new Error(texts.errors.released(existing, requested));
  }
  const previous = latestTag(scheme, tags, existing);
  // 이미 릴리스한 커밋은 파일을 다시 보지 않는다.
  const inFile = existing ? undefined : fileVersionAt(target, sha);
  if (inFile && requested && requested !== inFile.version) {
    throw new Error(texts.errors.fileMismatch(inFile.file, inFile.version, requested));
  }
  if (inFile && previous && scheme.compare(inFile.version, previous) <= 0) {
    throw new Error(texts.errors.fileNotRaised(inFile.file, inFile.version, previous));
  }

  let to = sha;
  if (pull && !isMergeCommit(sha)) {
    // squash나 rebase로 머지하면 `to` 브랜치에 원래 커밋이 없어 PR의 커밋에서 읽는다.
    to = pull.head.sha;
    core.warning(
      `릴리스 PR은 merge commit으로 머지해야 합니다. 다음 릴리스에 같은 변경이 또 나오지 않게 \`${branches.to}\`을(를) \`${branches.from}\`에 머지하세요.`,
    );
  }
  // 버튼으로 하는 첫 릴리스는 어디부터가 이번 변경인지 알 수 없다.
  const isFirstManual = !pull && !previous;
  const changes: Changes = isFirstManual
    ? { commits: [], pulls: [], warnings: [], files: [] }
    : await changesBetween(target, previous ?? `${sha}^1`, to);
  const fixed = inFile?.version ?? requested;
  const version =
    existing ??
    nextVersion({ scheme, tags, commits: changes.commits, now: new Date(), ...(fixed && { requested: fixed }) }, texts);
  const notes = isFirstManual ? texts.notes.first : notesFor(config, changes, version, previous);
  const url = await ensureRelease(octokit, { version, sha, notes, exists: existing !== undefined });
  core.info(`릴리스: ${version} ${url}`);

  if (pull) {
    try {
      await octokit.rest.pulls.update({
        ...context.repo,
        pull_number: pull.number,
        title: version,
        body: writeNotes(pull.body ?? '', version, notes),
      });
    } catch (error) {
      core.warning(`릴리스는 끝났지만 PR 제목과 본문을 고치지 못했습니다: ${(error as Error).message}`);
    }
  }

  return {
    repo: `${context.repo.owner}/${context.repo.repo}`,
    version,
    previous: previous ?? null,
    url,
    commits: changes.commits.map((commit) => commit.sha),
    pulls: changes.pulls.map(({ number }) => number),
    warnings: changes.warnings,
  };
}
