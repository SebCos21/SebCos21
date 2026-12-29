// Draws every profile card twice (light and dark) into profile/cards/ and writes README.md.
// No dependencies: run with `node profile/render.mjs` (Node 22+).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const config = JSON.parse(await readFile(join(here, 'config.json'), 'utf8'));
const avatar = JSON.parse(await readFile(join(here, 'avatar.json'), 'utf8'));
const dataPath = join(here, 'data', 'github.json');
const fetched = existsSync(dataPath) ? JSON.parse(await readFile(dataPath, 'utf8')) : null;

// ---------- colours ----------
function mix(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function seven(five) {
  // 5 given shades -> 7 shades from empty (0) to full (6)
  const out = [];
  for (let i = 0; i < 7; i++) {
    const pos = (i / 6) * 4;
    const lo = Math.floor(pos);
    out.push(lo >= 4 ? five[4] : mix(five[lo], five[lo + 1], pos - lo));
  }
  return out;
}
const THEMES = {
  light: {
    card: '#F4F8FC', border: '#D3E0EE', text: '#0B1A2B', text2: '#56677A',
    sq: seven(['#E3ECF6', '#BBD3EE', '#7FAEE0', '#2F7BD1', '#1A4F8F']), sweep: '#FFFFFF',
  },
  dark: {
    card: '#0B1220', border: '#1C2A3D', text: '#EAF1FA', text2: '#8FA3BA',
    sq: seven(['#121C2C', '#173A63', '#1F5A9A', '#3A86D8', '#79B4F2']), sweep: '#FFFFFF',
  },
};
const ACCENT = '#3A86D8';
const FONT = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";

// ---------- helpers ----------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const r1 = (n) => Math.round(n * 10) / 10;
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const CYCLE = 12; // seconds for build, hold, clear
const DELAYS = 40; // delay classes .d0 ... .d39
const STEP = 0.075; // seconds between delay classes (max 2.9 s)

function baseCss(t) {
  let css = `
text{font-family:${FONT}}
.t{fill:${t.text}}.t2{fill:${t.text2}}.ac{fill:${ACCENT}}
.p,.f,.fl,.dr{animation-duration:${CYCLE}s;animation-iteration-count:infinite;animation-fill-mode:both;animation-timing-function:ease-out;transform-box:fill-box;transform-origin:center}
.p{animation-name:pop}.f{animation-name:fade}.fl{animation-name:flip}.dr{animation-name:drop}
@keyframes pop{0%{opacity:0;transform:scale(.2)}4%{opacity:1;transform:scale(1)}84%{opacity:1;transform:scale(1)}90%,100%{opacity:0;transform:scale(.2)}}
@keyframes fade{0%{opacity:0}5%{opacity:1}84%{opacity:1}90%,100%{opacity:0}}
@keyframes flip{0%{opacity:0;transform:scaleX(0)}6%{opacity:1;transform:scaleX(1)}84%{opacity:1;transform:scaleX(1)}90%,100%{opacity:0;transform:scaleX(0)}}
@keyframes drop{0%{opacity:0;transform:translateY(-80px)}6%{opacity:1;transform:translateY(0)}84%{opacity:1;transform:translateY(0)}90%,100%{opacity:0;transform:translateY(0)}}
`;
  for (let i = 0; i < DELAYS; i++) css += `.d${i}{animation-delay:${(i * STEP).toFixed(3)}s}`;
  css += `\n@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;
  return css;
}
const dcls = (i) => `d${Math.max(0, Math.min(DELAYS - 1, Math.round(i)))}`;

function card(w, h, t, body, extraCss = '', label = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">
<style>${baseCss(t)}${extraCss}</style>
<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="18" fill="${t.card}" stroke="${t.border}" stroke-width="2"/>
${body}
${label ? sampleLabel(w, t) : ''}
</svg>`;
}
function sampleLabel(w, t) {
  const text = 'Datos de ejemplo';
  const bw = text.length * 7.2 + 20;
  return `<g><rect x="${w - bw - 18}" y="16" width="${bw}" height="24" rx="12" fill="${t.sq[1]}" stroke="${t.border}"/><text x="${w - bw / 2 - 18}" y="32" font-size="12" text-anchor="middle" class="t2">${text}</text></g>`;
}
function title(x, y, name, cmd, t) {
  return `<rect x="${x}" y="${y - 11}" width="12" height="12" rx="3" fill="${ACCENT}"/><text x="${x + 22}" y="${y}" font-size="18" font-weight="700" class="t">${esc(name)}</text><text x="${x + 22 + name.length * 11 + 14}" y="${y}" font-size="15" class="t2">${esc(cmd)}</text>`;
}

// ---------- 5x7 pixel font ----------
const GLYPHS = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10011', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

// ---------- sample data (used until the GitHub Action fetches real numbers) ----------
function sampleData() {
  const rand = rng(21);
  const days = [];
  const end = new Date();
  for (let i = 370; i >= 0; i--) {
    const d = new Date(end);
    d.setUTCDate(d.getUTCDate() - i);
    const r = rand();
    days.push({ date: d.toISOString().slice(0, 10), contributionCount: r < 0.45 ? 0 : Math.floor(r * 9) });
  }
  return {
    sample: true,
    stats: { commits: 250, prs: 20, issues: 10, stars: 5, repos: 12 },
    languages: { TypeScript: { size: 45 }, Python: { size: 25 }, Java: { size: 15 }, Dart: { size: 10 }, Shell: { size: 5 } },
    calendar: { total: days.reduce((s, d) => s + d.contributionCount, 0), days },
  };
}
const data = fetched ? { sample: false, ...fetched } : sampleData();

// ---------- cards ----------
function header(t, mode) {
  const W = 1280, H = 420;
  let body = '';
  // photo as 40x40 squares
  const pitch = 9, size = 7.5, ox = 40, oy = 30;
  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 40; x++) {
      const lv = avatar[y][x];
      const px = ox + x * pitch, py = oy + y * pitch;
      if (lv === 0) {
        body += `<rect x="${px}" y="${py}" width="${size}" height="${size}" rx="1.5" fill="${t.sq[0]}"/>`;
      } else {
        const shade = mode === 'light' ? lv : 7 - lv;
        body += `<rect class="p ${dcls((x + y) / 2)}" x="${px}" y="${py}" width="${size}" height="${size}" rx="1.5" fill="${t.sq[shade]}"/>`;
      }
    }
  }
  // name on a contribution grid
  const letters = config.headerName.toUpperCase().slice(0, 8).split('');
  const cols = letters.length * 6 - 1 + 2, rows = 9;
  const avail = W - 460 - 40;
  const np = Math.min(24, Math.floor(avail / cols)), ns = np - 4;
  const nx = 460 + Math.floor((avail - cols * np) / 2), ny = 40;
  const on = new Set();
  letters.forEach((ch, li) => {
    const g = GLYPHS[ch] || GLYPHS[' '];
    g.forEach((row, ry) => [...row].forEach((bit, rx) => bit === '1' && on.add(`${1 + li * 6 + rx},${1 + ry}`)));
  });
  const rand = rng(7);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const px = nx + x * np, py = ny + y * np;
      const r = rand();
      const lv = r < 0.72 ? 0 : 1;
      body += `<rect x="${px}" y="${py}" width="${ns}" height="${ns}" rx="3" fill="${t.sq[lv]}"/>`;
      if (on.has(`${x},${y}`)) {
        body += `<rect class="p ${dcls(x * 1.2)}" x="${px}" y="${py}" width="${ns}" height="${ns}" rx="3" fill="${t.sq[mode === 'light' ? 5 : 6]}"/>`;
      }
    }
  }
  const gw = cols * np, gh = rows * np;
  body += `<clipPath id="nc"><rect x="${nx}" y="${ny}" width="${gw}" height="${gh}"/></clipPath>
<linearGradient id="sw" x1="0" x2="1"><stop offset="0" stop-color="${t.sweep}" stop-opacity="0"/><stop offset=".5" stop-color="${t.sweep}" stop-opacity=".35"/><stop offset="1" stop-color="${t.sweep}" stop-opacity="0"/></linearGradient>
<g clip-path="url(#nc)"><rect class="sw" x="${nx - 160}" y="${ny}" width="160" height="${gh}" fill="url(#sw)"/></g>`;
  const ty = ny + gh + 46;
  body += `<text class="f d20 t" x="${nx}" y="${ty}" font-size="22" font-weight="700">${esc(config.role)}</text>`;
  body += `<rect class="p d24" x="${nx}" y="${ty + 22}" width="12" height="12" rx="3" fill="${ACCENT}"/><text class="f d24 t2" x="${nx + 22}" y="${ty + 33}" font-size="17">${esc(config.location)}</text>`;
  const css = `.sw{animation:sweep ${CYCLE}s infinite linear}@keyframes sweep{0%,22%{transform:translateX(0)}42%,100%{transform:translateX(${gw + 160}px)}}`;
  return card(W, H, t, body, css);
}

