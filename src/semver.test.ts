import { expect, test } from 'vitest';
import { parseChanges } from './commits.ts';
import type { Level } from './config.ts';
import { latestTag } from './scheme.ts';
import { semver } from './semver.ts';

const commit = (subject: string, body = '', isMerge = false) => ({ sha: 'a', subject, body, isMerge });
const bump = new Map<string, Level>([['feat', 'minor'], ['add', 'minor']]);
const next = (current: string | undefined, ...commits: ReturnType<typeof commit>[]) =>
  semver(bump).next({ current, tags: [], commits, now: new Date() });

test('가장 큰 변경 하나만 반영한다', () => {
  expect(next('v1.3.2', commit('fix(user): 가'), commit('feat(form): 나'), commit('feat: 다'))).toBe('v1.4.0');
  expect(next('v1.3.2', commit('update(user): 가'), commit('형식 없는 커밋'))).toBe('v1.3.3');
  expect(next('v1.3.2', commit('constructor: 가'))).toBe('v1.3.3');
});

test('호환성이 깨지면 major, 0.x에서는 minor를 올린다', () => {
  expect(next('v1.3.2', commit('fix(api)!: 가'))).toBe('v2.0.0');
  expect(next('v1.3.2', commit('fix(api): 가', 'BREAKING CHANGE: 응답 형식 변경'))).toBe('v2.0.0');
  expect(next('v0.3.2', commit('feat!: 가'))).toBe('v0.4.0');
});

test('첫 버전은 v0.1.0이다', () => {
  expect(next(undefined, commit('feat!: 가'))).toBe('v0.1.0');
});

test('팀이 쓰는 커밋 형식을 읽는다', () => {
  expect(parseChanges(commit('feat(form): 이력 보관'))).toEqual([
    { type: 'feat', scope: 'form', description: '이력 보관', breaking: false },
  ]);
  expect(parseChanges(commit('update :: 메모리 개선'))).toEqual([
    { type: 'update', description: '메모리 개선', breaking: false },
  ]);
  expect(parseChanges(commit('Merge pull request #1', 'feat: 가', true))).toEqual([]);
});

test('squash 커밋은 본문의 커밋 목록을 읽는다', () => {
  const body = '* fix(user): 가\n\n* feat(user): 나\n\n* 메모';
  expect(parseChanges(commit('[user] 로그인 개선 (#12)', body)).map(({ type }) => type)).toEqual(['fix', 'feat']);
  expect(parseChanges(commit('fix(user): 다', body)).map(({ type }) => type)).toEqual(['fix']);
});

test('세 자리 정식 버전 태그만 읽는다', () => {
  const tags = ['v1.9.0', 'v1.10.0', 'v2.0.0-assets', 'user/v3.0.0', 'v20261221.1', '4.0.0'];
  expect(latestTag(semver(bump), tags)).toBe('v1.10.0');
});
