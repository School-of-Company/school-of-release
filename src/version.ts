import type { Commit } from './commits.ts';
import { latestTag, type Scheme } from './scheme.ts';

/** PR 제목에서 사람이 직접 정한 버전을 찾는다. 봇이 쓴 제목이거나 버전이 아니면 undefined. */
export function versionFromTitle(scheme: Scheme, title: string, botVersion?: string): string | undefined {
  const text = title.trim();
  if (scheme.isVersion(text)) return text === botVersion ? undefined : text;
  // 조용히 다른 버전으로 바꾸면 사람이 정한 것과 다른 버전이 나간다.
  if (/^v\d\S*$/.test(text)) {
    throw new Error(`PR 제목 \`${text}\`이(가) 이 레포의 버전 형식과 다릅니다. 고치거나, 자동 계산을 쓰려면 버전이 아닌 제목으로 바꾸세요.`);
  }
  return undefined;
}

/** 다음 버전. `requested` 가 있으면 그 버전을 검사해서 쓰고, 없으면 계산한다. */
export function nextVersion(input: {
  scheme: Scheme;
  tags: string[];
  commits: Commit[];
  now: Date;
  requested?: string;
}): string {
  const { scheme, tags, commits, now, requested } = input;
  const current = latestTag(scheme, tags);
  if (requested !== undefined && !scheme.isVersion(requested)) {
    throw new Error(`지정한 버전 \`${requested}\`이(가) 이 레포의 버전 형식과 다릅니다.`);
  }
  const version = requested ?? scheme.next({ ...(current && { current }), tags, commits, now });
  if (current !== undefined && scheme.compare(version, current) <= 0) {
    throw new Error(`\`${version}\`은(는) 현재 버전 \`${current}\`보다 높아야 합니다. 더 높은 버전을 직접 지정하세요.`);
  }
  return version;
}
