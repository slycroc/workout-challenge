// Small SVG and HTML charts. Each returns an element; `width` is the space available in pixels.
const NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs, text) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}
function div(cls, ...kids) { const e = document.createElement('div'); e.className = cls; e.append(...kids); return e; }

// Three to six round-numbered ticks covering lo..hi.
function ticks(lo, hi) {
  const raw = (hi - lo || 1) / 4, pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((n) => n * pow).find((s) => s >= raw);
  const out = [];
  for (let v = Math.floor(lo / step) * step; ; v += step) { out.push(+v.toFixed(6)); if (v >= hi) return out; }
}

const opened = new Set(); // tables left open survive a redraw
function card(title, note, body, rows) {
  const c = div('card chart'), head = document.createElement('h3');
  head.textContent = title;
  c.append(head, div('meta', note), body);
  if (rows) {
    const d = document.createElement('details'), s = document.createElement('summary'), t = document.createElement('table');
    s.textContent = 'Show as table';
    for (const r of rows) { const tr = t.insertRow(); r.forEach((x) => { tr.insertCell().textContent = x; }); }
    d.open = opened.has(title);
    d.ontoggle = () => (d.open ? opened.add(title) : opened.delete(title));
    d.append(s, t); c.append(d);
  }
  return c;
}

const H = 190, TOP = 22, BOTTOM = 26, LEFT = 38, RIGHT = 14;
function frame(width, ys, label) {
  const s = svg('svg', { viewBox: `0 0 ${width} ${H}`, width, height: H, role: 'img', tabindex: 0, 'aria-label': label });
  const lo = ys[0], hi = ys.at(-1), y = (v) => H - BOTTOM - ((v - lo) / (hi - lo)) * (H - TOP - BOTTOM);
  ys.forEach((v, i) => s.append(
    svg('line', { x1: LEFT, x2: width - RIGHT, y1: y(v), y2: y(v), class: i ? 'grid' : 'axis' }),
    svg('text', { x: LEFT - 8, y: y(v) + 4, 'text-anchor': 'end' }, v.toLocaleString())));
  return { s, y };
}
// Axis dates, skipping any that would touch the one before. The last always shows.
function dates(s, pts) {
  let next = Infinity;
  for (const p of pts.toReversed()) if (next - p.x >= 52) {
    s.append(svg('text', { x: p.x, y: H - 8, 'text-anchor': p === pts.at(-1) && pts.length > 1 && p.edge ? 'end' : 'middle' }, p.tick));
    next = p.x - (p.edge ? 20 : 0);
  }
}
// Pointer, touch and arrow keys all pick the nearest point.
function hover(s, pts, width, mark) {
  const tip = div('tip'), box = div('plot', s, tip);
  tip.hidden = true;
  let at = -1;
  const go = (i) => {
    at = Math.max(0, Math.min(pts.length - 1, i));
    const p = pts[at], b = document.createElement('b');
    b.textContent = p.value; tip.replaceChildren(b, ' ' + p.name); tip.hidden = false; mark(at);
    const w = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(width - w, p.x - w / 2)) + 'px';
    tip.style.top = Math.max(0, p.y - 46) + 'px';
  };
  const off = () => { tip.hidden = true; at = -1; mark(-1); };
  s.onpointermove = s.onpointerdown = (e) => {
    const x = e.clientX - s.getBoundingClientRect().left;
    go(pts.reduce((best, p, i) => (Math.abs(p.x - x) < Math.abs(pts[best].x - x) ? i : best), 0));
  };
  s.onpointerleave = s.onblur = off;
  s.onkeydown = (e) => {
    if (e.key === 'ArrowRight') go(at + 1); else if (e.key === 'ArrowLeft') go(at < 0 ? pts.length - 1 : at - 1); else return;
    e.preventDefault();
  };
  return box;
}

// data: [{ tick, name, n }]
export function columns(title, note, unit, data, width) {
  const { s, y } = frame(width, ticks(0, Math.max(...data.map((d) => d.n), 10)), `${title}. ${note}`);
  const slot = (width - LEFT - RIGHT) / data.length, w = Math.min(24, slot * 0.7), base = y(0);
  const pts = data.map((d, i) => ({ ...d, x: LEFT + slot * (i + 0.5), y: y(d.n), value: `${d.n} ${unit}` }));
  const bars = pts.map((p) => {
    const r = Math.min(4, base - p.y), x = p.x - w / 2;
    const b = svg('path', { class: 'mark', d: p.n ? `M${x},${base}V${p.y + r}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}V${base}Z` : '' });
    s.append(b); return b;
  });
  const last = pts.at(-1);
  if (last.n) s.append(svg('text', { x: last.x, y: last.y - 6, 'text-anchor': 'middle', class: 'val' }, last.n));
  dates(s, pts);
  return card(title, note, hover(s, pts, width, (i) => bars.forEach((b, j) => b.classList.toggle('dim', i >= 0 && i !== j))), data.map((d) => [d.name, `${d.n} ${unit}`]));
}

// data: [{ tick, name, n, t }], where t is the day number, so gaps in time stay gaps.
export function line(title, note, unit, data, width) {
  const ns = data.map((d) => d.n), { s, y } = frame(width, ticks(Math.min(...ns) - 0.5, Math.max(...ns) + 0.5), `${title}. ${note}`);
  const t0 = data[0].t, x = (t) => LEFT + 10 + ((t - t0) / (data.at(-1).t - t0)) * (width - LEFT - RIGHT - 20);
  const pts = data.map((d) => ({ ...d, x: x(d.t), y: y(d.n), value: `${d.n.toFixed(1)} ${unit}`, edge: true }));
  const cross = svg('line', { y1: TOP, y2: H - BOTTOM, class: 'cross', visibility: 'hidden' });
  const dot = svg('circle', { r: 6, class: 'dot', visibility: 'hidden' });
  s.append(cross, svg('path', { class: 'stroke', d: 'M' + pts.map((p) => `${p.x},${p.y}`).join('L') }));
  (pts.length <= 20 ? pts : pts.slice(-1)).forEach((p) => s.append(svg('circle', { r: 4, class: 'dot', cx: p.x, cy: p.y })));
  s.append(dot, svg('text', { x: width - 2, y: pts.at(-1).y - 11, 'text-anchor': 'end', class: 'val' }, pts.at(-1).n.toFixed(1)));
  dates(s, pts);
  return card(title, note, hover(s, pts, width, (i) => {
    for (const e of [dot, cross]) e.setAttribute('visibility', i < 0 ? 'hidden' : 'visible');
    if (i < 0) return;
    dot.setAttribute('cx', pts[i].x); dot.setAttribute('cy', pts[i].y);
    cross.setAttribute('x1', pts[i].x); cross.setAttribute('x2', pts[i].x);
  }), data.map((d) => [d.name, `${d.n.toFixed(1)} ${unit}`]));
}

// data: [{ name, n }]. Every bar prints its value, so there is no tooltip or table.
export function bars(title, note, data) {
  const max = Math.max(...data.map((d) => d.n), 1);
  return card(title, note, div('hbars', ...data.map((d) => {
    const fill = div('fill'); fill.style.width = `${(d.n / max) * 100}%`;
    return div('hbar', div('lab', d.name), div('track', fill, div('num', String(d.n))));
  })));
}
