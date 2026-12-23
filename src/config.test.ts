import { expect, test } from 'vitest';
import { parseConfig } from './config.ts';

test('빠진 값에 기본값을 넣는다', () => {
  expect(parseConfig('version: 1\nscheme: calver')).toEqual({
    scheme: 'calver',
    format: 'YYYYMMDD.N',
    notes: 'scope',
    branches: {},
    checklist: [],
    comment: false,
    ci: [],
  });
});

test('semver의 bump는 기본값에 덮어쓴다', () => {
  const config = parseConfig('version: 1\nscheme: semver\nbump: { update: minor, add: patch }');
  expect(config.scheme === 'semver' && Object.fromEntries(config.bump)).toEqual({
    feat: 'minor',
    add: 'patch',
    update: 'minor',
  });
});

test('틀린 곳을 한 번에 모두 알려준다', () => {
  const text = 'version: 2\nscheme: date\nnote: list\nchecklist: [{ paths: [], note: "" }]';
  for (const key of ['`version`', '`scheme`', '`note`', '`checklist[0].paths`', '`checklist[0].note`']) {
    expect(() => parseConfig(text)).toThrow(key);
  }
});

test.each([
  ['scheme: semver\nformat: YYYY.N', '`format`'],
  ['scheme: calver\nbump: { feat: major }', '`bump`'],
  ['scheme: semver\nbump: { feat: big }', '`bump.feat`'],
  ['scheme: calver\nnotes: table', '`notes`'],
  ['scheme: calver\ncomment: "yes"', '`comment`'],
  ['scheme: calver\nci: CI', '`ci`'],
  ['scheme: calver\nci: [""]', '`ci`'],
  ['scheme: calver\nbranches: { from: main, to: main }', '`branches`'],
  ['scheme: calver\nremind:', '`remind`'],
  ['scheme: calver\nremind: {}', '`remind`'],
  ['scheme: calver\nremind: { day: 7 }', '`remind.day`'],
  ['scheme: calver\nremind: { pulls: 0 }', '`remind.pulls`'],
  ['scheme: calver\nremind: { pulls: 10, days: 1.5 }', '`remind.days`'],
])('방식에 맞지 않는 설정을 거부한다: %s', (body, key) => {
  expect(() => parseConfig(`version: 1\n${body}`)).toThrow(key);
});

test('알림 기준은 하나만 적어도 된다', () => {
  expect(parseConfig('version: 1\nscheme: calver\nremind: { days: 7 }').remind).toEqual({ days: 7 });
});

test('빈 파일과 깨진 YAML을 거부한다', () => {
  expect(() => parseConfig('')).toThrow('비어 있거나');
  expect(() => parseConfig('scheme: [')).toThrow('YAML');
});
