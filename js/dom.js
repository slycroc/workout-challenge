// Small helpers for building the page.
export const $ = (id) => document.getElementById(id);
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.filter((x) => x != null && x !== false));
  return e;
}
export const show = (id, on) => { $(id).hidden = !on; };
export const say = (id, text, bad) => { const m = $(id); m.hidden = !text; m.textContent = text || ''; m.classList.toggle('bad', !!bad); };
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
