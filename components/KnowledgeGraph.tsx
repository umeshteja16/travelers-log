'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { forceCenter, forceLink, forceManyBody, forceSimulation, type SimulationNodeDatum } from 'd3-force';
import { IconStar } from '@/components/Icons';

interface GraphNode extends SimulationNodeDatum { id: string; title: string; favorite: boolean; tags: string[]; }
interface GraphConnection { source: string; target: string; }
interface GraphLink { source: string | GraphNode; target: string | GraphNode; }

export default function KnowledgeGraph({ nodes: sourceNodes, links: sourceLinks, onOpen }: { nodes: GraphNode[]; links: GraphConnection[]; onOpen: (id: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [showIsolated, setShowIsolated] = useState(true);
  const [tag, setTag] = useState('');

  const { visibleNodes, visibleLinks } = useMemo(() => {
    const filtered = sourceNodes.filter(node => (!favoritesOnly || node.favorite) && (!tag || node.tags.includes(tag)));
    const ids = new Set(filtered.map(node => node.id));
    const visibleLinks = sourceLinks.filter(link => ids.has(link.source) && ids.has(link.target));
    const connected = new Set(visibleLinks.flatMap(link => [link.source, link.target]));
    return { visibleNodes: showIsolated ? filtered : filtered.filter(node => connected.has(node.id)), visibleLinks };
  }, [favoritesOnly, showIsolated, sourceLinks, sourceNodes, tag]);

  useEffect(() => {
    const element = canvas.current; if (!element) return;
    const context = element.getContext('2d'); if (!context) return;
    const width = element.clientWidth; const height = element.clientHeight; const ratio = devicePixelRatio || 1;
    element.width = width * ratio; element.height = height * ratio; context.scale(ratio, ratio);
    const nodes = visibleNodes.map(node => ({ ...node }));
    const links: GraphLink[] = visibleLinks.map(link => ({ ...link }));
    const draw = () => {
      context.clearRect(0, 0, width, height);
      const isDark = document.documentElement.dataset.theme === 'dark';
      context.strokeStyle = isDark ? 'rgba(239, 227, 205, 0.16)' : 'rgba(32, 30, 29, 0.14)';
      context.lineWidth = 1.2;
      for (const link of links) {
        const a = link.source as GraphNode; const b = link.target as GraphNode;
        context.beginPath(); context.moveTo(a.x || 0, a.y || 0); context.lineTo(b.x || 0, b.y || 0); context.stroke();
      }
      for (const node of nodes) {
        context.beginPath();
        context.fillStyle = node.favorite ? '#c67139' : '#7a8a5e';
        context.arc(node.x || 0, node.y || 0, node.favorite ? 7 : 5, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = isDark ? '#efe3cd' : '#201e1d';
        context.font = '500 12px Figtree, system-ui, sans-serif';
        context.fillText(node.title, (node.x || 0) + 9, (node.y || 0) + 4);
      }
    };
    const simulation = forceSimulation(nodes)
      .force('link', forceLink<GraphNode, GraphLink>(links).id((node) => node.id).distance(90))
      .force('charge', forceManyBody().strength(-150))
      .force('center', forceCenter(width / 2, height / 2))
      .on('tick', draw);

    const click = (event: MouseEvent) => {
      const rect = element.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const hit = nodes.find((node) => Math.hypot((node.x || 0) - x, (node.y || 0) - y) < 12);
      if (hit) onOpen(hit.id);
    };

    element.addEventListener('click', click);
    return () => { simulation.stop(); element.removeEventListener('click', click); };
  }, [onOpen, visibleLinks, visibleNodes]);

  const names = new Map(visibleNodes.map(node => [node.id, node.title]));
  const targets = new Map<string, string[]>();
  for (const { source, target } of visibleLinks) {
    const connections = targets.get(source) ?? [];
    connections.push(target);
    targets.set(source, connections);
  }
  const tags = [...new Set(sourceNodes.flatMap((node) => node.tags))].sort();

  return (
    <section className="tl-graph">
      <div className="tl-graph-toolbar">
        <label className="tl-graph-tag-filter">
          <span className="sr-only">Filter by tag</span>
          <select value={tag} onChange={(event) => setTag(event.target.value)}>
            <option value="">All tags ({tags.length})</option>
            {tags.map((item) => <option key={item} value={item}>#{item}</option>)}
          </select>
        </label>
        <label className="tl-graph-toggle">
          <input type="checkbox" checked={favoritesOnly} onChange={(event) => setFavoritesOnly(event.target.checked)} />
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <IconStar size={12} filled={favoritesOnly} /> Favorites only
          </span>
        </label>
        <label className="tl-graph-toggle">
          <input type="checkbox" checked={showIsolated} onChange={(event) => setShowIsolated(event.target.checked)} />
          <span>Isolated entries</span>
        </label>
        <div className="tl-graph-legend">
          <span className="legend-item"><span className="legend-dot terracotta" /> Favorite</span>
          <span className="legend-item"><span className="legend-dot olive" /> Note</span>
        </div>
      </div>
      <canvas ref={canvas} aria-hidden="true" />
      <div className="tl-graph-list">
        <h2>Filtered notes and outgoing links</h2>
        {visibleNodes.length === 0 ? <p>No notes match the filters.</p> : <ul>
          {visibleNodes.map(node => <li key={node.id}>
            <button onClick={() => onOpen(node.id)}>{node.title}</button>
            {targets.has(node.id) && <ul aria-label={`Links from ${node.title}`}>
              {targets.get(node.id)?.map(id => <li key={id}><button onClick={() => onOpen(id)}>{names.get(id)}</button></li>)}
            </ul>}
          </li>)}
        </ul>}
      </div>
    </section>
  );
}
