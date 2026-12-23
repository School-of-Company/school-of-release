import { expect, test } from 'vitest';
import { deployMessage, unhealthyMessage } from './discord.ts';
import { TEXTS } from './texts.ts';

test.each([
  ['success', '✅ 배포 성공'],
  ['cancelled', '⚪ 배포 취소'],
  ['failure', '❌ 배포 실패'],
  ['timed_out', '❌ 배포 실패'],
])('배포 결과 %s', (conclusion, title) => {
  expect(deployMessage('server', 'v1.0.0', { name: 'CD', conclusion, html_url: 'https://x' }, TEXTS.ko)).toBe(
    `${title} **server** \`v1.0.0\` (CD)\nhttps://x`,
  );
});

test('상태 확인 실패는 되돌리기 PR이 있으면 PR을, 없으면 직접 하라고 알린다', () => {
  expect(unhealthyMessage('server', 'v1.0.0', 'https://run', { pullUrl: 'https://pr' }, TEXTS.ko)).toBe(
    '🚨 **server** `v1.0.0` 배포 후 상태 확인 실패\n되돌리기 PR을 확인하세요.\nhttps://pr',
  );
  expect(unhealthyMessage('server', 'v1.0.0', 'https://run', {}, TEXTS.ko)).toBe(
    '🚨 **server** `v1.0.0` 배포 후 상태 확인 실패\n되돌리기 PR을 열지 못했습니다. 직접 되돌려야 합니다.\nhttps://run',
  );
  expect(unhealthyMessage('server', 'v1.0.0', 'https://run', { reason: '이유' }, TEXTS.ko)).toBe(
    '🚨 **server** `v1.0.0` 배포 후 상태 확인 실패\n되돌리기 PR을 열지 못했습니다. 직접 되돌려야 합니다.\n이유\nhttps://run',
  );
});

test('더 높은 버전이 있으면 되돌리라고 하지 않고 확인하라고 알린다', () => {
  const message = unhealthyMessage('server', 'v1.0.0', 'https://run', { newer: 'v1.1.0' }, TEXTS.ko);
  expect(message).toBe(
    '🚨 **server** `v1.0.0` 배포 후 상태 확인 실패\n더 높은 버전 `v1.1.0`이(가) 있어 되돌리기 PR을 열지 않았습니다. 어느 버전의 문제인지 직접 확인하세요.\nhttps://run',
  );
});
