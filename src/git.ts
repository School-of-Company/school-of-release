import { execFileSync } from 'node:child_process';
import type { Commit } from './commits.ts';

const git = (...args: string[]) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const lines = (text: string) => text.split('\n').filter(Boolean);

export const listTags = () => lines(git('tag', '--list'));
/** 커밋에 붙은 태그. 받아 온 이력에 없는 커밋이어도 실패하지 않는다. */
export const tagsAt = (sha: string) =>
  lines(git('for-each-ref', '--format=%(refname:short) %(objectname) %(*objectname)', 'refs/tags'))
    .map((line) => line.split(' '))
    .filter(([, ...objects]) => objects.includes(sha))
    .map(([tag = '']) => tag);

/** `from` 이후 `to` 까지의 커밋. 최신 커밋이 먼저 온다. */
export const commitsBetween = (from: string, to: string) =>
  parseLog(git('log', '-z', '--format=%H%n%P%n%s%n%b', `${from}..${to}`));

/** `to` 에만 있는 커밋. 머지 커밋과, cherry-pick 으로 `from` 에 이미 옮긴 커밋은 뺀다. */
export const commitsMissingFrom = (from: string, to: string) =>
  parseLog(git('log', '-z', '--format=%H%n%P%n%s%n%b', '--no-merges', '--cherry-pick', '--right-only', `${from}...${to}`));

/** 범위에서 가장 오래된 커밋의 시각. `options` 로 볼 커밋을 고른다. */
export const oldestDate = (from: string, to: string, ...options: string[]) =>
  new Date(Math.min(...lines(git('log', '--format=%ct', ...options, `${from}..${to}`)).map(Number)) * 1000);

export const isMergeCommit = (sha: string) => git('log', '-1', '--format=%P', sha).trim().includes(' ');
/** 두 커밋을 머지한 커밋을 브랜치 없이 만든다. 충돌하면 비운다. */
export function mergeCommit(base: string, head: string): string | undefined {
  let tree: string;
  try {
    tree = git('merge-tree', '--write-tree', base, head).trim();
  } catch (error) {
    if ((error as { status?: number }).status === 1) return;
    throw error;
  }
  const author = ['-c', 'user.name=school-of-release', '-c', 'user.email=school-of-release@localhost'];
  return git(...author, 'commit-tree', tree, '-p', base, '-p', head, '-m', 'merge').trim();
}

export const fileAt = (sha: string, path: string) => git('show', `${sha}:${path}`);
export const isShallow = () => git('rev-parse', '--is-shallow-repository').trim() === 'true';

/** `from` 이후 `to` 까지 바뀐 파일. 이름을 바꾼 파일은 옛 경로와 새 경로가 모두 나온다. */
export const filesBetween = (from: string, to: string) =>
  git('diff', '-z', '--name-only', '--no-renames', `${from}...${to}`).split('\0').filter(Boolean);

export function parseLog(log: string): Commit[] {
  return log
    .split('\0')
    .filter(Boolean)
    .map((entry) => {
      const [sha = '', parents = '', subject = '', ...body] = entry.split('\n');
      return { sha, subject, body: body.join('\n').trim(), isMerge: parents.includes(' ') };
    });
}
