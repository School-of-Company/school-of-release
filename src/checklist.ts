import { matchesGlob } from 'node:path';
import type { Commit } from './commits.ts';
import type { Config } from './config.ts';
import { muteMentions } from './notes.ts';

const MAX_COMMITS = 10;

/** 바뀐 파일과 경로 패턴이 맞는 항목의 문구. 파일이 여러 개 맞아도 한 번만 나온다. */
export const findWarnings = (checklist: Config['checklist'], files: string[]): string[] =>
  checklist
    .filter(({ paths }) => files.some((file) => paths.some((pattern) => matchesGlob(file, pattern))))
    .map(({ note }) => note);

/** `to` 에 바로 넣고 `from` 으로 옮기지 않은 커밋을 알리는 문구. */
export function missingWarning(commits: Commit[], { from, to }: { from: string; to: string }): string[] {
  if (commits.length === 0) return [];
  const rest = commits.length - MAX_COMMITS;
  return [
    [
      `\`${from}\`에 없는 \`${to}\` 커밋이 ${commits.length}개 있습니다. \`${to}\`을(를) \`${from}\`에 머지하세요.`,
      ...commits.slice(0, MAX_COMMITS).map(({ sha, subject }) => `  - ${sha.slice(0, 7)} ${muteMentions(subject)}`),
      ...(rest > 0 ? [`  - 외 ${rest}개`] : []),
    ].join('\n'),
  ];
}
