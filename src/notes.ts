import { type Commit, parseChanges } from './commits.ts';
import type { NotesStyle } from './config.ts';
import type { Texts } from './texts.ts';

export interface PullRequest {
  number: number;
  title: string;
  author: string;
  mergeSha: string | null;
  head: string;
  base: string;
}

const TYPE_TITLES: [title: 'features' | 'improvements' | 'fixes' | 'internal', types: string[]][] = [
  ['features', ['feat', 'add']],
  ['improvements', ['update']],
  ['fixes', ['fix']],
  ['internal', ['refactor', 'perf']],
];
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

function byScope(pulls: PullRequest[], { others }: Texts['notes']): string {
  const groups = new Map<string, string[]>();
  for (const { title, number } of pulls) {
    const [, scope, description = title] = /^\[([^\]]+)\]\s*(\S.*)$/.exec(title) ?? [];
    const name = scope?.split(',').map((part) => part.trim()).join(', ') ?? others;
    push(groups, name, `- ${muteMentions(description)} (#${number})`);
  }
  return sections(groups, [...[...groups.keys()].filter((name) => name !== others), others]);
}

function byType(commits: Commit[], t: Texts['notes']): string {
  const titles = TYPE_TITLES.map(([title, types]) => ({ title: t[title], types }));
  const groups = new Map<string, string[]>();
  // git log 는 최신 커밋이 먼저라 뒤집어서 작업한 순서로 보여준다.
  for (const { type, scope, description, breaking } of commits.toReversed().flatMap(parseChanges)) {
    const title = breaking ? t.breaking : (titles.find(({ types }) => types.includes(type))?.title ?? t.others);
    push(groups, title, `- ${scope ? `${scope}: ` : ''}${muteMentions(description)}`);
  }
  return sections(groups, [t.breaking, ...titles.map(({ title }) => title), t.others]);
}

function content(style: NotesStyle, pulls: PullRequest[], commits: Commit[], t: Texts['notes']): string {
  if (style === 'type') return byType(commits, t);
  // PR 없이 바로 올린 커밋만 있으면 보여줄 PR이 없으므로 커밋 제목으로 대신한다.
  const [first, last] = [pulls[0], pulls.at(-1)];
  if (!first || !last) {
    return commits
      .toReversed()
      .filter(({ isMerge }) => !isMerge)
      .map(({ subject }) => `- ${muteMentions(subject)}`)
      .join('\n');
  }
  if (style === 'scope') return byScope(pulls, t);
  if (style === 'summary') return t.summary(first.number, last.number);
  return pulls.map(({ title, number, author }) => `- ${muteMentions(title)} (#${number}) @${author}`).join('\n');
}

interface NotesInput {
  style: NotesStyle;
  pulls: PullRequest[];
  commits: Commit[];
  warnings: string[];
  /** 릴리스 PR에만 보여준다. */
  risk?: string;
  /** 이전 버전이 없으면 비운다. */
  compareUrl?: string;
}

export function renderNotes(input: NotesInput, { notes: t }: Texts): string {
  const notes = [
    input.risk,
    input.warnings.map((note) => `- ⚠️ ${note}`).join('\n'),
    content(input.style, input.pulls, input.commits, t) || t.empty,
    input.compareUrl && `[${t.compare}](${input.compareUrl})`,
  ]
    .filter(Boolean)
    .join('\n\n');
  // GitHub 는 PR 본문을 65,536자까지만 받는다. 사람이 쓴 글이 들어갈 자리를 남긴다.
  return notes.length <= MAX_LENGTH ? notes : `${notes.slice(0, MAX_LENGTH)}\n\n${t.shortened}`;
}
