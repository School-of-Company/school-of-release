import { expect, test } from 'vitest';
import { judge } from './health.ts';

/** 확인 결과를 차례로 넣어 결론과 그때까지 확인한 횟수를 구한다. */
function verdict(minutes: number, results: (round: number) => boolean) {
  let failures = 0;
  for (let round = 1; ; round++) {
    failures = results(round) ? 0 : failures + 1;
    const healthy = judge(minutes, round, failures);
    if (healthy !== undefined) return { healthy, round };
  }
}

test('계속 성공하면 정한 시간만 확인한다', () => {
  expect(verdict(3, () => true)).toEqual({ healthy: true, round: 12 });
});

test('계속 실패하면 비정상이다', () => {
  expect(verdict(1, () => false)).toEqual({ healthy: false, round: 4 });
});

test('잠깐 실패하거나 늦게 켜져도 회복하면 정상이다', () => {
  expect(verdict(3, (round) => round !== 5)).toEqual({ healthy: true, round: 12 });
  expect(verdict(3, (round) => round > 8)).toEqual({ healthy: true, round: 12 });
});

test('끝날 때 실패 중이면 결론이 날 때까지 더 확인한다', () => {
  expect(verdict(3, (round) => round < 12)).toEqual({ healthy: false, round: 15 });
  expect(verdict(3, (round) => round !== 12)).toEqual({ healthy: true, round: 13 });
});
