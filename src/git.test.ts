import { expect, test } from 'vitest';
import { parseDiff, parseLog } from './git.ts';

test('git log 출력에서 여러 줄 본문과 머지 커밋을 구분한다', () => {
  const log = ['c\na b\nMerge pull request #1\n\n제목\n', 'b\na\nfeat: 가\n첫 줄\n\n둘째 줄\n', 'a\n\n처음\n'].join('\0');
  expect(parseLog(log)).toEqual([
    { sha: 'c', subject: 'Merge pull request #1', body: '제목', isMerge: true },
    { sha: 'b', subject: 'feat: 가', body: '첫 줄\n\n둘째 줄', isMerge: false },
    { sha: 'a', subject: '처음', body: '', isMerge: false },
  ]);
  expect(parseLog('')).toEqual([]);
});

test('git diff 출력에서 추가, 수정, 삭제, 이름 변경을 구분한다', () => {
  const diff = [
    ':000000 100644 0 b1 A', '새\n파일', ':100644 100644 a2 b2 M', '수정', ':100644 000000 a3 0 D', '삭제',
    ':100644 100644 a4 b4 R090', '옛', '새', '',
  ].join('\0');
  expect(parseDiff(diff)).toEqual([
    { after: { path: '새\n파일', blob: 'b1' } },
    { before: { path: '수정', blob: 'a2' }, after: { path: '수정', blob: 'b2' } },
    { before: { path: '삭제', blob: 'a3' } },
    { before: { path: '옛', blob: 'a4' }, after: { path: '새', blob: 'b4' } },
  ]);
  expect(parseDiff('')).toEqual([]);
});
