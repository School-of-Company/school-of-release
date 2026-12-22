import type { Commit } from './commits.ts';

export interface Scheme {
  /** 이 방식의 형식과 정확히 맞는 태그인지. 다른 방식의 옛 태그를 거르는 데 쓴다. */
  isVersion(tag: string): boolean;
  /** `isVersion` 을 통과한 태그끼리만 비교한다. */
  compare(a: string, b: string): number;
  next(input: { current?: string; tags: string[]; commits: Commit[]; now: Date }): string;
}

/** 가장 높은 버전 태그. `below` 를 주면 그보다 낮은 것 중에서 찾는다. */
export function latestTag(scheme: Scheme, tags: string[], below?: string): string | undefined {
  return tags
    .filter((tag) => scheme.isVersion(tag) && (below === undefined || scheme.compare(tag, below) < 0))
    .sort(scheme.compare)
    .at(-1);
}
