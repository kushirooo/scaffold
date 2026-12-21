export type PolicyBodyBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string };

/** Convert only plain-text `## ` lines to headings; never parse policy content as HTML. */
export function policyBodyBlocks(body: string): PolicyBodyBlock[] {
  const blocks: PolicyBodyBlock[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', text: paragraph.join('\n') });
    paragraph = [];
  };

  for (const line of body.split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      flush();
      blocks.push({ type: 'heading', text: line.slice(3) });
    } else if (!line.trim()) {
      flush();
    } else {
      paragraph.push(line);
    }
  }
  flush();
  return blocks;
}

