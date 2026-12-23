import { expect, test } from 'vitest';
import { riskyChanges } from './sql.ts';
import { TEXTS } from './texts.ts';

const NOT_NULL = '기본값 없는 `NOT NULL` 컬럼 추가';
const reasons = (...sqls: string[]) =>
  [...riskyChanges(sqls.map((sql, index) => ({ path: `V${index + 1}`, sql })), TEXTS.ko.migration)].map(([path, found]) => [path, ...found]);

test.each([
  ['DROP TABLE users;', '테이블 삭제'],
  ['drop table if exists `a`, "b" cascade', '테이블 삭제'],
  ['RENAME TABLE a TO b, c TO d;', '테이블 이름 변경'],
  ['ALTER TABLE a RENAME TO b;', '테이블 이름 변경'],
  ['ALTER TABLE a RENAME b;', '테이블 이름 변경'],
  ['ALTER TABLE users\n  DROP\n  COLUMN name;', '컬럼 삭제'],
  ['ALTER TABLE users DROP `name`, ALGORITHM=INPLACE;', '컬럼 삭제'],
  ['ALTER TABLE IF EXISTS ONLY "app"."users" DROP COLUMN IF EXISTS "name" CASCADE;', '컬럼 삭제'],
  ['ALTER TABLE ${schema}.users DROP COLUMN name;', '컬럼 삭제'],
  ['ALTER TABLE users ADD INDEX i (a, b), DROP COLUMN name;', '컬럼 삭제'],
  ['ALTER TABLE users RENAME COLUMN a TO b;', '컬럼 이름 변경'],
  ['ALTER TABLE users RENAME a TO b;', '컬럼 이름 변경'],
  ['ALTER TABLE users CHANGE COLUMN `a` `b` INT;', '컬럼 이름 변경'],
  ['ALTER TABLE users ADD COLUMN a VARCHAR(10) NOT NULL AFTER b;', NOT_NULL],
  ['ALTER TABLE users ADD `drop` DECIMAL(10, 2) NOT NULL;', NOT_NULL],
  ['ALTER TABLE users ADD (a INT, b INT NOT NULL);', NOT_NULL],
  ["ALTER TABLE users ADD a INT NOT NULL COMMENT 'default 0';", NOT_NULL],
  ['ALTER TABLE users ADD a INT NOT NULL REFERENCES b ON DELETE SET DEFAULT;', NOT_NULL],
  ['ALTER TABLE users ADD a INT; UPDATE users SET a = 1; ALTER TABLE users MODIFY a INT NOT NULL;', NOT_NULL],
  ['ALTER TABLE users ADD a INT; ALTER TABLE users ALTER COLUMN a SET NOT NULL;', NOT_NULL],
  ["INSERT INTO a VALUES ('it\\'s'); DROP TABLE users;", '테이블 삭제'],
  ["INSERT INTO a VALUES ('C:\\'); DROP TABLE users;", '테이블 삭제'],
  ["# don't\nDROP TABLE users;", '테이블 삭제'],
  ['DROP TABLE users; CREATE TABLE users (id INT);', '테이블 삭제'],
  ['DELIMITER //\nCREATE PROCEDURE p() BEGIN SELECT 1; END //\nDELIMITER ;\nDROP TABLE users;', '테이블 삭제'],
  ['CREATE TABLE event (id INT); DROP TABLE users;', '테이블 삭제'],
])('알린다: %s', (sql, reason) => {
  expect(reasons(sql)).toEqual([['V1', reason]]);
});

