const BLOCK = /<!-- school-of-release:start (\S+) -->[\s\S]*?<!-- school-of-release:end -->/;

/** 봇이 마지막으로 계산한 버전. 제목이 이것과 다르면 사람이 고친 것이다. */
export const botVersionIn = (body: string): string | undefined => BLOCK.exec(body)?.[1];

/** 본문에서 봇이 쓴 부분만 바꾼다. 처음이면 사람이 쓴 글 아래에 붙인다. */
export function writeNotes(body: string, version: string, notes: string): string {
  const block = [
    `<!-- school-of-release:start ${version} -->`,
    notes.replaceAll('<!--', '&lt;!--'),
    '<!-- school-of-release:end -->',
  ].join('\n');
  // 노트에 든 `$&` 같은 글자가 치환 문법으로 읽히지 않게 함수로 넘긴다.
  if (BLOCK.test(body)) return body.replace(BLOCK, () => block);
  return body.trim() === '' ? block : `${body.trimEnd()}\n\n${block}`;
}