function about(t) {
  const items = config.about;
  const W = 1280, H = 100 + items.length * 50;
  let body = title(40, 52, 'about', 'git log --graph', t);
  const x0 = 60, y0 = 100;
  const yEnd = y0 + (items.length - 1) * 50;
  const len = yEnd - y0;
  body += `<line class="br" x1="${x0}" y1="${y0}" x2="${x0}" y2="${yEnd}" stroke="${ACCENT}" stroke-width="3" stroke-dasharray="${len}" stroke-dashoffset="0"/>`;
  items.forEach((it, i) => {
    const y = y0 + i * 50;
    const hash = createHash('sha1').update(it.message).digest('hex').slice(0, 7);
    const d = dcls(i * 6);
    body += i === 0
      ? `<circle class="p ${d}" cx="${x0}" cy="${y}" r="8" fill="${t.card}" stroke="${ACCENT}" stroke-width="3"/>`
      : `<circle class="p ${d}" cx="${x0}" cy="${y}" r="7" fill="${ACCENT}"/>`;
    const head = i === 0 ? `<tspan class="ac" font-weight="700">(HEAD -&gt; main) </tspan>` : '';
    body += `<text class="f ${d} t" x="${x0 + 28}" y="${y + 6}" font-size="17"><tspan class="t2">${hash} </tspan>${head}${esc(it.message)}</text>`;
    body += `<text class="f ${d} t2" x="${W - 40}" y="${y + 6}" font-size="15" text-anchor="end">${esc(it.date)}</text>`;
  });
  const css = `.br{animation:branch ${CYCLE}s infinite ease-out}@keyframes branch{0%{stroke-dashoffset:${len}}25%,84%{stroke-dashoffset:0}90%,100%{stroke-dashoffset:${len}}}`;
  return card(W, H, t, body, css);
}

