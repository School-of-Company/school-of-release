import { matchesGlob } from 'node:path';
import type { Commit } from './commits.ts';
import type { Config } from './config.ts';
import { isMigration } from './migration.ts';
import { muteMentions } from './notes.ts';
import type { Texts } from './texts.ts';

const MAX_COMMITS = 10;

/** 바뀐 파일과 경로 패턴이 맞는 항목의 문구. 파일이 여러 개 맞아도 한 번만 나온다. */
export const findWarnings = (checklist: Config['checklist'], files: string[]): string[] =>
  checklist
    .filter(({ paths }) => files.some((file) => paths.some((pattern) => matchesGlob(file, pattern))))
    .map(({ note }) => note);

/** 위험도에 세는 문구. 마이그레이션을 따로 경고했으면, 마이그레이션 파일하고만 맞는 항목은 같은 파일을 두 번 세지 않게 뺀다. */
export const countedWarnings = (checklist: Config['checklist'], files: string[], hasMigrationWarning: boolean) =>
  findWarnings(checklist, hasMigrationWarning ? files.filter((file) => !isMigration(file)) : files);

/** `to` 에 바로 넣고 `from` 으로 옮기지 않은 커밋을 알리는 문구. */
export function missingWarning(commits: Commit[], { from, to }: { from: string; to: string }, t: Texts): string[] {
  if (commits.length === 0) return [];
  const rest = commits.length - MAX_COMMITS;
  return [
    [
      t.missingCommits(from, to, commits.length),
      ...commits.slice(0, MAX_COMMITS).map(({ sha, subject }) => `  - ${sha.slice(0, 7)} ${muteMentions(subject)}`),
      ...(rest > 0 ? [`  - ${t.more(rest)}`] : []),
    ].join('\n'),
  ];
}
