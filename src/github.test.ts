import { expect, test } from 'vitest';
import { explainRefusal } from './github.ts';
import { TEXTS } from './texts.ts';

const REFUSED = 'GitHub Actions is not permitted to create or approve pull requests.';

test.each([
  ['릴리스 PR', `${REFUSED} - https://docs.github.com/rest/pulls/pulls#create-a-pull-request`],
  ['되돌리기 PR', `Request failed due to following response errors:\n - ${REFUSED}`],
])('PR 열기가 거부되면 원문 뒤에 App 연결을 안내한다: %s', (_, message) => {
  expect(explainRefusal(new Error(message), TEXTS.ko).message).toBe(`${message}\n${TEXTS.ko.errors.notPermitted}`);
  expect(explainRefusal(new Error(message), TEXTS.en).message).toBe(`${message}\n${TEXTS.en.errors.notPermitted}`);
});

test('다른 오류는 그대로 둔다', () => {
  const error = new Error('Resource not accessible by integration');
  expect(explainRefusal(error, TEXTS.ko)).toBe(error);
});