const SHORT = { Python: 'Py', Java: 'Jv', JavaScript: 'JS', TypeScript: 'TS', 'Next.js': 'Nx', 'Node.js': 'Nd', 'Nest.js': 'Ns', Flask: 'Fl', PostgreSQL: 'PG', MongoDB: 'Mg', GCP: 'GC', Ollama: 'Ol', 'Power BI': 'BI', Git: 'Git', Docker: 'Dk', Jenkins: 'Jk', Jira: 'Ji' };
function stack(t) {
  const tools = config.stack.slice(0, 16);
  const per = 8, tile = 132, gap = 14;
  const rows = Math.ceil(tools.length / per);
  const W = 1280, H = 90 + rows * (tile + gap) + 16;
  const x0 = (W - (per * tile + (per - 1) * gap)) / 2;
  let body = title(40, 52, 'stack', 'ls ~/stack', t);
  tools.forEach((name, i) => {
    const cx = x0 + (i % per) * (tile + gap), cy = 80 + Math.floor(i / per) * (tile + gap);
    const mono = SHORT[name] || name.replace(/[^A-Za-z0-9]/g, '').slice(0, 2);
    const d = dcls(i * 2.4);
    body += `<g class="fl ${d}"><rect x="${cx}" y="${cy}" width="${tile}" height="${tile}" rx="14" fill="${t.sq[0]}" stroke="${t.border}" stroke-width="2"/>`;
    // little 3x3 square logo with the tool's initials
    body += `<rect x="${cx + tile / 2 - 28}" y="${cy + 18}" width="56" height="56" rx="10" fill="${t.sq[mode(t) === 'light' ? 5 : 4]}"/>`;
    body += `<text x="${cx + tile / 2}" y="${cy + 54}" font-size="22" font-weight="700" text-anchor="middle" fill="#FFFFFF">${esc(mono)}</text>`;
    const fs = name.length > 10 ? 13 : 15;
    body += `<text class="t" x="${cx + tile / 2}" y="${cy + 108}" font-size="${fs}" text-anchor="middle">${esc(name)}</text></g>`;
  });
  return card(W, H, t, body);
}
const mode = (t) => (t === THEMES.light ? 'light' : 'dark');

