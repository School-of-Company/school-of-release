import type { Texts } from './texts.ts';

// 주석, 문자열, 따옴표로 감싼 이름, 단어를 한 덩어리씩 읽는다. DB마다 달라서 두 방식으로 읽는다.
const MYSQL =
  /--[^\r\n]*|#[^\r\n]*|\/\*[\s\S]*?\*\/|'[^'\\]*(?:(?:''|\\[\s\S])[^'\\]*)*'|"[^"\\]*(?:(?:""|\\[\s\S])[^"\\]*)*"|`[^`]*(?:``[^`]*)*`|\/\/|\$\$|\/\*|\*\/|(?:[\p{L}\p{N}_]|\$\{[^}]*\}|\$(?=[\p{L}\p{N}_]))+|\S/gu;
const POSTGRES =
  /--[^\r\n]*|\/\*[\s\S]*?\*\/|[eE]'[^'\\]*(?:(?:''|\\[\s\S])[^'\\]*)*'|'[^']*(?:''[^']*)*'|"[^"]*(?:""[^"]*)*"|(\$(?:[\p{L}_][\p{L}\p{N}_]*)?\$)[\s\S]*?\1|\/\/|\$\$|\/\*|\*\/|(?:[\p{L}\p{N}_]|\$\{[^}]*\}|\$(?=[\p{L}\p{N}_]))+|\S/gu;

/**
 * SQL을 문장으로 나눈다. 토큰 사이는 한 칸이고, 단어는 대문자, 문자열은 `'`, 따옴표로 감싼 이름은 앞에 `` ` `` 이 붙는다.
 * 이 방식으로 읽을 수 없는 SQL이면 undefined다.
 */
function read(sql: string, tokens: RegExp): string[] | undefined {
  const parts: string[][] = [[]];
  for (const [token] of sql.matchAll(tokens)) {
    if (/^(?:--|#.|\/\*.)/s.test(token)) continue;
    // 닫지 않은 따옴표나 주석, 이 DB에 없는 문법.
    if (/^(?:['"`#]|\/\*|\*\/)$/.test(token) || (token === '$$' && tokens === POSTGRES)) return undefined;
    // `//` 와 `$$` 는 DELIMITER 로 자주 쓰는 구분자다.
    if (token === ';' || token === '//' || token === '$$') parts.push([]);
    else if (/'$|^\$.*\$$/s.test(token)) parts.at(-1)?.push("'");
    else if (/^["`]/.test(token)) parts.at(-1)?.push(`\`${token.slice(1, -1).replace(/[^\p{L}\p{N}_]/gu, '_').toUpperCase()}`);
    else parts.at(-1)?.push(token.length > 1 ? token.replace(/[${}]/g, '_').toUpperCase() : token.toUpperCase());
  }

  // 프로시저 본문은 언제 실행되는지 알 수 없어 BEGIN 부터 짝이 맞는 END 까지 뺀다.
  let depth = 0;
  return parts
    .map((part) => part.join(' '))
    .filter((statement) => {
      const isBody =
        depth > 0 || /^CREATE (?!(?:\w+ ){0,4}TABLE )(?:.* )?(?:PROCEDURE|FUNCTION|TRIGGER|EVENT) /.test(statement);
      if (!isBody) return statement !== '';
      const opened = ` ${statement} `.match(/(?<! END) (?:BEGIN|CASE)(?= )/g)?.length ?? 0;
      const closed = ` ${statement} `.match(/ END(?= )(?! (?:IF|LOOP|WHILE|REPEAT) )/g)?.length ?? 0;
      depth = Math.max(0, depth + opened - closed);
      return false;
    });
}

/** 어느 DB인지 모르므로, 두 방식으로 모두 읽히면 양쪽에 다 있는 문장만 믿는다. */
function statementsOf(sql: string): string[] {
  const [mysql, postgres] = [read(sql, MYSQL), read(sql, POSTGRES)];
  if (!mysql || !postgres) return mysql ?? postgres ?? [];
  const common = new Set(postgres);
  return mysql.filter((statement) => common.has(statement));
}

/** 괄호 밖의 쉼표로 나눈다. */
function splitItems(text: string): string[] {
  const items: string[][] = [[]];
  let depth = 0;
  for (const token of text.split(' ')) {
    if (token === '(') depth += 1;
    if (token === ')') depth -= 1;
    if (token === ',' && depth === 0) items.push([]);
    else items.at(-1)?.push(token);
  }
  return items.map((item) => item.join(' '));
}

function withoutParens(text: string): string {
  let depth = 0;
  return text
    .split(' ')
    .filter((token) => {
      if (token === '(') depth += 1;
      if (token === ')') depth -= 1;
      return depth === 0 && token !== ')';
    })
    .join(' ');
}

const NAME = "([^ ,()']+(?: \\. [^ ,()']+)*)";
const CREATE_TABLE = new RegExp(`^CREATE (?:\\w+ ){0,4}TABLE (?:IF NOT EXISTS )?${NAME}`);
const DROP_TABLE = /^DROP TABLES? (IF EXISTS )?(.+?)(?: RESTRICT| CASCADE)?$/;
const RENAME_TABLE = /^RENAME TABLES? (?:IF EXISTS )?(.+)$/;
const ALTER_TABLE = new RegExp(
  `^ALTER (?:(?:ONLINE|OFFLINE|IGNORE) )*TABLE (?:IF EXISTS )?(?:ONLY )?${NAME} (?:\\* )?(?:(?:WAIT \\d+|NOWAIT) )?(.+)$`,
);
const ADD = /^ADD (?:COLUMN )?(?:IF NOT EXISTS )?(.+)$/;
const DEFINITION = new RegExp(`^(?!(?:CONSTRAINT|CHECK|NOT) )${NAME} (.+)$`);
const DROP = new RegExp(`^DROP (?:COLUMN )?(?:IF EXISTS )?${NAME}(?: RESTRICT| CASCADE)?$`);
const RENAME_COLUMN = new RegExp(`^RENAME (?:COLUMN )?(?:IF EXISTS )?${NAME} TO ${NAME}$`);
const RENAME_TO = new RegExp(`^RENAME (?:(?:TO|AS|=) )?${NAME}$`);
const CHANGE = new RegExp(`^CHANGE (?:COLUMN )?(?:IF EXISTS )?${NAME} ${NAME} (.+)$`);
const MODIFY = new RegExp(`^MODIFY (?:COLUMN )?(?:IF EXISTS )?${NAME} (.+)$`);
const ALTER_COLUMN = new RegExp(`^ALTER (?:COLUMN )?${NAME} (SET|DROP) (NOT NULL|DEFAULT)`);

/** 스키마와 따옴표를 뺀 이름. */
const nameOf = (name = '') => name.split(' . ').at(-1)?.replace(/^`/, '') ?? '';

function columnOf(definition: string) {
  const text = ` ${withoutParens(definition)} `;
  return {
    isNotNull: text.includes(' NOT NULL '),
    hasDefault: /(?<! SET) (?:DEFAULT|AUTO_INCREMENT|GENERATED|AS|(?:BIG|SMALL)?SERIAL) /.test(text),
  };
}

/**
 * 이전 버전의 코드가 오류를 낼 수 있는 변경을 파일마다 모은다. 파일은 실행되는 순서로 받는다.
 * 이번에 만든 테이블과 컬럼은 이전 버전이 쓰지 않으므로 뺀다. 판단할 수 없는 SQL은 알리지 않는다.
 */
export function riskyChanges(files: { path: string; sql: string }[], t: Texts['migration']): Map<string, Set<string>> {
  let found: { path: string; reason: string; ifExists?: string }[] = [];
  const created = new Set<string>();
  const added = new Map<string, { path: string; isNotNull: boolean; hasDefault: boolean }>();

  for (const { path, sql } of files) {
    const report = (reason: string) => found.push({ path, reason });
    const renameTable = (from: string, to: string) => {
      if (created.has(from)) created.add(to);
      else report(t.tableRenamed);
    };

    const alter = (table: string, action: string) => {
      const key = (column = '') => `${table}.${nameOf(column)}`;
      const update = (column: string | undefined, state: object) => {
        const old = added.get(key(column));
        if (old) added.set(key(column), { ...old, ...state, path });
      };
      const renameColumn = (from: string | undefined, to: string | undefined) => {
        const old = added.get(key(from));
        if (!old) return report(t.columnRenamed);
        added.delete(key(from));
        added.set(key(to), old);
      };
      let match: RegExpExecArray | null;
      if ((match = ADD.exec(action))) {
        const [, body = ''] = match;
        for (const item of body.startsWith('( ') ? splitItems(body.slice(2, -2)) : [body]) {
          const [, column, definition] = DEFINITION.exec(item) ?? [];
          if (column && definition) added.set(key(column), { path, ...columnOf(definition) });
        }
      } else if ((match = DROP.exec(action))) {
        if (!added.delete(key(match[1]))) report(t.columnDropped);
      } else if ((match = RENAME_COLUMN.exec(action))) {
        renameColumn(match[1], match[2]);
      } else if ((match = RENAME_TO.exec(action))) {
        renameTable(table, nameOf(match[1]));
      } else if ((match = CHANGE.exec(action))) {
        if (nameOf(match[1]) !== nameOf(match[2])) renameColumn(match[1], match[2]);
        update(match[2], columnOf(match[3] ?? ''));
      } else if ((match = MODIFY.exec(action))) {
        update(match[1], columnOf(match[2] ?? ''));
      } else if ((match = ALTER_COLUMN.exec(action))) {
        update(match[1], { [match[3] === 'DEFAULT' ? 'hasDefault' : 'isNotNull']: match[2] === 'SET' });
      }
    };

    for (const statement of statementsOf(sql)) {
      let match: RegExpExecArray | null;
      if ((match = CREATE_TABLE.exec(statement))) {
        const table = nameOf(match[1]);
        created.add(table);
        // `DROP TABLE IF EXISTS` 뒤에 바로 만드는 테이블은 원래 있었는지 알 수 없다.
        found = found.filter(({ ifExists }) => ifExists !== table);
      } else if ((match = DROP_TABLE.exec(statement))) {
        for (const table of splitItems(match[2] ?? '').map(nameOf)) {
          if (!created.has(table)) found.push({ path, reason: t.tableDropped, ...(match[1] && { ifExists: table }) });
        }
      } else if ((match = RENAME_TABLE.exec(statement))) {
        for (const item of splitItems(match[1] ?? '')) {
          const [from, to] = item.split(' TO ');
          if (from && to) renameTable(nameOf(from), nameOf(to));
        }
      } else if ((match = ALTER_TABLE.exec(statement))) {
        const table = nameOf(match[1]);
        for (const action of splitItems(match[2] ?? '')) {
          if (!created.has(table) || RENAME_TO.test(action)) alter(table, action);
        }
      }
    }
  }

  for (const { path, isNotNull, hasDefault } of added.values()) {
    if (isNotNull && !hasDefault) found.push({ path, reason: t.notNullAdded });
  }
  const reasons = new Map<string, Set<string>>();
  for (const { path } of files) {
    const own = found.filter((item) => item.path === path).map(({ reason }) => reason);
    if (own.length > 0) reasons.set(path, new Set(own));
  }
  return reasons;
}
