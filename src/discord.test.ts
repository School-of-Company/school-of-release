import { expect, test } from 'vitest';
import { deployMessage } from './discord.ts';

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
