import { parse } from 'yaml';
import { parseFormat } from './calver.ts';

export const CONFIG_PATH = '.github/school-of-release.yml';

export type Level = 'major' | 'minor' | 'patch';
export type NotesStyle = 'scope' | 'type' | 'list' | 'summary';
export type Language = 'ko' | 'en';

/** 켜고 끄기만 하는 기능과 기본값. */
const SWITCHES = {
  /** 릴리스 PR의 위험도 신호등. */
  risk: true,
  /** 위험도에 체크 결과를 넣는다. */
  checks: true,
  /** 빠진 긴급 수정 경고. */
  hotfix: true,
  /** 위험한 마이그레이션 경고. */
  migration: true,
  /** 릴리스에 포함된 PR에 버전을 댓글로 남긴다. */
  comment: false,
  /** Discord 알림. 웹훅이 있어야 보낸다. */
  discord: true,
  /** 일정에 맞춰 릴리스 PR을 연다. */
  open: false,
};

interface CommonConfig extends Record<keyof typeof SWITCHES, boolean> {
  notes: NotesStyle;
  /** 봇이 GitHub와 Discord에 쓰는 문구의 언어. */
  language: Language;
  /** `from` 이 없으면 수동 릴리스만 쓴다. `to` 가 없으면 레포의 기본 브랜치다. */
  branches: { from?: string; to?: string };
  checklist: { paths: string[]; note: string }[];
  /** semver 전용. 버전을 그대로 읽을 JSON 파일의 경로. 없으면 커밋으로 계산한다. */
  file?: string;
  /** 끝나면 릴리스 PR에 결과를 반영할 테스트 workflow 의 이름. */
  ci: string[];
  /** 끝나면 결과를 알릴 배포 workflow 의 이름. */
  deploy: string[];
  /** 배포가 성공한 뒤 확인할 주소와 시간. 없으면 확인하지 않는다. */
  health?: { url: string; minutes: number };
  /** 일정으로 실행할 때 릴리스가 이 기준을 넘게 밀렸으면 알린다. */
  remind?: { pulls?: number; days?: number };
}

export type Config = CommonConfig &
  ({ scheme: 'calver'; format: string } | { scheme: 'semver'; bump: Map<string, Level> });

const NOTES: readonly string[] = ['scope', 'type', 'list', 'summary'];
const LANGUAGES: readonly string[] = ['ko', 'en'];
const LEVELS: readonly string[] = ['major', 'minor', 'patch'];
/** 확인하는 동안 Actions 시간을 쓰고, 공용 workflow 는 10분이 지나면 멈춘다. */
const MAX_HEALTH_MINUTES = 5;

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

