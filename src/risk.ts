import type { CheckSummary } from './checks.ts';
import { type Commit, parseChanges } from './commits.ts';
import type { Texts } from './texts.ts';

const LARGE_COMMITS = 50;
const LARGE_FILES = 100;

interface RiskInput {
  commits: Commit[];
  fileCount: number;
  /** 위험도에 세는 점검표 문구. */
  checklist: string[];
  /** 파일의 버전을 올리지 않아 머지해도 릴리스하지 않는다. */
  isNotRaised: boolean;
  hasMissing: boolean;
  /** 체크 결과를 껐으면 없다. */
  checks: CheckSummary | undefined;
  /** 이미 배포한 마이그레이션 파일을 고쳤다. */
  hasChangedMigration: boolean;
  /** 새 마이그레이션에 이전 버전과 맞지 않는 변경이 있다. */
  hasRiskyMigration: boolean;
}

/** 릴리스를 얼마나 조심해야 하는지와 그 이유를 한 줄로 적는다. */
export function riskLine(input: RiskInput, { risk: t }: Texts): string {
  const isBreaking = input.commits.flatMap(parseChanges).some(({ breaking }) => breaking);
  const count = input.commits.filter(({ isMerge }) => !isMerge).length;
  const isLarge = count >= LARGE_COMMITS || input.fileCount >= LARGE_FILES;
  const reasons = [
    ...(input.isNotRaised ? [t.notRaised] : []),
    ...(isBreaking ? [t.breaking] : []),
    ...(input.hasMissing ? [t.missing] : []),
    ...(input.checks?.reasons ?? []),
    ...(input.hasChangedMigration ? [t.changedMigration] : []),
    ...(input.hasRiskyMigration ? [t.riskyMigration] : []),
    ...input.checklist.map((note) => note.trim().replace(/\s+/g, ' ')),
    ...(isLarge ? [t.large(count, input.fileCount)] : []),
  ];
  if (reasons.length === 0) return t.none;
  const isHigh =
    input.isNotRaised ||
    isBreaking ||
    input.hasMissing ||
    input.checks?.hasFailed ||
    input.hasChangedMigration ||
    reasons.length > 1;
  return `${isHigh ? t.high : t.low}: ${reasons.join(', ')}`;
}
