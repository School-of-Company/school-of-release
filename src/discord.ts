import * as core from '@actions/core';
import type { Texts } from './texts.ts';

/** Discord 메시지 한도는 2,000자다. */
const MAX_LENGTH = 1_900;

/** 레포 이름과 버전. 모든 메시지에 같은 모양으로 나온다. */
export const targetName = (repo: string, version?: string) => `**${repo}**${version ? ` \`${version}\`` : ''}`;

export function deployMessage(
  repo: string,
  version: string,
  run: { name: string; conclusion: string; html_url: string },
  { discord: t }: Texts,
): string {
  const results: Record<string, typeof t.deployed> = { success: t.deployed, cancelled: t.deployCancelled };
  const title = results[run.conclusion] ?? t.deployFailed;
  return `${title(`${targetName(repo, version)} (${run.name})`)}\n${run.html_url}`;
}

/** 되돌리기 PR이 없으면 이유를 볼 수 있는 실행 주소를 넣는다. `reason` 은 사용자가 고칠 수 있는 이유다. */
export function unhealthyMessage(
  repo: string,
  version: string,
  runUrl: string,
  { newer, pullUrl, reason }: { newer?: string; pullUrl?: string; reason?: string },
  { discord: t }: Texts,
): string {
  const title = t.unhealthy(targetName(repo, version));
  if (newer) return `${title}\n${t.newer(newer)}\n${runUrl}`;
  if (pullUrl) return `${title}\n${t.reverted}\n${pullUrl}`;
  return [title, t.notReverted, ...(reason ? [reason] : []), runUrl].join('\n');
}

/** 알림을 보낸다. 알림 때문에 릴리스가 실패로 보이지 않도록 던지지 않고 경고만 남긴다. */
export async function notify(webhook: string, content: string): Promise<void> {
  if (!webhook) return core.info('Discord 웹훅이 없거나 설정에서 꺼져 있어 알리지 않습니다.');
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
