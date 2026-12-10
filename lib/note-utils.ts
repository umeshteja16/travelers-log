import { GFM, parser } from '@lezer/markdown';

export const documentParser = parser.configure(GFM);

export function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface WikiLink { target: string; label: string; index: number; length: number; }
export function parseWikiLinks(markdown: string): WikiLink[] {
  const links: WikiLink[] = [];
  for (const match of markdown.matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)) {
    links.push({ target: match[1].trim(), label: (match[2] || match[1]).trim(), index: match.index!, length: match[0].length });
  }
  return links;
}

export function headings(markdown: string) {
  const result: { level: number; text: string; line: number; id: string }[] = [];
  const lines = markdown.split('\n');
  const used = new Set<string>();
  let line = 0;
  let offset = 0;
  documentParser.parse(markdown).iterate({ enter(node) {
    const match = /^(?:ATX|Setext)Heading([1-6])$/.exec(node.name);
    if (!match) return;
    while (offset + lines[line].length < node.from) offset += lines[line++].length + 1;
    const text = markdown.slice(node.from, node.to).replace(/^#{1,6}\s+/, '').replace(/\s+#+\s*$/, '').replace(/\n[=-]+\s*$/, '').trim();
    const base = headingId(text) || 'heading';
    let id = base;
    let suffix = 2;
    while (used.has(id)) id = base + '-' + suffix++;
    used.add(id);
    result.push({ level: Number(match[1]), text, line: line + 1, id });
  } });
  return result;
}

export function headingId(text: string) {
  return text.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-');
}
