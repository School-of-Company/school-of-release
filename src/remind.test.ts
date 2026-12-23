import { expect, test } from 'vitest';
import { isDue, reminderMessage, scheduledTasks } from './remind.ts';
import { TEXTS } from './texts.ts';

test.each([
  ['PR 수가 기준과 같다', { pulls: 10, days: 7 }, { pulls: 10, days: 0 }, true],
  ['날수가 기준과 같다', { pulls: 10, days: 7 }, { pulls: 0, days: 7 }, true],
  ['둘 다 기준보다 적다', { pulls: 10, days: 7 }, { pulls: 9, days: 6 }, false],
  ['적지 않은 날수는 보지 않는다', { pulls: 10 }, { pulls: 9, days: 99 }, false],
  ['적지 않은 PR 수는 보지 않는다', { days: 7 }, { pulls: 99, days: 6 }, false],
])('알릴 때를 정한다: %s', (_, limits, waiting, due) => {
  expect(isDue(limits, waiting)).toBe(due);
});

test('PR 수와 가장 오래된 날수, 주소를 보여준다', () => {
  expect(reminderMessage('server', { pulls: 12, commits: 30, days: 9 }, 'https://x', TEXTS.ko)).toBe(
    '⏰ **server** 릴리스를 기다리는 PR이 12개 있습니다. 가장 오래된 변경은 9일 전입니다.\nhttps://x',
  );
});

test('PR 없이 바로 올린 커밋만 있으면 커밋 수를 보여준다', () => {
  expect(reminderMessage('server', { pulls: 0, commits: 3, days: 9 }, 'https://x', TEXTS.ko)).toContain('커밋이 3개');
});

const limits = { days: 7 };
test.each([
  ['둘 다 적지 않으면 아무것도 하지 않는다', { open: false, discord: true }, []],
  ['열기만', { open: true, discord: true }, ['open']],
  ['알림만', { open: false, discord: true, remind: limits }, ['remind']],
  ['둘 다 적으면 먼저 연다', { open: true, discord: true, remind: limits }, ['open', 'remind']],
  ['Discord를 끄면 알릴 곳이 없다', { open: false, discord: false, remind: limits }, []],
])('일정에 할 일을 정한다: %s', (_, config, tasks) => {
  expect(scheduledTasks(config)).toEqual(tasks);
});
