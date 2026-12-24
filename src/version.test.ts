import { expect, test } from 'vitest';
import { calver } from './calver.ts';
import { semver } from './semver.ts';
import { TEXTS } from './texts.ts';
import { nextVersion, versionFromFile, versionFromTitle } from './version.ts';

const scheme = semver(new Map());

test('사람이 적은 버전과 봇이 적은 버전을 구분한다', () => {
  expect(versionFromTitle(scheme, 'v2.0.0', TEXTS.ko, 'v1.3.0')).toBe('v2.0.0');
  expect(versionFromTitle(scheme, 'v1.3.0', TEXTS.ko, 'v1.3.0')).toBeUndefined();
  expect(versionFromTitle(scheme, '12월 릴리스', TEXTS.ko)).toBeUndefined();
  expect(versionFromTitle(scheme, 'v2 API 전환', TEXTS.ko)).toBeUndefined();
});

test('형식이 틀린 버전은 조용히 바꾸지 않고 알려준다', () => {
  expect(() => versionFromTitle(scheme, 'v1.0', TEXTS.ko)).toThrow('v1.0');
  expect(() => versionFromTitle(scheme, 'v20261222.1', TEXTS.ko)).toThrow('버전 형식');
});

test('파일에서 expo.version을 먼저 읽고, 없으면 version을 읽는다', () => {
  const read = (json: unknown) => versionFromFile(scheme, JSON.stringify(json), 'app.json', TEXTS.ko);
  expect(read({ version: '9.9.9', expo: { version: '1.6.2' } })).toBe('v1.6.2');
  expect(read({ version: '1.6.2', expo: { name: 'a' } })).toBe('v1.6.2');
  for (const json of [{}, null, [], { expo: {} }]) expect(() => read(json)).toThrow('`version`이 없습니다');
  for (const version of ['1.6', 'v1.6.2', '1.6.2-beta.1', '01.6.2', '', 1.6]) {
    expect(() => read({ expo: { version }, version: '1.0.0' })).toThrow('숫자 세 개');
  }
  expect(() => versionFromFile(scheme, 'version: 1', 'app.json', TEXTS.ko)).toThrow('JSON');
});

const next = (tags: string[], requested?: string) =>
  nextVersion({ scheme, tags, commits: [], now: new Date(), ...(requested && { requested }) }, TEXTS.ko);

test('직접 지정한 버전은 현재보다 높아야 한다', () => {
  expect(next(['v1.2.0'])).toBe('v1.2.1');
  expect(next(['v0.5.0'], 'v1.0.0')).toBe('v1.0.0');
  expect(() => next(['v1.2.0'], 'v1.2.0')).toThrow('높아야');
  expect(() => next(['v1.2.0'], 'v1.1.9')).toThrow('높아야');
  expect(() => next([], '1.0')).toThrow('버전 형식');
});

test('미래 날짜의 태그가 있으면 더 낮은 버전을 만들지 않는다', () => {
  const input = { scheme: calver('YYYYMMDD.N'), commits: [], now: new Date('2026-12-22T03:00:00Z') };
  expect(() => nextVersion({ ...input, tags: ['v20270101.1'] }, TEXTS.ko)).toThrow('높아야');
});
