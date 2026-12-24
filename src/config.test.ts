import { expect, test } from 'vitest';
import { parseConfig } from './config.ts';

test('빠진 값에 기본값을 넣는다', () => {
  expect(parseConfig('version: 1\nscheme: calver')).toEqual({
    scheme: 'calver',
    format: 'YYYYMMDD.N',
    notes: 'scope',
    language: 'ko',
    branches: {},
    checklist: [],
    risk: true,
    checks: true,
    hotfix: true,
    migration: true,
    comment: false,
    discord: true,
    open: false,
    ci: [],
    deploy: [],
  });
});

test('언어를 고를 수 있다', () => {
  expect(parseConfig('version: 1\nscheme: calver\nlanguage: en').language).toBe('en');
});

test('기능마다 켜고 끌 수 있다', () => {
  const switches = { risk: false, checks: false, hotfix: false, migration: false, comment: true, discord: false, open: true };
  const lines = Object.entries(switches).map(([key, on]) => `${key}: ${on}`);
  const text = ['version: 1', 'scheme: calver', 'branches: { from: develop }', ...lines].join('\n');
  expect(parseConfig(text)).toMatchObject(switches);
});

test('semver의 bump는 기본값에 덮어쓴다', () => {
  const config = parseConfig('version: 1\nscheme: semver\nbump: { update: minor, add: patch }');
  expect(config.scheme === 'semver' && Object.fromEntries(config.bump)).toEqual({
    feat: 'minor',
    add: 'patch',
    update: 'minor',
  });
});

test('semver에서만 버전을 읽을 파일을 적을 수 있다', () => {
  expect(parseConfig('version: 1\nscheme: semver\nfile: app.json').file).toBe('app.json');
  expect(parseConfig('version: 1\nscheme: semver').file).toBeUndefined();
});

test('health.minutes를 적지 않으면 3분이다', () => {
  const text = 'version: 1\nscheme: calver\ndeploy: [CD]\nhealth: { url: "https://x.kr/health"';
  expect(parseConfig(`${text} }`).health).toEqual({ url: 'https://x.kr/health', minutes: 3 });
  expect(parseConfig(`${text}, minutes: 5 }`).health?.minutes).toBe(5);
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
  ['scheme: calver\nfile: app.json', '`file`: semver에서만'],
  ['scheme: semver\nfile:', '`file`: 버전을'],
  ['scheme: semver\nfile: [app.json]', '`file`: 버전을'],
  ['scheme: semver\nbump: { feat: big }', '`bump.feat`'],
  ['scheme: calver\nnotes: table', '`notes`'],
  ['scheme: calver\nlanguage: english', '`language`: ko, en'],
  ['scheme: calver\ncomment: "yes"', '`comment`'],
  ['scheme: calver\nrisk: off', '`risk`'],
  ['scheme: calver\nhotfix:', '`hotfix`'],
  ['scheme: calver\nopen: true', '`open`'],
  ['scheme: calver\ndeploy: CD', '`deploy`'],
  ['scheme: calver\nci: [CI]\ndeploy: [CI]', '`deploy`: `CI`'],
  ['scheme: calver\nhealth: { url: "https://x.kr" }', '`health`: 배포'],
  ['scheme: calver\nremind: false', '`remind`를 지우세요'],
  ['scheme: calver\nhealth: false', '`health`를 지우세요'],
  ['scheme: calver\nci: CI', '`ci`'],
  ['scheme: calver\nci: [""]', '`ci`'],
  ['scheme: calver\nhealth: https://x.kr', '`health`'],
  ['scheme: calver\nhealth: { minutes: 3 }', '`health.url`'],
  ['scheme: calver\nhealth: { url: "ftp://x.kr" }', '`health.url`'],
  ['scheme: calver\nhealth: { url: "https://" }', '`health.url`'],
  ['scheme: calver\nhealth: { url: "https://x.kr", minutes: 6 }', '`health.minutes`'],
  ['scheme: calver\nhealth: { url: "https://x.kr", minutes: 0 }', '`health.minutes`'],
  ['scheme: calver\nhealth: { url: "https://x.kr", minutes: 1.5 }', '`health.minutes`'],
  ['scheme: calver\nhealth: { url: "https://x.kr", retry: 1 }', '`health.retry`'],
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
