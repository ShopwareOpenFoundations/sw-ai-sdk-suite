// Generates every documentation diagram from one layout spec (diagrams.mjs):
// an editable Excalidraw scene (.excalidraw) and the SVG the pages embed.
//
//   node docs/_diagrams/generate.mjs
//
// Jekyll does not publish folders whose name starts with "_", so this script
// stays out of the site. If you refine a diagram by hand in Excalidraw, export
// it to SVG under the same name and remove it from diagrams.mjs, or the next
// run of this script overwrites your changes.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { diagrams } from './diagrams.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'assets', 'diagrams');
mkdirSync(outDir, { recursive: true });

const STROKE = '#1e1e1e';
const FONT = 16;
const LINE = 1.25;
const SVG_FONT = 'Helvetica, Arial, sans-serif';
let seed = 1000;
const nid = (p) => `${p}-${(seed++).toString(36)}`;

function base(type, extra) {
  return {
    type, id: nid(type), angle: 0, strokeColor: STROKE, backgroundColor: 'transparent',
    fillStyle: 'solid', strokeWidth: 2, strokeStyle: 'solid', roughness: 0, opacity: 100,
    groupIds: [], frameId: null, roundness: null, seed: seed++, version: 1, versionNonce: seed++,
    isDeleted: false, boundElements: [], updated: 1, link: null, locked: false, ...extra,
  };
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function textEl(t, x, y, w, h, { size = FONT, align = 'center', valign = 'middle', containerId = null } = {}) {
  return base('text', {
    x, y, width: w, height: h, text: t, originalText: t, fontSize: size, fontFamily: 2,
    textAlign: align, verticalAlign: valign, containerId, lineHeight: LINE, autoResize: true, baseline: size,
  });
}

function svgText(t, x, y, w, h, { size = FONT, align = 'center', valign = 'middle', bold = false, color = STROKE } = {}) {
  const lines = t.split('\n');
  const lh = size * LINE;
  const blockH = lines.length * lh;
  const top = valign === 'middle' ? y + (h - blockH) / 2 : valign === 'top' ? y + 8 : y + h - blockH - 8;
  const anchor = align === 'center' ? 'middle' : 'start';
  const tx = align === 'center' ? x + w / 2 : x + 12;
  return lines.map((ln, i) => {
    const weight = bold && i === 0 ? ' font-weight="bold"' : '';
    return `<text x="${tx}" y="${(top + i * lh + size * 0.95).toFixed(1)}" font-family="${SVG_FONT}" font-size="${size}" fill="${color}" text-anchor="${anchor}"${weight} xml:space="preserve">${esc(ln)}</text>`;
  }).join('\n');
}

function anchorPoint(n, side) {
  switch (side) {
    case 'bottom': return [n.x + n.w / 2, n.y + n.h];
    case 'top': return [n.x + n.w / 2, n.y];
    case 'left': return [n.x, n.y + n.h / 2];
    default: return [n.x + n.w, n.y + n.h / 2];
  }
}

function sides(a, b) {
  if (b.y >= a.y + a.h) return ['bottom', 'top'];
  if (b.y + b.h <= a.y) return ['top', 'bottom'];
  return (b.x + b.w / 2) > (a.x + a.w / 2) ? ['right', 'left'] : ['left', 'right'];
}

for (const d of diagrams) {
  const els = [];
  const svg = [];
  const byId = Object.fromEntries(d.nodes.map((n) => [n.id, n]));

  for (const f of d.frames ?? []) {
    els.push(base('rectangle', { x: f.x, y: f.y, width: f.w, height: f.h, strokeStyle: 'dashed', strokeColor: '#868e96', roundness: { type: 3 } }));
    svg.push(`<rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="12" fill="none" stroke="#868e96" stroke-width="2" stroke-dasharray="8 6"/>`);
    if (f.label) {
      els.push(textEl(f.label, f.x + 12, f.y + f.h - 28, f.w - 24, FONT * LINE, { align: 'left', valign: 'top', size: 14 }));
      svg.push(svgText(f.label, f.x, f.y + f.h - 34, f.w, 24, { align: 'left', valign: 'top', size: 14, color: '#495057' }));
    }
  }

  for (const n of d.nodes) {
    const r = base('rectangle', {
      x: n.x, y: n.y, width: n.w, height: n.h, backgroundColor: n.fill ?? '#ffffff',
      strokeStyle: n.dashed ? 'dashed' : 'solid', roundness: { type: 3 },
    });
    const t = textEl(n.text, n.x + 8, n.y + 8, n.w - 16, n.h - 16, { containerId: r.id, align: n.align ?? 'center' });
    r.boundElements.push({ type: 'text', id: t.id });
    n._el = r;
    els.push(r, t);
    svg.push(`<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="10" fill="${n.fill ?? '#ffffff'}" stroke="${STROKE}" stroke-width="2"${n.dashed ? ' stroke-dasharray="8 6"' : ''}/>`);
    svg.push(svgText(n.text, n.x, n.y, n.w, n.h, { align: n.align ?? 'center', bold: true }));
  }

  for (const e of d.edges) {
    const a = byId[e.from];
    const b = byId[e.to];
    const [sa, sb] = e.sides ?? sides(a, b);
    const [x1, y1] = anchorPoint(a, sa);
    const [x2, y2] = anchorPoint(b, sb);
    const arrow = base('arrow', {
      x: x1, y: y1, width: Math.abs(x2 - x1), height: Math.abs(y2 - y1),
      points: [[0, 0], [x2 - x1, y2 - y1]], lastCommittedPoint: null,
      startBinding: { elementId: a._el.id, focus: 0, gap: 4 },
      endBinding: { elementId: b._el.id, focus: 0, gap: 4 },
      startArrowhead: null, endArrowhead: 'arrow', strokeStyle: e.dashed ? 'dashed' : 'solid',
      roundness: { type: 2 }, elbowed: false,
    });
    a._el.boundElements.push({ type: 'arrow', id: arrow.id });
    b._el.boundElements.push({ type: 'arrow', id: arrow.id });
    els.push(arrow);
    svg.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${STROKE}" stroke-width="2"${e.dashed ? ' stroke-dasharray="8 6"' : ''} marker-end="url(#arrow)"/>`);
    if (e.label) {
      const w = e.label.length * 7.5 + 16;
      const lx = (x1 + x2) / 2 + (e.labelDx ?? 8);
      const ly = (y1 + y2) / 2 - 10 + (e.labelDy ?? 0);
      els.push(textEl(e.label, lx, ly, w, 20, { size: 14, align: 'left' }));
      svg.push(`<rect x="${lx - 2}" y="${ly - 1}" width="${w - 12}" height="21" fill="#ffffff" opacity="0.9"/>`);
      svg.push(svgText(e.label, lx - 12, ly, w, 20, { size: 14, align: 'left', color: '#495057' }));
    }
  }

  for (const t of d.texts ?? []) {
    els.push(textEl(t.text, t.x, t.y, t.w, t.h ?? 30, { size: t.size ?? 20, align: 'left', valign: 'top' }));
    svg.push(svgText(t.text, t.x - 12, t.y - 8, t.w, t.h ?? 30, { size: t.size ?? 20, align: 'left', valign: 'top', bold: true }));
  }

  const scene = {
    type: 'excalidraw', version: 2, source: 'https://excalidraw.com', elements: els,
    appState: { gridSize: 20, viewBackgroundColor: '#ffffff' }, files: {},
  };
  writeFileSync(join(outDir, `${d.name}.excalidraw`), JSON.stringify(scene, null, 2) + '\n');
  writeFileSync(join(outDir, `${d.name}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${d.width} ${d.height}" width="${d.width}" height="${d.height}" role="img" aria-labelledby="title-${d.name}">
<title id="title-${d.name}">${esc(d.title)}</title>
<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="${STROKE}"/></marker></defs>
<rect x="0" y="0" width="${d.width}" height="${d.height}" fill="#ffffff"/>
${svg.join('\n')}
</svg>
`);
  console.log(`wrote ${d.name}.excalidraw and ${d.name}.svg`);
}