/** 설정 파일을 읽는다. 틀린 곳을 한 번에 고칠 수 있게 문제를 모두 모아서 던진다. */
export function parseConfig(text: string): Config {
  let raw: unknown;
  try {
    raw = parse(text);
  } catch (error) {
    throw new Error(`설정 파일이 올바른 YAML이 아닙니다: ${(error as Error).message}`);
  }
  if (!isFields(raw)) throw new Error('설정 파일이 비어 있거나 `키: 값` 형식이 아닙니다.');

  const problems: string[] = [];
  const checkKeys = (fields: Fields, allowed: string[], prefix = '') => {
    for (const key of Object.keys(fields)) {
      if (!allowed.includes(key)) {
        problems.push(`\`${prefix}${key}\`: 모르는 키입니다. 쓸 수 있는 키: ${allowed.join(', ')}`);
      }
    }
  };

  checkKeys(raw, [
    ...['version', 'scheme', 'format', 'bump', 'file', 'notes', 'language', 'branches', 'checklist'],
    ...['ci', 'deploy', 'health', 'remind'],
    ...Object.keys(SWITCHES),
  ]);
  if (raw.version !== 1) problems.push('`version`: 1이어야 합니다.');
  if (raw.scheme !== 'calver' && raw.scheme !== 'semver') {
    problems.push('`scheme`: calver 또는 semver여야 합니다.');
  }

  const notes = raw.notes ?? 'scope';
  if (!NOTES.includes(notes as string)) problems.push(`\`notes\`: ${NOTES.join(', ')} 중 하나여야 합니다.`);

  const language = raw.language ?? 'ko';
  if (!LANGUAGES.includes(language as string)) {
    problems.push(`\`language\`: ${LANGUAGES.join(', ')} 중 하나여야 합니다.`);
  }

  const format = raw.format ?? 'YYYYMMDD.N';
  if (raw.scheme === 'semver' && raw.format !== undefined) {
    problems.push('`format`: calver에서만 쓸 수 있습니다.');
  } else if (!isText(format)) {
    problems.push('`format`: 문자열이어야 합니다.');
  } else {
    try {
      parseFormat(format);
    } catch (error) {
      problems.push(`\`format\`: ${(error as Error).message}`);
    }
  }

  const branches = raw.branches ?? {};
  if (!isFields(branches)) {
    problems.push('`branches`: `from`과 `to`를 적어야 합니다.');
  } else {
    checkKeys(branches, ['from', 'to'], 'branches.');
    for (const key of ['from', 'to']) {
      if (branches[key] !== undefined && !isText(branches[key])) {
        problems.push(`\`branches.${key}\`: 브랜치 이름이어야 합니다.`);
      }
    }
    if (isText(branches.from) && branches.from === branches.to) {
      problems.push('`branches`: `from`과 `to`는 서로 달라야 합니다.');
    }
  }

  const bump = new Map<string, Level>([
    ['feat', 'minor'],
    ['add', 'minor'],
  ]);
  if (raw.scheme === 'calver' && raw.bump !== undefined) {
    problems.push('`bump`: semver에서만 쓸 수 있습니다.');
  } else if (!isFields(raw.bump ?? {})) {
    problems.push('`bump`: `update: minor`처럼 적어야 합니다.');
  } else {
    for (const [type, level] of Object.entries((raw.bump ?? {}) as Fields)) {
      if (LEVELS.includes(level as string)) bump.set(type.toLowerCase(), level as Level);
      else problems.push(`\`bump.${type}\`: ${LEVELS.join(', ')} 중 하나여야 합니다.`);
    }
  }

  if (raw.scheme === 'calver' && raw.file !== undefined) {
    problems.push('`file`: semver에서만 쓸 수 있습니다.');
  } else if (raw.file !== undefined && !isText(raw.file)) {
    problems.push('`file`: 버전을 읽을 JSON 파일의 경로여야 합니다. 예: `file: app.json`');
  }

  const checklist = raw.checklist ?? [];
  if (!Array.isArray(checklist)) {
    problems.push('`checklist`: 목록이어야 합니다.');
  } else {
    checklist.forEach((item: unknown, index) => {
      const name = `checklist[${index}]`;
      if (!isFields(item)) {
        problems.push(`\`${name}\`: \`paths\`와 \`note\`를 적어야 합니다.`);
        return;
      }
      checkKeys(item, ['paths', 'note'], `${name}.`);
      if (!Array.isArray(item.paths) || item.paths.length === 0 || !item.paths.every(isText)) {
        problems.push(`\`${name}.paths\`: 경로 패턴이 하나 이상 있는 목록이어야 합니다.`);
      }
      if (!isText(item.note)) problems.push(`\`${name}.note\`: 보여줄 문구를 적어야 합니다.`);
    });
  }

  const switches: Fields = { ...SWITCHES };
  for (const key of Object.keys(SWITCHES)) {
    if (raw[key] === undefined) continue;
    if (typeof raw[key] !== 'boolean') problems.push(`\`${key}\`: true 또는 false여야 합니다.`);
    switches[key] = raw[key];
  }
  if (switches.open === true && isFields(branches) && branches.from === undefined) {
    problems.push('`open`: 릴리스 PR을 보낼 브랜치를 `branches.from`에 적어야 합니다.');
  }

  const { ci, deploy } = Object.fromEntries(
    ['ci', 'deploy'].map((key) => {
      const names = raw[key] ?? [];
      if (Array.isArray(names) && names.every(isText)) return [key, names];
      problems.push(`\`${key}\`: workflow 이름의 목록이어야 합니다. 예: \`${key}: [${key === 'ci' ? 'CI' : 'CD'}]\``);
      return [key, []];
    }),
  ) as Pick<Config, 'ci' | 'deploy'>;
  for (const name of deploy.filter((name) => ci.includes(name))) {
    problems.push(`\`deploy\`: \`${name}\`은(는) \`ci\`에도 있습니다. 한쪽에만 적으세요.`);
  }

  let health: Config['health'];
  if (raw.health !== undefined && !isFields(raw.health)) {
    problems.push('`health`: `url`을 적어야 합니다. 끄려면 `health`를 지우세요.');
  } else if (raw.health) {
    const { url, minutes = 3 } = raw.health;
    checkKeys(raw.health, ['url', 'minutes'], 'health.');
    if (!isText(url) || !/^https?:\/\//i.test(url) || !URL.canParse(url)) {
      problems.push('`health.url`: http 또는 https 주소여야 합니다.');
    }
    if (!Number.isInteger(minutes) || (minutes as number) < 1 || (minutes as number) > MAX_HEALTH_MINUTES) {
      problems.push(`\`health.minutes\`: 1부터 ${MAX_HEALTH_MINUTES}까지의 정수여야 합니다.`);
    }
    if (deploy.length === 0) {
      problems.push('`health`: 배포 workflow의 이름을 `deploy`에 적어야 합니다. 예: `deploy: [CD]`');
    }
    health = { url, minutes } as Config['health'];
  }

  const { remind } = raw;
  if (remind !== undefined) {
    if (!isFields(remind) || (remind.pulls === undefined && remind.days === undefined)) {
      problems.push('`remind`: `pulls`와 `days` 중 하나 이상을 적어야 합니다. 끄려면 `remind`를 지우세요.');
    }
    if (isFields(remind)) {
      checkKeys(remind, ['pulls', 'days'], 'remind.');
      for (const key of ['pulls', 'days']) {
        const value = remind[key];
        if (value !== undefined && !(Number.isInteger(value) && (value as number) > 0)) {
          problems.push(`\`remind.${key}\`: 1 이상의 정수여야 합니다.`);
        }
      }
    }
  }

  if (problems.length > 0) {
    throw new Error(`설정 파일을 고쳐야 합니다.\n${problems.map((problem) => `- ${problem}`).join('\n')}`);
  }

  const common = { ...switches, notes, language, branches, checklist, file: raw.file, ci, deploy, health, remind } as CommonConfig;
  return raw.scheme === 'calver'
    ? { ...common, scheme: 'calver', format: format as string }
    : { ...common, scheme: 'semver', bump };
}
