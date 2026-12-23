import { expect, test } from 'vitest';
import { countedWarnings, findWarnings, missingWarning } from './checklist.ts';
import { TEXTS } from './texts.ts';

const checklist = [
  { paths: ['**/db/migration/**'], note: '마이그레이션' },
  { paths: ['config/**', '**/*.env.example'], note: '설정' },
  { paths: ['.github/**'], note: '워크플로' },
];

test.each([
  [['user/src/main/resources/db/migration/V1__a.sql', 'user/src/main/resources/db/migration/V2__b.sql'], ['마이그레이션']],
  [['db/migration/V1__a.sql'], ['마이그레이션']],
  [['config/configs/user.yml', '.github/workflows/ci.yml'], ['설정', '워크플로']],
  [['user/config/app.yml', 'db/migrations.md'], []],
  [[], []],
])('바뀐 파일 %j', (files, expected) => {
  expect(findWarnings(checklist, files)).toEqual(expected);
});

test('마이그레이션을 따로 경고했으면 마이그레이션 파일하고만 맞는 항목은 위험도에 세지 않는다', () => {
  const files = ['db/migration/V1__a.sql', 'config/a.yml'];
  expect(countedWarnings(checklist, files, false)).toEqual(['마이그레이션', '설정']);
  expect(countedWarnings(checklist, files, true)).toEqual(['설정']);
  expect(countedWarnings(checklist, [...files, 'db/migration/README.md'], true)).toEqual(['마이그레이션', '설정']);
});

const commit = (n: number) => ({ sha: `${n}`.padStart(40, '0'), subject: `fix(a): @all ${n}`, body: '', isMerge: false });
const branches = { from: 'develop', to: 'main' };

test('빠진 커밋이 없으면 경고하지 않는다', () => {
  expect(missingWarning([], branches, TEXTS.ko)).toEqual([]);
});

test('빠진 커밋은 10개까지 보여주고 나머지는 수만 적는다', () => {
  const [warning = ''] = missingWarning(Array.from({ length: 12 }, (_, n) => commit(n)), branches, TEXTS.ko);
  expect(warning).toContain('`develop`에 없는 `main` 커밋이 12개');
  expect(warning.split('\n')).toHaveLength(12);
  expect(warning).toContain('외 2개');
  expect(warning).not.toContain('@all');
});
