import type { Scheme } from './scheme.ts';

const PATTERNS: Record<string, string> = {
  YYYY: '\\d{4}',
  YY: '\\d{2}',
  MM: '(?:0[1-9]|1[0-2])',
  DD: '(?:0[1-9]|[12]\\d|3[01])',
  N: '[1-9]\\d*',
};

/** 형식을 토큰과 구분자로 나눈다. 태그를 앞에서부터 비교하므로 연, 월, 일 순서만 받는다. */
export function parseFormat(format: string): string[] {
  const parts = format.match(/YYYY|YY|MM|DD|N|[.-]/g) ?? [];
  if (parts.join('') !== format) {
    throw new Error('YYYY, YY, MM, DD, N과 구분자 `.`, `-`만 쓸 수 있습니다.');
  }
  const tokens = parts.filter((part) => part in PATTERNS).join(' ');
  if (!/^YY(YY)?( MM( DD)?)? N$/.test(tokens)) {
    throw new Error('연, 월, 일 순서로 적고 N으로 끝나야 합니다. 예: YYYYMMDD.N');
  }
  if (!/[^.-][.-]N$/.test(format) || /^[.-]|[.-]{2}/.test(format)) {
    throw new Error('구분자는 토큰 사이에 하나씩만 쓰고, N 앞에는 꼭 있어야 합니다. 예: YYYYMMDD.N');
  }
  return parts;
}

/** 배포하는 사람의 날짜와 맞도록 한국 시간을 쓴다. 러너의 시간대는 UTC다. */
function koreanDate(now: Date): Record<string, string> {
  const [year = '', month = '', day = ''] = new Date(now.getTime() + 9 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)
    .split('-');
  return { YYYY: year, YY: year.slice(2), MM: month, DD: day };
}

export function calver(format: string): Scheme {
  const parts = parseFormat(format);
  const source = parts.map((part) => (part in PATTERNS ? `(${PATTERNS[part]})` : `\\${part}`)).join('');
  const pattern = new RegExp(`^v${source}$`);
  const numbers = (tag: string) => pattern.exec(tag)?.slice(1).map(Number) ?? [];

  return {
    isVersion: (tag) => pattern.test(tag),
    compare(a, b) {
      const right = numbers(b);
      return numbers(a).map((value, index) => value - (right[index] ?? 0)).find((diff) => diff !== 0) ?? 0;
    },
    next({ tags, now }) {
      const date = koreanDate(now);
      const prefix = `v${parts.slice(0, -1).map((part) => date[part] ?? part).join('')}`;
      const used = tags
        .filter((tag) => tag.startsWith(prefix) && pattern.test(tag))
        .map((tag) => Number(tag.slice(prefix.length)));
      return `${prefix}${Math.max(0, ...used) + 1}`;
    },
  };
}
