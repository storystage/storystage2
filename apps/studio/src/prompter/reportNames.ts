/**
 * The first words of a Prompter reply or explanation, for the name of its Report flag, so a screen
 * reader tells the flags apart (D's words of 5 Dec 2026, on S7's note on #1022): "Report this
 * reply: Try a do together block, then…". Six words, cut at a word, with whitespace collapsed and
 * markdown and code marks left out; "…" only where the words were cut.
 *
 * Never used for a reported reply: its words are hidden, and so they aren't spoken in a name.
 */
const WORDS = 6;

export function reportStart(text: string): string {
  const plain = text
    // A link keeps its words.
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    // Code and emphasis marks.
    .replace(/[`*]+/g, '')
    // A heading's, a quote's or a list's mark at the start of a line.
    .replace(/^[ \t]*(?:#+|>|[-+](?=\s))[ \t]*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  const words = plain.split(' ').filter(Boolean);
  if (words.length <= WORDS) return words.join(' ');
  return `${words
    .slice(0, WORDS)
    .join(' ')
    .replace(/[,;:]+$/, '')}…`;
}
