import { expect, test } from 'vitest';
import { deployMessage, unhealthyMessage } from './discord.ts';

test.each([
  ['success', '✅ 배포 성공'],
  ['cancelled', '⚪ 배포 취소'],
  ['failure', '❌ 배포 실패'],
  ['timed_out', '❌ 배포 실패'],
])('배포 결과 %s', (conclusion, title) => {
  expect(deployMessage('server', 'v1.0.0', { name: 'CD', conclusion, html_url: 'https://x' })).toBe(
    `${title} **server** \`v1.0.0\` (CD)\nhttps://x`,
  );
});

test('상태 확인 실패는 되돌리기 PR이 있으면 PR을, 없으면 직접 하라고 알린다', () => {
  expect(unhealthyMessage('server', 'v1.0.0', 'https://run', 'https://pr')).toBe(
    '🚨 **server** `v1.0.0` 배포 후 상태 확인 실패\n되돌리기 PR을 확인하세요.\nhttps://pr',
  );
  expect(unhealthyMessage('server', 'v1.0.0', 'https://run')).toBe(
    '🚨 **server** `v1.0.0` 배포 후 상태 확인 실패\n되돌리기 PR을 열지 못했습니다. 직접 되돌려야 합니다.\nhttps://run',
  );
});
