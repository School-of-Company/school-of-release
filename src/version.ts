import type { Commit } from './commits.ts';
import { latestTag, type Scheme } from './scheme.ts';
import type { Texts } from './texts.ts';

/** PR 제목에서 사람이 직접 정한 버전을 찾는다. 봇이 쓴 제목이거나 버전이 아니면 undefined. */
export function versionFromTitle(
  scheme: Scheme,
  title: string,
  { errors: t }: Texts,
  botVersion?: string,
): string | undefined {
  const text = title.trim();
  if (scheme.isVersion(text)) return text === botVersion ? undefined : text;
  // 조용히 다른 버전으로 바꾸면 사람이 정한 것과 다른 버전이 나간다.
  if (/^v\d\S*$/.test(text)) {
    throw new Error(t.titleFormat(text));
  }
  return undefined;
}

/** JSON 파일에 적힌 버전. 읽을 수 없으면 다른 버전으로 대신하지 않고 던진다. */
export function versionFromFile(scheme: Scheme, text: string, file: string, { errors: t }: Texts): string {
  let json: { version?: unknown; expo?: { version?: unknown } } | null;
  try {
    json = JSON.parse(text);
  } catch (cause) {
    throw new Error(t.fileNotJson(file), { cause });
  }
  const value = json?.expo?.version ?? json?.version;
  if (value === undefined || value === null) throw new Error(t.fileNoVersion(file));
  const version = `v${value}`;
  if (typeof value !== 'string' || !scheme.isVersion(version)) {
    throw new Error(t.fileVersionFormat(file, JSON.stringify(value)));
  }
  return version;
}

interface NextInput {
  scheme: Scheme;
  tags: string[];
  commits: Commit[];
  now: Date;
  requested?: string;
}

/** 다음 버전. `requested` 가 있으면 그 버전을 검사해서 쓰고, 없으면 계산한다. */
export function nextVersion(input: NextInput, { errors: t }: Texts): string {
  const { scheme, tags, commits, now, requested } = input;
  const current = latestTag(scheme, tags);
  if (requested !== undefined && !scheme.isVersion(requested)) {
    throw new Error(t.versionFormat(requested));
  }
  const version = requested ?? scheme.next({ ...(current && { current }), tags, commits, now });
  if (current !== undefined && scheme.compare(version, current) <= 0) {
    throw new Error(t.tooLow(version, current));
  }
  return version;
}
