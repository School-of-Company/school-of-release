import { execFileSync } from 'node:child_process';
import { expect, test } from 'vitest';

// 러너는 node_modules 없이 dist 만 실행하므로 묶은 결과물을 직접 돌려 본다.
test('묶은 결과물이 실행된다', () => {
  const output = execFileSync(process.execPath, ['dist/index.cjs'], { encoding: 'utf8' });
  expect(output).toContain('school-of-release');
});
