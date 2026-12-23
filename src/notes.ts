import { type Commit, parseChanges } from './commits.ts';
import type { NotesStyle } from './config.ts';

export interface PullRequest {
  number: number;
  title: string;
  author: string;
  mergeSha: string | null;
  head: string;
  base: string;
}

const TYPE_TITLES: [title: string, types: string[]][] = [
  ['새 기능', ['feat', 'add']],
  ['개선', ['update']],
  ['버그 수정', ['fix']],
  ['내부 개선', ['refactor', 'perf']],
];
export const BREAKING = '호환성이 깨지는 변경';
const OTHERS = '기타';
const MAX_LENGTH = 50_000;

/** 이번 범위에 머지된 PR을 번호순으로 고른다. `from` 에서 `to` 로 가는 릴리스 PR은 뺀다. */
export function pullsInRange(
  pulls: PullRequest[],
  commits: Commit[],
  branches: { from?: string; to: string },
): PullRequest[] {
  const shas = new Set(commits.map(({ sha }) => sha));
  return pulls
    .filter(({ mergeSha }) => mergeSha !== null && shas.has(mergeSha))
    .filter(({ head, base }) => !(head === branches.from && base === branches.to))
    .sort((a, b) => a.number - b.number);
}

/** `@Transactional` 같은 말이 같은 이름의 GitHub 사용자를 부르지 않게 한다. 코드 표시 안은 원래 안전하다. */
export const muteMentions = (text: string) =>
  text
    .split(/(`[^`]*`)/)
    .map((part, index) => (index % 2 === 0 ? part.replace(/@(?=\w)/g, '@\u200b') : part))
    .join('');

function sections(groups: Map<string, string[]>, order: string[]): string {
  return order
    .filter((title) => groups.has(title))
    .map((title) => `## ${title}\n${groups.get(title)?.join('\n')}`)
    .join('\n\n');
}

function push(groups: Map<string, string[]>, title: string, line: string) {
  groups.set(title, [...(groups.get(title) ?? []), line]);
}

function byScope(pulls: PullRequest[]): string {
  const groups = new Map<string, string[]>();
  for (const { title, number } of pulls) {
    const [, scope, description = title] = /^\[([^\]]+)\]\s*(\S.*)$/.exec(title) ?? [];
    const name = scope?.split(',').map((part) => part.trim()).join(', ') ?? OTHERS;
    push(groups, name, `- ${muteMentions(description)} (#${number})`);
  }
  return sections(groups, [...[...groups.keys()].filter((name) => name !== OTHERS), OTHERS]);
}

function byType(commits: Commit[]): string {
  const groups = new Map<string, string[]>();
  // git log 는 최신 커밋이 먼저라 뒤집어서 작업한 순서로 보여준다.
  for (const { type, scope, description, breaking } of commits.toReversed().flatMap(parseChanges)) {
    const title = breaking ? BREAKING : (TYPE_TITLES.find(([, types]) => types.includes(type))?.[0] ?? OTHERS);
    push(groups, title, `- ${scope ? `${scope}: ` : ''}${muteMentions(description)}`);
  }
  return sections(groups, [BREAKING, ...TYPE_TITLES.map(([title]) => title), OTHERS]);
}

function summary(pulls: PullRequest[]): string {
  const [first, last] = [pulls[0]?.number, pulls.at(-1)?.number];
  const range = first === last ? `#${first}` : `#${first} ~ #${last}`;
  return `${range} 의 변경사항을 기본 브랜치에 병합합니다.`;
}

function content(style: NotesStyle, pulls: PullRequest[], commits: Commit[]): string {
  if (style === 'type') return byType(commits);
  // PR 없이 바로 올린 커밋만 있으면 보여줄 PR이 없으므로 커밋 제목으로 대신한다.
  if (pulls.length === 0) {
    return commits
      .toReversed()
      .filter(({ isMerge }) => !isMerge)
      .map(({ subject }) => `- ${muteMentions(subject)}`)
      .join('\n');
  }
  if (style === 'scope') return byScope(pulls);
  if (style === 'summary') return summary(pulls);
  return pulls.map(({ title, number, author }) => `- ${muteMentions(title)} (#${number}) @${author}`).join('\n');
}

export function renderNotes(input: {
  style: NotesStyle;
  pulls: PullRequest[];
  commits: Commit[];
  warnings: string[];
  /** 릴리스 PR에만 보여준다. */
  risk?: string;
  /** 이전 버전이 없으면 비운다. */
  compareUrl?: string;
}): string {
  const notes = [
    input.risk,
    input.warnings.map((note) => `- ⚠️ ${note}`).join('\n'),
    content(input.style, input.pulls, input.commits) || '변경 내역을 찾지 못했습니다.',
    input.compareUrl && `[이전 버전과 비교](${input.compareUrl})`,
  ]
    .filter(Boolean)
    .join('\n\n');
  // GitHub 는 PR 본문을 65,536자까지만 받는다. 사람이 쓴 글이 들어갈 자리를 남긴다.
  return notes.length <= MAX_LENGTH ? notes : `${notes.slice(0, MAX_LENGTH)}\n\n(길어서 줄였습니다)`;
}
