import * as core from '@actions/core';

/** Discord 메시지 한도는 2,000자다. */
const MAX_LENGTH = 1_900;

const RESULTS: Record<string, string> = { success: '✅ 배포 성공', cancelled: '⚪ 배포 취소' };

export const deployMessage = (
  repo: string,
  version: string,
  run: { name: string; conclusion: string; html_url: string },
) => `${RESULTS[run.conclusion] ?? '❌ 배포 실패'} **${repo}** \`${version}\` (${run.name})\n${run.html_url}`;

/** 알림을 보낸다. 알림 때문에 릴리스가 실패로 보이지 않도록 던지지 않고 경고만 남긴다. */
export async function notify(webhook: string, content: string): Promise<void> {
  if (!webhook) return;
  try {
    const response = await fetch(webhook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // 오류 문구나 레포 이름에 든 @everyone 이 사람을 부르지 않게 한다.
      body: JSON.stringify({ content: content.slice(0, MAX_LENGTH), allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    core.warning(`Discord 알림을 보내지 못했습니다: ${(error as Error).message}`);
  }
}
