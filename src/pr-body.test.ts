import { expect, test } from 'vitest';
import { botVersionIn, writeNotes } from './pr-body.ts';

test('사람이 쓴 글은 두고 봇이 쓴 부분만 바꾼다', () => {
  const first = writeNotes('배포 전에 공지 필요', 'v1.0.0', '- 가');
  const second = writeNotes(`${first}\r\n\r\n아래에 쓴 글`, 'v1.1.0', '- 나 $& $1');
  expect(second).toMatch(/^배포 전에 공지 필요\n\n/);
  expect(second).toContain('- 나 $& $1');
  expect(second).toContain('아래에 쓴 글');
  expect(second).not.toContain('- 가');
  expect(botVersionIn(second)).toBe('v1.1.0');
});

test('노트에 든 주석이 봇의 구역을 깨뜨리지 않는다', () => {
  const body = writeNotes('', 'v1.0.0', '- <!-- school-of-release:end --> 악의적 제목');
  expect(writeNotes(body, 'v1.0.1', '- 나')).toBe(writeNotes('', 'v1.0.1', '- 나'));
});

test('봇이 쓴 적 없으면 버전도 없다', () => {
  expect(botVersionIn('v1.0.0')).toBeUndefined();
});
