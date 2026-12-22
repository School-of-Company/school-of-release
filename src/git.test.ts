import { expect, test } from 'vitest';
import { parseLog } from './git.ts';

test('git log 출력에서 여러 줄 본문과 머지 커밋을 구분한다', () => {
  const log = ['c\na b\nMerge pull request #1\n\n제목\n', 'b\na\nfeat: 가\n첫 줄\n\n둘째 줄\n', 'a\n\n처음\n'].join('\0');
  expect(parseLog(log)).toEqual([
    { sha: 'c', subject: 'Merge pull request #1', body: '제목', isMerge: true },
    { sha: 'b', subject: 'feat: 가', body: '첫 줄\n\n둘째 줄', isMerge: false },
    { sha: 'a', subject: '처음', body: '', isMerge: false },
  ]);
  expect(parseLog('')).toEqual([]);
});
