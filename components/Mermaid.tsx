'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

let mermaidPromise: ReturnType<typeof loadMermaid> | null = null;

async function loadMermaid() {
  const { default: mermaid } = await import('mermaid');
  mermaid.initialize({
    startOnLoad: false,
    theme: 'dark',
    layout: 'dagre',
    look: 'classic',
    htmlLabels: false,
    securityLevel: 'strict',
    fontFamily: 'Inter, system-ui, sans-serif',
    themeVariables: {
      background: '#0a0a0f',
      primaryColor: '#1c1c26',
      primaryTextColor: '#e8e8ec',
      primaryBorderColor: '#7a6535',
      lineColor: '#4a4a56',
      secondaryColor: '#12121a',
      tertiaryColor: '#12121a',
      textColor: '#c8c8d2',
    },
  });
  return mermaid;
}

export default function Mermaid({ chart }: { chart: string }) {
  const rawId = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSvg(null);
    setError(null);
    if (!mermaidPromise) mermaidPromise = loadMermaid();
    mermaidPromise
      .then((mermaid) => mermaid.render(`mmd-${rawId}`, chart))
      .then(({ svg }) => {
        if (!cancelled) setSvg(svg);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [chart, rawId]);

  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const diagram = host.current?.querySelector('svg.flowchart');
    if (!(diagram instanceof SVGSVGElement)) return;
    // Measure after insertion so translated nodes and edge labels are included.
    const bounds = diagram.getBBox();
    if (bounds.width && bounds.height) {
      const pad = 8;
      const width = bounds.width + pad * 2;
      diagram.setAttribute('viewBox', [bounds.x - pad, bounds.y - pad, width, bounds.height + pad * 2].join(' '));
      diagram.style.maxWidth = width + 'px';
    }
  }, [svg]);
  if (error) return <pre className="tl-mermaid-error mono">{error}</pre>;
  if (!svg) return <div className="tl-mermaid-loading mono">rendering diagram…</div>;
  return <div ref={host} className="tl-mermaid" dangerouslySetInnerHTML={{ __html: svg }} />;
}