function stats(t) {
  const W = 630, H = 400;
  const s = data.stats;
  const items = [['commits', s.commits], ['PRs', s.prs], ['issues', s.issues], ['estrellas', s.stars], ['repos', s.repos]];
  let body = title(32, 52, 'stats', 'git shortlog -s', t);
  const base = 340, bw = 64, gap = 46;
  const x0 = (W - (items.length * bw + (items.length - 1) * gap)) / 2;
  items.forEach(([label, n], i) => {
    const blocks = Math.max(1, Math.min(10, Math.round(Math.log10(n + 1) * 4)));
    const x = x0 + i * (bw + gap);
    for (let b = 0; b < blocks; b++) {
      const shade = Math.min(6, 2 + Math.floor((b / 10) * 5));
      body += `<rect class="dr ${dcls(i * 5 + b * 1.2)}" x="${x}" y="${base - (b + 1) * 22}" width="${bw}" height="18" rx="4" fill="${t.sq[mode(t) === 'light' ? shade : Math.max(2, shade)]}"/>`;
    }
    const top = base - blocks * 22 - 12;
    body += `<text class="f ${dcls(i * 5 + blocks * 1.2)} t" x="${x + bw / 2}" y="${top}" font-size="20" font-weight="700" text-anchor="middle">${n}</text>`;
    body += `<text class="t2" x="${x + bw / 2}" y="${base + 30}" font-size="14" text-anchor="middle">${label}</text>`;
  });
  return card(W, H, t, body, '', data.sample);
}

