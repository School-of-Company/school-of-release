import type { CheckSummary } from './checks.ts';
import { type Commit, parseChanges } from './commits.ts';
import { BREAKING } from './notes.ts';

const LARGE_COMMITS = 50;
const LARGE_FILES = 100;

/** 릴리스를 얼마나 조심해야 하는지와 그 이유를 한 줄로 적는다. */
export function riskLine(input: {
  commits: Commit[];
  fileCount: number;
  /** 위험도에 세는 점검표 문구. */
  checklist: string[];
  hasMissing: boolean;
  /** 체크 결과를 껐으면 없다. */
  checks: CheckSummary | undefined;
  /** 이미 배포한 마이그레이션 파일을 고쳤다. */
  hasChangedMigration: boolean;
  /** 새 마이그레이션에 이전 버전과 맞지 않는 변경이 있다. */
  hasRiskyMigration: boolean;
}): string {
  const isBreaking = input.commits.flatMap(parseChanges).some(({ breaking }) => breaking);
  const count = input.commits.filter(({ isMerge }) => !isMerge).length;
  const isLarge = count >= LARGE_COMMITS || input.fileCount >= LARGE_FILES;
  const reasons = [
    ...(isBreaking ? [BREAKING] : []),
    ...(input.hasMissing ? ['빠진 긴급 수정'] : []),
    ...(input.checks?.reasons ?? []),
    ...(input.hasChangedMigration ? ['배포한 마이그레이션 변경'] : []),
    ...(input.hasRiskyMigration ? ['이전 버전과 맞지 않는 마이그레이션'] : []),
    ...input.checklist.map((note) => note.trim().replace(/\s+/g, ' ')),
    ...(isLarge ? [`큰 변경(커밋 ${count}개, 파일 ${input.fileCount}개)`] : []),
  ];
  if (reasons.length === 0) return '🟢 **특이 사항이 없습니다**: 점검한 항목에 해당하는 변경이 없습니다';
  const isHigh =
    isBreaking ||
    input.hasMissing ||
    input.checks?.hasFailed ||
    input.hasChangedMigration ||
    reasons.length > 1;
  return `${isHigh ? '🔴 **주의해서 릴리스하세요**' : '🟡 **확인하고 릴리스하세요**'}: ${reasons.join(', ')}`;
}
