import { expect, test } from 'vitest';
import { findWarnings } from './checklist.ts';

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