function languages(t) {
  const W = 630, H = 400;
  const entries = Object.entries(data.languages).sort((a, b) => b[1].size - a[1].size);
  const total = entries.reduce((s, [, v]) => s + v.size, 0) || 1;
  const top = entries.slice(0, 5).map(([n, v]) => [n, (v.size / total) * 100]);
  const rest = 100 - top.reduce((s, [, p]) => s + p, 0);
  if (rest > 0.5) top.push(['Otros', rest]);
  // whole squares that add up to 100
  let cells = top.map(([, p]) => Math.floor(p));
  let left = 100 - cells.reduce((a, b) => a + b, 0);
  const order = top.map(([, p], i) => [p - Math.floor(p), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left > 0; k++, left--) cells[order[k % order.length][1]]++;
  const shades = mode(t) === 'light' ? [6, 5, 4, 3, 2, 1] : [6, 5, 4, 3, 2, 1];
  let body = title(32, 52, 'lenguajes', '1 cuadro = 1%', t);
  const pitch = 28, size = 24, gx = 36, gy = 80;
  let idx = 0;
  top.forEach((_, li) => {
    for (let c = 0; c < cells[li]; c++, idx++) {
      const x = idx % 10, y = Math.floor(idx / 10);
      body += `<rect class="p ${dcls(idx * 0.38)}" x="${gx + x * pitch}" y="${gy + y * pitch}" width="${size}" height="${size}" rx="4" fill="${t.sq[shades[li]]}"/>`;
    }
  });
  top.forEach(([name, p], li) => {
    const y = 104 + li * 44;
    body += `<rect x="350" y="${y - 15}" width="18" height="18" rx="4" fill="${t.sq[shades[li]]}"/>`;
    body += `<text class="t" x="380" y="${y}" font-size="16">${esc(name)}</text><text class="t2" x="594" y="${y}" font-size="16" text-anchor="end">${cells[li]}%</text>`;
  });
  return card(W, H, t, body, '', data.sample);
}

function streak(t) {
  const W = 1280, H = 330;
  const days = [...data.calendar.days].sort((a, b) => a.date.localeCompare(b.date)).slice(-371);
  // longest and current streaks
  let best = { len: 0, start: -1 }, run = 0, runStart = 0;
  days.forEach((d, i) => {
    if (d.contributionCount > 0) {
      if (run === 0) runStart = i;
      run++;
      if (run > best.len) best = { len: run, start: runStart };
    } else run = 0;
  });
  let cur = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].contributionCount > 0) cur++;
    else if (i === days.length - 1) continue; // today may still be empty
    else break;
  }
  const counts = days.map((d) => d.contributionCount).filter((c) => c > 0).sort((a, b) => a - b);
  const q = (p) => counts[Math.floor(p * (counts.length - 1))] ?? 1;
  const level = (c) => (c === 0 ? 0 : c <= q(0.25) ? 1 : c <= q(0.5) ? 3 : c <= q(0.75) ? 4 : 6);
  let body = title(40, 52, 'racha', 'git log --since="1 year ago"', t);
  const pitch = 16, size = 13, gx = 40, gy = 92;
  const firstDow = new Date(days[0].date + 'T00:00:00Z').getUTCDay();
  const pos = (i) => {
    const k = i + firstDow;
    return [gx + Math.floor(k / 7) * pitch, gy + (k % 7) * pitch];
  };
  let lastMonth = -1;
  days.forEach((d, i) => {
    const [x, y] = pos(i);
    const m = new Date(d.date + 'T00:00:00Z').getUTCMonth();
    if (m !== lastMonth && (i + firstDow) % 7 === 0) {
      lastMonth = m;
      body += `<text class="t2" x="${x}" y="${gy - 10}" font-size="12">${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][m]}</text>`;
    }
    body += `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="3" fill="${t.sq[level(d.contributionCount)]}"/>`;
  });
  for (let k = 0; k < best.len; k++) {
    const [x, y] = pos(best.start + k);
    body += `<rect class="p ${dcls(8 + (k / Math.max(1, best.len)) * 28)}" x="${x - 1}" y="${y - 1}" width="${size + 2}" height="${size + 2}" rx="3" fill="${ACCENT}" stroke="${t.text}" stroke-width="1.5"/>`;
  }
  const fmt = (s) => {
    const d = new Date(s + 'T00:00:00Z');
    return `${d.getUTCDate()} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  };
  const px = 960;
  const bestTxt = best.len ? `${fmt(days[best.start].date)} – ${fmt(days[best.start + best.len - 1].date)}` : '—';
  body += `<text class="f d4 t" x="${px}" y="112" font-size="28" font-weight="700">${data.calendar.total}</text><text class="t2" x="${px}" y="134" font-size="14">contribuciones en el año</text>`;
  body += `<text class="f d10 t" x="${px}" y="186" font-size="28" font-weight="700">${cur} ${cur === 1 ? 'día' : 'días'}</text><text class="t2" x="${px}" y="208" font-size="14">racha actual</text>`;
  body += `<text class="f d16 ac" x="${px}" y="260" font-size="28" font-weight="700">${best.len} ${best.len === 1 ? 'día' : 'días'}</text><text class="t2" x="${px}" y="282" font-size="13">racha más larga · ${bestTxt}</text>`;
  return card(W, H, t, body, '', data.sample);
}

function projectsHeading(t) {
  return card(1280, 90, t, title(40, 54, 'proyectos', 'ls ~/repos --sort=destacados', t));
}

function wrap(text, max) {
  const words = text.split(' ');
  const lines = [''];
  for (const w of words) {
    if ((lines.at(-1) + ' ' + w).trim().length > max) lines.push(w);
    else lines[lines.length - 1] = (lines.at(-1) + ' ' + w).trim();
  }
  return lines.slice(0, 2);
}
const LANG_COLORS = { TypeScript: '#3178C6', JavaScript: '#F1E05A', Python: '#3572A5', Java: '#B07219', Shell: '#89E051', Dart: '#00B4AB', HTML: '#E34C26' };

function project(p, i, t) {
  const W = 630, H = 196;
  let body = '';
  for (let k = 0; k < 4; k++) body += `<rect class="p ${dcls(k * 3)}" x="${32 + k * 16}" y="30" width="12" height="12" rx="3" fill="${t.sq[3 + (k % 4)] ?? ACCENT}"/>`;
  body += `<text class="f d6 t" x="32" y="80" font-size="22" font-weight="700">${esc(p.name)}</text>`;
  wrap(p.description, 60).forEach((l, k) => {
    body += `<text class="f d10 t2" x="32" y="${112 + k * 22}" font-size="15">${esc(l)}</text>`;
  });
  let x = 32;
  if (p.language) {
    body += `<circle cx="${x + 6}" cy="167" r="6" fill="${LANG_COLORS[p.language] || ACCENT}"/><text class="t2" x="${x + 18}" y="172" font-size="14">${esc(p.language)}</text>`;
    x += 18 + p.language.length * 8.4 + 18;
  }
  (p.tags || []).slice(0, 3).forEach((tag) => {
    const w = tag.length * 8 + 20;
    body += `<rect x="${x}" y="155" width="${w}" height="24" rx="12" fill="${t.sq[1]}"/><text class="t" x="${x + w / 2}" y="172" font-size="13" text-anchor="middle">${esc(tag)}</text>`;
    x += w + 8;
  });
  return card(W, H, t, body);
}

function icon(kind, x, y, t) {
  const c = ACCENT;
  if (kind === 'linkedin') return `<rect x="${x}" y="${y}" width="32" height="32" rx="7" fill="${c}"/><text x="${x + 16}" y="${y + 23}" font-size="17" font-weight="700" text-anchor="middle" fill="#FFFFFF">in</text>`;
  if (kind === 'youtube') return `<rect x="${x}" y="${y + 4}" width="34" height="24" rx="7" fill="${c}"/><path d="M${x + 13} ${y + 10} L${x + 23} ${y + 16} L${x + 13} ${y + 22} Z" fill="#FFFFFF"/>`;
  if (kind === 'github') return `<circle cx="${x + 16}" cy="${y + 16}" r="16" fill="${c}"/><text x="${x + 16}" y="${y + 21}" font-size="13" font-weight="700" text-anchor="middle" fill="#FFFFFF">&lt;/&gt;</text>`;
  return `<rect x="${x}" y="${y}" width="32" height="32" rx="7" fill="none" stroke="${c}" stroke-width="3"/>`;
}
function linkButton(l, t) {
  const W = 300, H = 80;
  const body = `<g class="fl d2">${icon(l.icon, 34, 24, t)}<text class="t" x="86" y="47" font-size="20" font-weight="700">${esc(l.label)}</text></g>`;
  return card(W, H, t, body);
}

function footer(t) {
  const W = 1280, H = 160;
  let body = `<text class="f d0 t" x="40" y="56" font-size="18"><tspan class="ac">$</tspan> git push origin main</text>`;
  const n = 48, pitch = 21;
  for (let i = 0; i < n; i++) body += `<rect class="p ${dcls(4 + i * 0.6)}" x="${40 + i * pitch}" y="78" width="17" height="17" rx="3" fill="${t.sq[mode(t) === 'light' ? 5 : 6]}"/>`;
  body += `<text class="f d36 t2" x="${40 + n * pitch + 12}" y="92" font-size="15">100%</text>`;
  body += `<text class="f d38 t" x="40" y="132" font-size="16">Everything up-to-date</text>`;
  return card(W, H, t, body);
}

// ---------- write files ----------
const outDir = join(here, 'cards');
await mkdir(outDir, { recursive: true });
const files = [];
async function both(name, fn) {
  for (const m of ['light', 'dark']) {
    const svg = fn(THEMES[m], m);
    await writeFile(join(outDir, `${name}-${m}.svg`), svg);
  }
  files.push(name);
}
await both('header', header);
await both('about', about);
await both('stack', stack);
await both('stats', stats);
await both('languages', languages);
await both('streak', streak);
await both('projects', projectsHeading);
for (const [i, p] of config.projects.slice(0, 4).entries()) await both(`project-${i + 1}`, (t) => project(p, i, t));
for (const [i, l] of config.links.slice(0, 4).entries()) await both(`link-${i + 1}`, (t) => linkButton(l, t));
await both('footer', footer);

const pic = (name, alt, width = '100%') => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" width="${width}" alt="${esc(alt)}"></picture>`;
const link = (url, inner) => `<a href="${esc(url)}">${inner}</a>`;
const lw = config.links.length >= 4 ? '23%' : config.links.length === 2 ? '49%' : '31%';
const readme = `<!-- Generado por profile/render.mjs. Edita profile/config.json, no este archivo. -->
<div align="center">

${pic('header', `${config.fullName}: ${config.role}, ${config.location}`)}

${pic('about', 'Sobre mí: ' + config.about.map((a) => a.message).join('; '))}

${pic('stack', 'Stack: ' + config.stack.join(', '))}

${pic('stats', 'Estadísticas de GitHub', '49%')} ${pic('languages', 'Lenguajes más usados', '49%')}

${pic('streak', 'Contribuciones del último año y racha')}

${pic('projects', 'Proyectos')}

${config.projects.slice(0, 4).map((p, i) => { const im = pic(`project-${i + 1}`, `${p.name}: ${p.description}`, '49%'); return p.url ? link(p.url, im) : im; }).join(' ')}

${config.links.slice(0, 4).map((l, i) => link(l.url, pic(`link-${i + 1}`, l.label, lw))).join(' ')}

${pic('footer', 'git push origin main: Everything up-to-date')}

</div>
`;
await writeFile(join(root, 'README.md'), readme);
console.log(`Rendered ${files.length} cards (${data.sample ? 'sample data' : 'real data'}).`);
