import { expect, test } from 'vitest';
import { checkMigrations, isMigration, migrationWarnings } from './migration.ts';
import { TEXTS } from './texts.ts';

const dir = 'user/src/main/resources/db/migration';
const file = (name: string, sql = 'SELECT 1;') => ({ path: name.includes('/') ? name : `${dir}/${name}`, sql });
const V1 = file('V1__a.sql');

test.each([
  ['db/migration/V1__a.sql', true],
  [`${dir}/V1_2.3__a b.sql`, true],
  [`${dir}/mysql/V20260101__a.sql`, true],
  [`${dir}/R__view.sql`, true],
  [`${dir}/V1_a.sql`, false],
  [`${dir}/V1__a.sql.bak`, false],
  [`${dir}/U1__a.sql`, false],
  ['db/migrations/V1__a.sql', false],
  ['mydb/migration/V1__a.sql', false],
  ['src/test/resources/db/migration/V1__a.sql', false],
])('마이그레이션 파일인지: %s', (path, expected) => {
  expect(isMigration(path)).toBe(expected);
});

test.each([
  ['수정', { before: V1, after: file('V1__a.sql', 'SELECT 2;') }, [`\`${V1.path}\`: 수정`]],
  ['삭제', { before: V1 }, [`\`${V1.path}\`: 삭제`]],
  ['이름 변경', { before: V1, after: file('V2__a.sql') }, [`\`${V1.path}\` → \`${dir}/V2__a.sql\`: 이름 변경`]],
  ['테스트 폴더로 이동', { before: V1, after: file('src/test/resources/db/migration/V1__a.sql') }, [`\`${V1.path}\`: 삭제`]],
  ['이동하며 수정', { before: V1, after: file('db/migration/V1__a.sql', '') }, [`\`${V1.path}\` → \`db/migration/V1__a.sql\`: 수정`]],
  ['내용과 이름이 같은 이동', { before: V1, after: file('db/migration/V1__a.sql') }, []],
  ['줄바꿈 문자만 변경', { before: file('V1__a.sql', 'a\nb\n'), after: file('V1__a.sql', '\uFEFFa\r\nb') }, []],
  ['새 파일', { after: V1 }, []],
  ['R__ 수정', { before: file('R__a.sql'), after: file('R__a.sql', 'DROP TABLE a;') }, []],
  ['R__ 삭제', { before: file('R__a.sql') }, []],
])('배포한 파일: %s', (_, change, changed) => {
  expect(checkMigrations([change], TEXTS.ko)).toEqual({ changed, risky: [] });
});

test('새 파일의 위험한 변경은 버전 순서로 읽는다', () => {
  const changes = [
    { after: file('V10__b.sql', 'ALTER TABLE a ADD b INT NOT NULL; ALTER TABLE c DROP d;') },
    { after: file('V9__a.sql', 'CREATE TABLE a (id INT);') },
  ];
  expect(checkMigrations(changes, TEXTS.ko)).toEqual({ changed: [], risky: [`\`${dir}/V10__b.sql\`: 컬럼 삭제`] });
});

test('경고가 없으면 비어 있고, 많으면 10개까지만 보여준다', () => {
  expect(migrationWarnings({ changed: [], risky: [] }, TEXTS.ko)).toEqual([]);
  const files = Array.from({ length: 12 }, (_, index) => `\`${index}\`: 삭제`);
  const [changed = '', risky = ''] = migrationWarnings({ changed: files, risky: ['`a`: 컬럼 삭제'] }, TEXTS.ko);
  expect(changed).toContain('12개');
  expect(changed.split('\n')).toHaveLength(12);
  expect(changed).toContain('  - 외 2개');
  expect(risky).toContain('이전 버전으로 되돌리면');
  expect(risky).toContain('\n  - `a`: 컬럼 삭제');
});

test('파일 이름이 Markdown을 깨거나 사용자를 부르지 못한다', () => {
  const path = `db/migration/V1__\`\n# @all <!-- \u202e${'가'.repeat(300)}.sql`;
  const [line = ''] = checkMigrations([{ before: file(path) }], TEXTS.ko).changed;
  expect(line).toMatch(/^`[^`\n\u202e]+`: 삭제$/);
  expect(line.length).toBeLessThan(220);
  expect(checkMigrations([{ before: file('db/migration/V1__`@all`.sql') }], TEXTS.ko).changed).toEqual(['`db/migration/V1__?@all?.sql`: 삭제']);
});
