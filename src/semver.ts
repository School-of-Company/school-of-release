import { compare, inc, major, valid } from 'semver';
import { parseChanges } from './commits.ts';
import type { Level } from './config.ts';
import type { Scheme } from './scheme.ts';

const ORDER: Level[] = ['patch', 'minor', 'major'];

export function semver(bump: Map<string, Level>): Scheme {
  return {
    isVersion: (tag) => /^v\d+\.\d+\.\d+$/.test(tag) && valid(tag) !== null,
    compare,
    next({ current, commits }) {
      if (current === undefined) return 'v0.1.0';
      const levels = commits
        .flatMap(parseChanges)
        .map(({ type, breaking }) => (breaking ? 'major' : (bump.get(type) ?? 'patch')));
      const highest = ORDER.findLast((level) => levels.includes(level)) ?? 'patch';
      // 1.0.0 은 준비가 됐을 때 사람이 직접 정한다.
      return `v${inc(current, highest === 'major' && major(current) === 0 ? 'minor' : highest)}`;
    },
  };
}
