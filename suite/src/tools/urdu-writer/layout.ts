/** Break text into lines no wider than `max`, keeping the user's own line breaks. */
export function wrapLines(text: string, max: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    if (!para.trim()) { out.push(''); continue; }
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${word}` : word;
      if (!line || measure(t) <= max) line = t;
      else { out.push(line); line = word; }
    }
    out.push(line);
  }
  return out;
}
