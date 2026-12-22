import { expect, test } from 'vitest';
import { calver, parseFormat } from './calver.ts';
import { latestTag } from './scheme.ts';

const next = (format: string, now: string, tags: string[] = []) =>
  calver(format).next({ tags, commits: [], now: new Date(now) });

test('같은 날 다시 릴리스하면 번호가 오르고, 날이 바뀌면 1부터 시작한다', () => {
  const tags = ['v20261221.4', 'v20261222.9', 'v20261222.10', 'user/v2.13.0'];
  expect(next('YYYYMMDD.N', '2026-12-22T03:00:00Z')).toBe('v20261222.1');
  expect(next('YYYYMMDD.N', '2026-12-22T03:00:00Z', tags)).toBe('v20261222.11');
  expect(next('YYYYMMDD.N', '2026-12-23T03:00:00Z', tags)).toBe('v20261223.1');
});

test('한국 시간의 날짜를 쓴다', () => {
  expect(next('YYYYMMDD.N', '2026-12-31T14:59:59Z')).toBe('v20261231.1');
  expect(next('YYYYMMDD.N', '2026-12-31T15:00:00Z')).toBe('v20270101.1');
});

test('다른 형식도 계산한다', () => {
  expect(next('YYYY.MM.N', '2026-03-05T03:00:00Z', ['v2026.03.1'])).toBe('v2026.03.2');
  expect(next('YY-MM-DD.N', '2026-03-05T03:00:00Z')).toBe('v26-03-05.1');
});

test('문자열이 아니라 숫자로 비교한다', () => {
  const tags = ['v20261222.10', 'v20261222.9', 'v20261221.30', 'v20261399.1', 'user/v2.13.0', 'v1.0.0'];
  expect(latestTag(calver('YYYYMMDD.N'), tags)).toBe('v20261222.10');
  expect(latestTag(calver('YYYYMMDD.N'), tags, 'v20261222.10')).toBe('v20261222.9');
});

test.each(['YYYYMMDD', 'YYYYMMDDN', 'N.YYYY', 'DD.MM.YYYY.N', 'YYYY.DD.N', 'YYYY..N', 'YYYY/MM.N', 'vYYYY.N', ''])(
  '잘못된 형식을 거부한다: %s',
  (format) => {
    expect(() => parseFormat(format)).toThrow();
  },
);
