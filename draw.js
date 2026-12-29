// 畫圖板：筆、橡皮擦、油漆桶、復原、清空
import { el } from './common.js';

const SIZE = 800;
const COLORS = [
  ['黑', '#2b2622'], ['灰', '#9a938a'], ['紅', '#d64533'], ['橘', '#f08a24'], ['黃', '#f7c531'], ['綠', '#3f9b57'],
  ['藍', '#2f7ae0'], ['紫', '#8a5cc2'], ['粉紅', '#f39ab5'], ['咖啡', '#8a5a3b'], ['膚色', '#f6d2b3'], ['白', '#ffffff'],
];
const WIDTHS = [['細', 5], ['中', 13], ['粗', 34]];
const TOOLS = [['pen', '筆'], ['fill', '油漆桶'], ['erase', '橡皮擦']];

export function createPad(onChange = () => {}) {
  const cv = el('canvas', { width: SIZE, height: SIZE, class: 'pad-canvas', 'aria-label': '畫布' });
  const g = cv.getContext('2d', { willReadFrequently: true });
  let tool = 'pen', color = COLORS[0][1], width = WIDTHS[0][1];
  let undo = [], dirty = false;

  const clear = () => { g.fillStyle = '#fff'; g.fillRect(0, 0, SIZE, SIZE); };
  const mark = () => {
    undo.push({ px: g.getImageData(0, 0, SIZE, SIZE), dirty });
    if (undo.length > 15) undo.shift();
    dirty = true;
    onChange();
  };
  const back = () => {
    const s = undo.pop();
    if (!s) return;
    g.putImageData(s.px, 0, 0);
    dirty = s.dirty;
    onChange();
  };
  clear();

  const at = (e) => {
    const r = cv.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * SIZE, ((e.clientY - r.top) / r.height) * SIZE];
  };

  function flood(x0, y0) {
    const img = g.getImageData(0, 0, SIZE, SIZE), d = img.data;
    const s = (Math.floor(y0) * SIZE + Math.floor(x0)) * 4;
    const [r0, g0, b0] = [d[s], d[s + 1], d[s + 2]];
    const to = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    const near = (i) => Math.abs(d[i * 4] - r0) + Math.abs(d[i * 4 + 1] - g0) + Math.abs(d[i * 4 + 2] - b0) < 110;
    const hit = new Uint8Array(SIZE * SIZE), stack = [s / 4];
    hit[s / 4] = 1;
    const edge = [];
    while (stack.length) {
      const i = stack.pop(), x = i % SIZE;
      for (const j of [x > 0 ? i - 1 : -1, x < SIZE - 1 ? i + 1 : -1, i - SIZE, i + SIZE]) {
        if (j < 0 || j >= hit.length || hit[j]) continue;
        if (near(j)) { hit[j] = 1; stack.push(j); } else edge.push(j);
      }
    }
    for (const j of edge) hit[j] = 1; // 往線條裡多吃一格，邊緣才不會留白
    for (let i = 0; i < hit.length; i++) if (hit[i]) { d[i * 4] = to[0]; d[i * 4 + 1] = to[1]; d[i * 4 + 2] = to[2]; }
    g.putImageData(img, 0, 0);
  }

  let last = null, mid = null, pid = null;
  function lineTo(p) {
    const m = [(last[0] + p[0]) / 2, (last[1] + p[1]) / 2];
    g.beginPath();
    g.moveTo(...mid);
    g.quadraticCurveTo(...last, ...m);
    g.stroke();
    last = p;
    mid = m;
  }
  cv.addEventListener('pointerdown', (e) => {
    if (pid !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    mark();
    const p = at(e);
    if (tool === 'fill') return flood(Math.min(SIZE - 1, Math.max(0, p[0])), Math.min(SIZE - 1, Math.max(0, p[1])));
    pid = e.pointerId;
    try { cv.setPointerCapture(pid); } catch { /* 測試用的假指標 */ }
    g.lineCap = g.lineJoin = 'round';
    g.strokeStyle = tool === 'erase' ? '#fff' : color;
    g.lineWidth = tool === 'erase' ? width * 2 : width;
    last = mid = p;
    lineTo([p[0] + 0.1, p[1]]);
  });
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    const evs = e.getCoalescedEvents?.() ?? [];
    for (const c of evs.length ? evs : [e]) lineTo(at(c));
  });
  const end = (e) => {
    if (e.pointerId !== pid) return;
    g.beginPath();
    g.moveTo(...mid);
    g.lineTo(...last);
    g.stroke();
    pid = null;
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);

  // ---- 工具列 ----
  const group = (label, items, get, set) => {
    const box = el('div', { class: 'pad-group', role: 'group', 'aria-label': label });
    const sync = () => box.childNodes.forEach((b, i) => b.setAttribute('aria-pressed', String(items[i].value === get())));
    box.append(...items.map((it) => el('button', { type: 'button', class: it.cls, title: it.name, 'aria-label': it.name, style: it.style ?? '', onclick: () => { set(it.value); syncAll(); } }, it.text ?? '')));
    return { box, sync };
  };
  const groups = [
    group('工具', TOOLS.map(([value, name]) => ({ value, name, text: name, cls: 'tool' })), () => tool, (v) => { tool = v; }),
    group('粗細', WIDTHS.map(([name, value], i) => ({ value, name, cls: 'width', style: `--dot:${[5, 10, 17][i]}px` })), () => width, (v) => { width = v; }),
    group('顏色', COLORS.map(([name, value]) => ({ value, name, cls: 'swatch', style: `--c:${value}` })), () => color, (v) => { color = v; if (tool === 'erase') tool = 'pen'; }),
  ];
  const syncAll = () => groups.forEach((x) => x.sync());
  syncAll();

  const root = el('div', { class: 'pad' }, cv,
    el('div', { class: 'pad-tools' }, groups.map((x) => x.box),
      el('div', { class: 'pad-group' },
        el('button', { type: 'button', class: 'tool', onclick: back }, '復原'),
        el('button', { type: 'button', class: 'tool', onclick: () => { if (dirty) { mark(); clear(); dirty = false; onChange(); } } }, '清空'))));
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && root.offsetParent && !/^(TEXTAREA|INPUT)$/.test(document.activeElement?.tagName)) { e.preventDefault(); back(); }
  });

  return {
    root,
    get dirty() { return dirty; },
    reset() { undo = []; dirty = false; clear(); onChange(); },
    stash: () => ({ px: g.getImageData(0, 0, SIZE, SIZE), undo, dirty }),
    restore(s) { undo = s.undo; dirty = s.dirty; g.putImageData(s.px, 0, 0); onChange(); },
    toImage() {
      const w = cv.toDataURL('image/webp', 0.86);
      return w.startsWith('data:image/webp') ? w : cv.toDataURL('image/jpeg', 0.86);
    },
  };
}
