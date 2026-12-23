import { basename } from 'node:path/posix';
import { riskyChanges } from './sql.ts';

const VERSIONED = /(?:^|\/)db\/migration\/(?:.*\/)?V\d+(?:[._]\d+)*__[^/]*\.sql$/s;
const REPEATABLE = /(?:^|\/)db\/migration\/(?:.*\/)?R__[^/]*\.sql$/s;
/** 배포에 들어가지 않는 테스트용 파일. */
const TEST = /(?:^|\/)src\/test\//;
const MAX_FILES = 10;
const MAX_PATH = 200;

export interface FileText {
  path: string;
  sql: string;
}

/** 이전 버전과 비교해 바뀐 파일. 새 파일은 `before` 가, 지운 파일은 `after` 가 없다. */
export interface FileChange {
  before?: FileText;
  after?: FileText;
}

/** 경고할 파일과 이유를 적은 줄. */
export interface MigrationCheck {
  /** 이미 배포한 파일의 수정, 삭제, 이름 변경. */
  changed: string[];
  /** 새 파일에 있는, 이전 버전의 코드가 오류를 낼 수 있는 변경. */
  risky: string[];
}

const isVersioned = (path: string) => VERSIONED.test(path) && !TEST.test(path);
export const isMigration = (path: string) => isVersioned(path) || (REPEATABLE.test(path) && !TEST.test(path));

/** 경로는 PR에서 온다. 코드 표시를 깨는 글자를 바꿔 Markdown이나 멘션으로 읽히지 않게 한다. */
function code(path: string): string {
  const letters = [...path.replace(/[`\p{C}\p{Zl}\p{Zp}]/gu, '?')];
  return `\`${letters.length > MAX_PATH ? `…${letters.slice(-MAX_PATH).join('')}` : letters.join('')}\``;
}

/** Flyway 체크섬은 BOM과 줄바꿈 문자의 차이를 세지 않는다. */
const linesOf = (sql: string) => sql.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n$/, '');

function changedLine({ before, after }: FileChange): string | undefined {
  if (!before || !isVersioned(before.path)) return undefined;
  const isRenamed = after && basename(before.path) !== basename(after.path);
  if (!after || (!isRenamed && !isMigration(after.path))) return `${code(before.path)}: 삭제`;
  // Flyway 는 폴더를 비교하지 않으므로 이름과 내용이 같은 이동은 문제가 아니다.
  if (!isRenamed && linesOf(before.sql) === linesOf(after.sql)) return undefined;
  const paths = before.path === after.path ? [before.path] : [before.path, after.path];
  return `${paths.map(code).join(' → ')}: ${isRenamed ? '이름 변경' : '수정'}`;
}

export function checkMigrations(changes: FileChange[]): MigrationCheck {
  const added = changes
    .filter(({ before }) => !before || !isMigration(before.path))
    .flatMap(({ after }) => (after && isMigration(after.path) ? [after] : []))
    .sort((a, b) => basename(a.path).localeCompare(basename(b.path), 'en', { numeric: true }));
  return {
    changed: changes.map(changedLine).filter((line) => line !== undefined),
    risky: [...riskyChanges(added)].map(([path, reasons]) => `${code(path)}: ${[...reasons].join(', ')}`),
  };
}

const list = (title: string, lines: string[]) =>
  lines.length === 0
    ? []
    : [
        [
          title,
          ...lines.slice(0, MAX_FILES).map((line) => `  - ${line}`),
          ...(lines.length > MAX_FILES ? [`  - 외 ${lines.length - MAX_FILES}개`] : []),
        ].join('\n'),
      ];

export const migrationWarnings = ({ changed, risky }: MigrationCheck): string[] => [
  ...list(
    `이미 배포한 마이그레이션 파일 ${changed.length}개가 바뀌었습니다. Flyway 검증에 실패해 서버가 시작되지 않을 수 있습니다. 원래대로 되돌리고 새 파일을 추가하세요.`,
    changed,
  ),
  ...list(
    `새 마이그레이션 파일 ${risky.length}개에 이전 버전과 맞지 않는 변경이 있습니다. 배포한 뒤 이전 버전으로 되돌리면 이전 코드가 오류를 낼 수 있습니다.`,
    risky,
  ),
];
