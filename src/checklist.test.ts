import { expect, test } from 'vitest';
import { findWarnings, missingWarning } from './checklist.ts';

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

const commit = (n: number) => ({ sha: `${n}`.padStart(40, '0'), subject: `fix(a): @all ${n}`, body: '', isMerge: false });
const branches = { from: 'develop', to: 'main' };

test('빠진 커밋이 없으면 경고하지 않는다', () => {
  expect(missingWarning([], branches)).toEqual([]);
});

test('빠진 커밋은 10개까지 보여주고 나머지는 수만 적는다', () => {
  const [warning = ''] = missingWarning(Array.from({ length: 12 }, (_, n) => commit(n)), branches);
  expect(warning).toContain('`develop`에 없는 `main` 커밋이 12개');
  expect(warning.split('\n')).toHaveLength(12);
  expect(warning).toContain('외 2개');
  expect(warning).not.toContain('@all');
});
