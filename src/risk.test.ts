import { expect, test } from 'vitest';
import { riskLine } from './risk.ts';
import { TEXTS } from './texts.ts';

const commit = (subject: string, extra = {}) => ({ sha: 'a', subject, body: '', isMerge: false, ...extra });
const commits = (count: number, extra = {}) => Array.from({ length: count }, () => commit('fix(a): 가', extra));
const passed = { hasFailed: false, reasons: [] };
const risk = (overrides = {}) =>
  riskLine({ commits: commits(1), fileCount: 1, checklist: [], isNotRaised: false, hasMissing: false, checks: passed, hasChangedMigration: false, hasRiskyMigration: false, ...overrides }, TEXTS.ko);

test.each([
  ['이유가 없으면 초록', {}, '🟢 **특이 사항이 없습니다**: 점검한 항목에 해당하는 변경이 없습니다'],
  ['하나면 노랑', { checklist: ['DB 포함'] }, '🟡 **확인하고 릴리스하세요**: DB 포함'],
  ['둘이면 빨강', { checklist: ['DB 포함', '설정 변경'] }, '🔴 **주의해서 릴리스하세요**: DB 포함, 설정 변경'],
  ['호환성이 깨지면 하나여도 빨강', { commits: [commit('feat(a)!: 가')] }, '🔴 **주의해서 릴리스하세요**: 호환성이 깨지는 변경'],
  ['본문의 BREAKING CHANGE도 읽는다', { commits: [commit('feat: 가', { body: 'BREAKING CHANGE: 나' })] }, '🔴 **주의해서 릴리스하세요**: 호환성이 깨지는 변경'],
  ['긴급 수정이 빠지면 하나여도 빨강', { hasMissing: true }, '🔴 **주의해서 릴리스하세요**: 빠진 긴급 수정'],
  ['파일의 버전을 올리지 않으면 하나여도 빨강', { isNotRaised: true }, '🔴 **주의해서 릴리스하세요**: 올리지 않은 버전'],
  ['체크가 실패하면 하나여도 빨강', { checks: { hasFailed: true, reasons: ['실패'] } }, '🔴 **주의해서 릴리스하세요**: 실패'],
  ['체크가 실행 중이면 초록이 아니다', { checks: { hasFailed: false, reasons: ['실행 중'] } }, '🟡 **확인하고 릴리스하세요**: 실행 중'],
  ['체크 결과를 끄면 체크를 보지 않는다', { checks: undefined }, '🟢 **특이 사항이 없습니다**: 점검한 항목에 해당하는 변경이 없습니다'],
  ['배포한 마이그레이션이 바뀌면 하나여도 빨강', { hasChangedMigration: true }, '🔴 **주의해서 릴리스하세요**: 배포한 마이그레이션 변경'],
  ['위험한 마이그레이션 하나면 노랑', { hasRiskyMigration: true }, '🟡 **확인하고 릴리스하세요**: 이전 버전과 맞지 않는 마이그레이션'],
  ['여러 줄 문구도 한 줄로 적는다', { checklist: ['DB\n포함\n'] }, '🟡 **확인하고 릴리스하세요**: DB 포함'],
])('%s', (_, overrides, expected) => {
  expect(risk(overrides)).toBe(expected);
});

test.each([
  [49, 99, '🟢'],
  [50, 1, '🟡'],
  [1, 100, '🟡'],
  [50, 100, '🟡'],
])('커밋 %i개, 파일 %i개면 %s', (count, fileCount, light) => {
  expect(risk({ commits: commits(count), fileCount }).startsWith(light)).toBe(true);
});

test('머지 커밋은 크기에 세지 않는다', () => {
  expect(risk({ commits: [...commits(49), ...commits(10, { isMerge: true })] })).toMatch(/^🟢/);
});
