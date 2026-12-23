import { expect, test } from 'vitest';
import type { NotesStyle } from './config.ts';
import { type PullRequest, pullsInRange, renderNotes } from './notes.ts';
import { TEXTS } from './texts.ts';

const pull = (number: number, title: string, extra: Partial<PullRequest> = {}): PullRequest => ({
  number, title, author: 'hamin', mergeSha: `m${number}`, head: 'feat/a', base: 'develop', ...extra,
});
const commit = (sha: string, subject: string, isMerge = false) => ({ sha, subject, body: '', isMerge });

const pulls = [
  pull(83, '[user] 로그인 오류 수정'),
  pull(84, '문서 정리'),
  pull(85, '[form] 폼 필드 버전 이력 보관'),
  pull(86, '[user,form] @Transactional 과 `@Query` 정리'),
];
// git log 처럼 최신 커밋이 먼저 온다.
const commits = [
  commit('m85', 'Merge pull request #85', true),
  commit('d', '형식 없는 커밋'),
  commit('c', 'refactor(user)!: 응답 형식 변경'),
  commit('b', 'feat(form): 버전 이력 보관'),
  commit('a', 'fix(user): 로그인 오류 수정'),
];
const render = (style: NotesStyle, overrides = {}) =>
  renderNotes({ style, pulls, commits, warnings: [], compareUrl: 'https://example.com', ...overrides }, TEXTS.ko);
const LINK = '\n\n[이전 버전과 비교](https://example.com)';

test('scope: PR 제목의 영역별로 묶고 영역이 없으면 맨 아래에 둔다', () => {
  expect(render('scope')).toBe(
    '## user\n- 로그인 오류 수정 (#83)\n\n## form\n- 폼 필드 버전 이력 보관 (#85)\n\n' +
      '## user, form\n- @\u200bTransactional 과 `@Query` 정리 (#86)\n\n## 기타\n- 문서 정리 (#84)' + LINK,
  );
});

test('type: 커밋 종류별로 묶고 호환성이 깨지는 변경을 맨 위에 둔다', () => {
  expect(render('type')).toBe(
    '## 호환성이 깨지는 변경\n- user: 응답 형식 변경\n\n## 새 기능\n- form: 버전 이력 보관\n\n' +
      '## 버그 수정\n- user: 로그인 오류 수정\n\n## 기타\n- 형식 없는 커밋' + LINK,
  );
});

test('list: PR 제목과 작성자를 그대로 보여준다', () => {
  expect(render('list', { pulls: pulls.slice(0, 2) })).toBe(
    '- [user] 로그인 오류 수정 (#83) @hamin\n- 문서 정리 (#84) @hamin' + LINK,
  );
});

test('summary: PR 번호의 범위만 보여준다', () => {
  expect(render('summary')).toBe('#83 ~ #86 의 변경사항을 기본 브랜치에 병합합니다.' + LINK);
  expect(render('summary', { pulls: pulls.slice(0, 1) })).toContain('#83 의 변경사항을');
});

test('PR이 없으면 커밋 제목으로 대신한다', () => {
  expect(render('scope', { pulls: [], commits: commits.slice(0, 2) })).toBe('- 형식 없는 커밋' + LINK);
});

test('경고는 맨 위에 둔다', () => {
  expect(render('summary', { warnings: ['DB 마이그레이션 포함'] })).toMatch(/^- ⚠️ DB 마이그레이션 포함\n\n#83/);
});

test('위험도는 경고보다 위에 두고 노트가 길어서 줄여도 남긴다', () => {
  const long = render('list', { risk: '🟡 확인', warnings: ['DB'], pulls: [pull(1, '가'.repeat(60_000))] });
  expect(long).toMatch(/^🟡 확인\n\n- ⚠️ DB\n\n/);
  expect(long.length).toBeLessThan(50_100);
});

test('이번 범위에 머지된 PR만 번호순으로 고르고 릴리스 PR은 뺀다', () => {
  const range = ['m2', 'm1', 'm3', 'm5'].map((sha) => commit(sha, '', true));
  const candidates = [
    pull(2, '나'),
    pull(1, '핫픽스', { base: 'main' }),
    pull(3, 'v20261221.1', { head: 'develop', base: 'main' }),
    pull(4, '지난 릴리스'),
    pull(5, '닫힘', { mergeSha: null }),
  ];
  expect(pullsInRange(candidates, range, { from: 'develop', to: 'main' }).map(({ number }) => number)).toEqual([1, 2]);
});
