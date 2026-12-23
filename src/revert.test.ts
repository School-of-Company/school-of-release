import { expect, test } from 'vitest';
import { isRevertOf, revertBody } from './revert.ts';

const body = (warnings: string[] = []) =>
  revertBody({ repo: 'o/r', pullNumber: 12, version: 'v1.2.0', branches: { from: 'develop', to: 'main' }, warnings });

test('되돌리기 PR 본문에 DB를 되돌리지 않는다고 적는다', () => {
  expect(body()).toContain('DB는 되돌리지 않습니다');
  expect(body()).not.toContain('⚠️');
  expect(body(['DB 마이그레이션 포함'])).toContain('- ⚠️ DB 마이그레이션 포함');
});

test.each([
  ['봇이 쓴 본문', { body: body(), head: 'x', headRepo: 'o/r' }, true],
  ['GitHub 버튼으로 연 PR', { body: 'Reverts o/r#12', head: 'x', headRepo: 'o/r' }, true],
  ['본문을 지운 PR', { body: null, head: 'revert-12-develop', headRepo: 'o/r' }, true],
  ['다른 PR을 되돌림', { body: 'Reverts o/r#123', head: 'revert-123-develop', headRepo: 'o/r' }, false],
  ['되돌리기를 말로만 언급', { body: '이전에 Reverts o/r#12 를 했습니다', head: 'fix', headRepo: 'o/r' }, false],
  ['fork에서 온 PR', { body: 'Reverts o/r#12', head: 'revert-12-develop', headRepo: 'x/r' }, false],
])('같은 릴리스를 되돌리는 PR인지: %s', (_, pull, expected) => {
  expect(isRevertOf('o/r', 12, pull)).toBe(expected);
});
