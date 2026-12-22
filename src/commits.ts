export interface Commit {
  sha: string;
  subject: string;
  body: string;
  isMerge: boolean;
}

export interface Change {
  /** 형식을 읽지 못한 커밋은 빈 문자열이다. */
  type: string;
  scope?: string;
  description: string;
  breaking: boolean;
}

/** `type(scope)!: 설명`. 예전 레포의 `update :: 설명` 도 읽는다. */
const CHANGE = /^([a-z]+)(?:\(([^)]+)\))?(!)?\s*::?\s*(\S.*)$/i;

function parseLine(line: string): Change | undefined {
  const [, type, scope, bang, description] = CHANGE.exec(line) ?? [];
  if (!type || !description) return undefined;
  return { type: type.toLowerCase(), ...(scope && { scope }), description, breaking: bang !== undefined };
}

/** 커밋 하나에 담긴 변경. 머지 커밋은 안에 든 커밋을 따로 읽으므로 비어 있다. */
export function parseChanges({ subject, body, isMerge }: Commit): Change[] {
  if (isMerge) return [];

  const changes = [parseLine(subject)];
  // squash 커밋은 제목이 `PR 제목 (#12)` 이고 본문에 원래 커밋이 `* 제목` 으로 남는다.
  if (/\(#\d+\)$/.test(subject)) {
    changes.push(...[...body.matchAll(/^\* (.+)$/gm)].map(([, line = '']) => parseLine(line.trim())));
  }

  const found = changes.filter((change) => change !== undefined);
  const [first = { type: '', description: subject, breaking: false }, ...rest] = found;
  return [{ ...first, breaking: first.breaking || /^BREAKING[ -]CHANGE:/m.test(body) }, ...rest];
}