test.each([
  '-- DROP TABLE users;\n--DROP TABLE users;\n# DROP TABLE users;',
  '/* ALTER TABLE users\n DROP COLUMN a; */',
  '/* 밖 /* 안 */ ; DROP TABLE users; */',
  "INSERT INTO a VALUES ('; DROP TABLE users;', 'it''s; DROP TABLE users;');",
  'INSERT INTO a VALUES ("; DROP TABLE users;");',
  "SELECT E'\\'; DROP TABLE users; --';",
  'CREATE FUNCTION f() RETURNS void AS $body$ BEGIN DROP TABLE users; DROP TABLE a; END $body$ LANGUAGE plpgsql;',
  'DELIMITER $$\nCREATE PROCEDURE p() BEGIN SELECT 1; DROP TABLE users; END$$\nDELIMITER ;',
  'CREATE PROCEDURE p() BEGIN IF 1 THEN SELECT CASE WHEN 1 THEN 2 END; END IF; DROP TABLE users; END;',
  'DROP INDEX a ON users; DROP VIEW v; DROP TEMPORARY TABLE t;',
  'ALTER TABLE a DROP INDEX b, DROP KEY c, DROP PRIMARY KEY, DROP FOREIGN KEY d, DROP CONSTRAINT e CASCADE, DROP CHECK f;',
  'ALTER TABLE a DROP PARTITION p0, p1; ALTER TABLE a ALTER COLUMN b DROP DEFAULT, ALTER b DROP NOT NULL;',
  'ALTER TABLE a RENAME INDEX b TO c, RENAME KEY d TO e; ALTER TABLE a RENAME CONSTRAINT b TO c;',
  'ALTER TABLE a CHANGE b `B` BIGINT NOT NULL, MODIFY c INT NOT NULL;',
  "ALTER TABLE a ADD b INT NOT NULL DEFAULT 0, ADD c INT, ADD d VARCHAR(9) DEFAULT 'x' NOT NULL;",
  'ALTER TABLE a ADD b BIGINT NOT NULL AUTO_INCREMENT, ADD c INT AS (d + 1) STORED NOT NULL, ADD e BIGSERIAL NOT NULL;',
  'ALTER TABLE a ADD b INT CHECK (b IS NOT NULL), ADD CONSTRAINT c CHECK (d IS NOT NULL), ADD CONSTRAINT e NOT NULL f;',
  'ALTER TABLE a ADD b INT NOT NULL; ALTER TABLE a ALTER COLUMN b SET DEFAULT 0;',
  'CREATE TABLE a (id INT NOT NULL); ALTER TABLE `a` ADD b INT NOT NULL, DROP COLUMN id; DROP TABLE a;',
  'DROP TABLE IF EXISTS a; CREATE TABLE a (id INT);',
  "DROP TABLE users; INSERT INTO a VALUES ('닫지 않음);",
  '',
])('알리지 않는다: %s', (sql) => {
  expect(reasons(sql)).toEqual([]);
});

test('같은 릴리스에서 만든 테이블과 컬럼은 이전 버전이 쓰지 않으므로 알리지 않는다', () => {
  expect(reasons('CREATE TABLE a (id INT);', 'ALTER TABLE a ADD b INT NOT NULL;')).toEqual([]);
  expect(reasons('CREATE TABLE a (id INT);', 'ALTER TABLE a RENAME TO b;', 'ALTER TABLE b DROP id;')).toEqual([]);
  expect(reasons('ALTER TABLE a ADD b INT;', 'ALTER TABLE a RENAME COLUMN b TO c;', 'ALTER TABLE a DROP COLUMN c;')).toEqual([]);
});

test('한 파일의 이유는 모아서 한 번씩만 적는다', () => {
  expect(reasons('ALTER TABLE a DROP b, DROP c, ADD d INT NOT NULL;', 'SELECT 1;', 'DROP TABLE e;')).toEqual([
    ['V1', '컬럼 삭제', NOT_NULL],
    ['V3', '테이블 삭제'],
  ]);
});

test('긴 문자열이나 닫지 않은 따옴표가 많아도 멈추지 않는다', () => {
  expect(reasons(`INSERT INTO a VALUES ('${'가'.repeat(5_000_000)}'); DROP TABLE b;`)).toEqual([['V1', '테이블 삭제']]);
  expect(reasons(`'${"\\'".repeat(1_000_000)}`)).toEqual([]);
});
