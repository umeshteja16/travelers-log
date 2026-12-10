import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Components } from 'react-markdown';
import Mermaid from '@/components/Mermaid';
import { useEffect, useMemo } from 'react';
import type { RootContent, Root } from 'mdast';
import { headings, parseWikiLinks } from '@/lib/note-utils';

function wikiLinks() {
  return (tree: Root) => {
    function rewrite(parent: { children: RootContent[] }) {
      parent.children = parent.children.flatMap((child): RootContent[] => {
        if (child.type !== 'text') {
          if ('children' in child && child.type !== 'link' && child.type !== 'linkReference') rewrite(child);
          return [child];
        }
        const links = parseWikiLinks(child.value);
        if (!links.length) return [child];
        const result: RootContent[] = [];
        let start = 0;
        for (const link of links) {
          result.push({ type: 'text', value: child.value.slice(start, link.index) },
            { type: 'link', url: '?wiki=' + encodeURIComponent(link.target), children: [{ type: 'text', value: link.label }] });
          start = link.index + link.length;
        }
        result.push({ type: 'text', value: child.value.slice(start) });
        return result;
      });
    }
    rewrite(tree);
  };
}

function markdownComponents(ids: Map<number, string>, hiddenLine?: number, onWikiLink?: (title: string) => void): Components { return {
  pre({ children }) {
    const child = children as React.ReactElement<{ className?: string; children?: React.ReactNode }> | undefined;
    const className = child?.props?.className || '';
    const match = /language-(\w+)/.exec(className);
    if (match?.[1] === 'mermaid') {
      const code = String(child?.props?.children ?? '').replace(/\n$/, '');
      return <Mermaid chart={code} />;
    }
    return <pre>{children}</pre>;
  },
  a({ href, children }) {
    if (href?.startsWith('?wiki=')) {
      const title = decodeURIComponent(href.slice(6));
      return <a href={href} onClick={(event) => { event.preventDefault(); onWikiLink?.(title); }}>{children}</a>;
    }
    return <a href={href} target={href?.startsWith('http') ? '_blank' : undefined} rel="noreferrer">{children}</a>;
  },
  ...Object.fromEntries((['h1','h2','h3','h4','h5','h6'] as const).map(Tag => [Tag, ({ children, node }: { children?: React.ReactNode; node: { position: { start: { line: number } } } }) => {
    const id = ids.get(node.position.start.line);
    if (node.position.start.line === hiddenLine) return <span id={id} />;
    return <Tag id={id}>{children}</Tag>;
  }])),
}; }

export default function MarkdownView({ body, onWikiLink, onReady, title }: { title?: string; onReady?: () => void; body: string; onWikiLink?: (title: string) => void }) {
  useEffect(() => { onReady?.(); }, [body, onReady]);
  const outline = useMemo(() => headings(body), [body]);
  const first = outline[0];
  const hiddenLine = first?.level === 1 && first.text === title && !body.split('\n').slice(0, first.line - 1).join('').trim() ? first.line : undefined;
  const components = useMemo(() => markdownComponents(new Map(outline.map(item => [item.line, item.id])), hiddenLine, onWikiLink), [outline, hiddenLine, onWikiLink]);
  return (
    <div data-rendered><ReactMarkdown remarkPlugins={[remarkGfm, wikiLinks]} components={components}>
      {body}
    </ReactMarkdown></div>
  );
}
