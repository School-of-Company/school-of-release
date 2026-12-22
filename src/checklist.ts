import { matchesGlob } from 'node:path';
import type { Config } from './config.ts';

/** 바뀐 파일과 경로 패턴이 맞는 항목의 문구. 파일이 여러 개 맞아도 한 번만 나온다. */
export const findWarnings = (checklist: Config['checklist'], files: string[]): string[] =>
  checklist
    .filter(({ paths }) => files.some((file) => paths.some((pattern) => matchesGlob(file, pattern))))
    .map(({ note }) => note);
