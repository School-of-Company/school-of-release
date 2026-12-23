import { setTimeout as sleep } from 'node:timers/promises';
import * as core from '@actions/core';

const INTERVAL_SECONDS = 15;
/** 간격보다 짧아야 확인이 밀리지 않는다. */
const TIMEOUT_SECONDS = 10;
/** 이만큼 연속으로 실패해야 비정상이다. 재시작처럼 잠깐 끊긴 것은 세지 않는다. */
const MAX_FAILURES = 4;

/**
 * 정상이면 true, 비정상이면 false, 더 확인해야 하면 undefined.
 * 서버가 늦게 켜질 수 있어 정한 시간이 지난 뒤의 상태로 정한다.
 */
export function judge(minutes: number, round: number, failures: number): boolean | undefined {
  if (round * INTERVAL_SECONDS < minutes * 60) return undefined;
  if (failures === 0) return true;
  return failures >= MAX_FAILURES ? false : undefined;
}

/** 2xx만 정상이다. 다른 곳으로 보내는 응답도 실패로 본다. */
async function probe(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_SECONDS * 1000) });
    await response.body?.cancel();
    if (!response.ok) core.info(`상태 확인 실패: HTTP ${response.status}`);
    return response.ok;
  } catch (error) {
    const { message, cause } = error as Error;
    core.info(`상태 확인 실패: ${message}${cause ? ` (${cause})` : ''}`);
    return false;
  }
}

/** 정한 시간 동안 상태 주소를 확인한다. 끝날 때 실패 중이면 결론이 날 때까지 조금 더 확인한다. */
export async function isHealthy({ url, minutes }: { url: string; minutes: number }): Promise<boolean> {
  let failures = 0;
  for (let round = 1; ; round++) {
    const [ok] = await Promise.all([probe(url), sleep(INTERVAL_SECONDS * 1000)]);
    failures = ok ? 0 : failures + 1;
    const healthy = judge(minutes, round, failures);
    if (healthy !== undefined) return healthy;
  }
}
