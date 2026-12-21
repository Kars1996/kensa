/**
 * Turn release notes Markdown into plain one-line bullets for the update prompt.
 * Headings, images, HTML and the compare link are dropped. Links and emphasis lose their markup.
 */
export function releaseNoteLines(notes: string) {
  return notes
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !/^(#|!\[|<|\[Every commit)/.test(line))
    .map((line) =>
      line
        .replace(/^[-*]\s+/, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/(\*\*|__|`)/g, '')
        .trim()
    )
    .filter(Boolean);
}
