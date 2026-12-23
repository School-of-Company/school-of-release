import * as core from '@actions/core';
import { context } from '@actions/github';
import type { Config } from './config.ts';
import { targetName } from './discord.ts';
import { commitsBetween, listTags, oldestDate } from './git.ts';
import { closedPulls } from './github.ts';
import { pullsInRange } from './notes.ts';
import { openedPull, schemeOf, type Target } from './release.ts';
import { latestTag } from './scheme.ts';
import { TEXTS, type Texts } from './texts.ts';

const DAY = 24 * 60 * 60 * 1000;

interface Waiting {
  pulls: number;
  commits: number;
  /** 가장 오래된 커밋이 기다린 날수. */
  days: number;
}

/** 일정으로 실행할 때 할 일. 앞의 일이 릴리스 PR을 새로 열었으면 뒤의 알림은 필요 없다. */
export const scheduledTasks = ({ open, discord, remind }: Pick<Config, 'open' | 'discord' | 'remind'>) => [
  ...(open ? (['open'] as const) : []),
  ...(discord && remind ? (['remind'] as const) : []),
];

/** 적지 않은 기준은 보지 않는다. */
export const isDue = (
  { pulls = Infinity, days = Infinity }: NonNullable<Config['remind']>,
  waiting: Pick<Waiting, 'pulls' | 'days'>,
): boolean => waiting.pulls >= pulls || waiting.days >= days;

export function reminderMessage(repo: string, { pulls, commits, days }: Waiting, url: string, { discord: t }: Texts): string {
  // PR 없이 바로 올린 커밋만 있으면 "PR이 0개"라고 알리게 되므로 커밋 수로 대신한다.
  const waiting = pulls > 0 ? t.pulls(pulls) : t.commits(commits);
  return `${t.remind(targetName(repo), waiting, days)}\n${url}`;
}

/** 릴리스를 기다리는 변경이 기준을 넘으면 알릴 문구를 돌려준다. */
export async function findReminder(
  target: Target,
  limits: NonNullable<Config['remind']>,
): Promise<string | undefined> {
  const { octokit, config, branches } = target;
  const { from, to } = branches;
  const base = from ? to : latestTag(schemeOf(config), listTags());
  if (!base) {
    core.info('아직 릴리스한 버전이 없어 건너뜁니다.');
    return;
  }
  const head = from ?? to;
  const range = [from ? `origin/${base}` : base, `origin/${head}`] as const;
  // 머지 커밋만 있으면 기다리는 변경이 아니다.
  const commits = commitsBetween(...range);
  const changes = commits.filter(({ isMerge }) => !isMerge);
  if (changes.length === 0) {
    core.info('릴리스를 기다리는 변경이 없습니다.');
    return;
  }
  const oldest = oldestDate(...range, '--no-merges');
  // `to` 를 `from` 으로 되돌려 머지한 PR은 기다리는 변경이 아니라서 뺀다.
  const synced = from ? { from: to, to: from } : { to };
  const waiting = {
    pulls: pullsInRange(await closedPulls(octokit, oldest), commits, synced).length,
    commits: changes.length,
    days: Math.max(0, Math.floor((Date.now() - oldest.getTime()) / DAY)),
  };
  core.info(`릴리스를 기다리는 PR ${waiting.pulls}개, 커밋 ${waiting.commits}개, 가장 오래된 변경 ${waiting.days}일 전`);
  if (!isDue(limits, waiting)) {
    core.info('알림 기준보다 적어 알리지 않습니다.');
    return;
  }
  const { owner, repo } = context.repo;
  const opened = await openedPull(target);
  const url = opened?.html_url ?? `${context.serverUrl}/${owner}/${repo}/compare/${base}...${head}`;
  return reminderMessage(repo, waiting, url, TEXTS[config.language]);
}
