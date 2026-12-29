// 兩個頁面共用的小工具
export const DEFAULT_AI = { name: '過勞德', ver: 'Oops 6.7' };
// 後台只開放給拿到專屬連結的人；這是那把鑰匙的指紋。改成 '' 就變成任何人都能當 AI
export const OWNER = '80dba6bc327a9d099cdbc27d39b66b343617eac90ecfb8fa32ef766c48b4fa3e';

export const $ = (s, r = document) => r.querySelector(s);

export function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'svg') e.innerHTML = v; // 只放本檔案裡寫死的圖示
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
}

const ico = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const icons = {
  menu: ico('<path d="M4 7h16M4 12h16M4 17h10"/>'),
  plus: ico('<path d="M12 5v14M5 12h14"/>'),
  back: ico('<path d="M15 5l-7 7 7 7"/>'),
  pen: ico('<path d="M4 20l1-4L16.5 4.500a2.100 2.100 0 0 1 3 3L8 19z"/><path d="M14 7l3 3"/>'),
  photo: ico('<rect x="3.500" y="5" width="17" height="14" rx="2.500"/><circle cx="9" cy="10" r="1.600"/><path d="M5 17l5-4 3 2.500 3-3 4 4"/>'),
  up: ico('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  stop: ico('<rect x="7" y="7" width="10" height="10" rx="1.500" fill="currentColor"/>'),
  copy: ico('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 5.500A1.500 1.500 0 0 0 13.500 4H6a2 2 0 0 0-2 2v7.500A1.500 1.500 0 0 0 5.500 15"/>'),
  good: ico('<path d="M7 11v9H4v-9zM7 11l4-7c1.500 0 2.500 1 2.200 2.600L12.700 10H18a2 2 0 0 1 2 2.300l-1 6A2 2 0 0 1 17 20H7"/>'),
  bad: ico('<path d="M17 13V4h3v9zM17 13l-4 7c-1.500 0-2.500-1-2.200-2.600l.5-3.400H6a2 2 0 0 1-2-2.300l1-6A2 2 0 0 1 7 4h10"/>'),
  redo: ico('<path d="M19 5v5h-5"/><path d="M18.500 10A7 7 0 1 0 19 13.500"/>'),
  save: ico('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>'),
  prev: ico('<path d="M14 7l-5 5 5 5"/>'),
  next: ico('<path d="M10 7l5 5-5 5"/>'),
  close: ico('<path d="M6 6l12 12M18 6L6 18"/>'),
  gear: ico('<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100"/>'),
  invite: ico('<circle cx="10" cy="8" r="3.500"/><path d="M3.500 20c.5-4 3-6 6.500-6 1.500 0 2.800.4 3.900 1.100M18 14v6M15 17h6"/>'),
  sound: ico('<path d="M5 10v4h3l4 4V6L8 10zM16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11"/>'),
  mute: ico('<path d="M5 10v4h3l4 4V6L8 10zM16 10l5 5M21 10l-5 5"/>'),
};

// 吉祥物：黑眼圈、垂下來的頭髮。mood: idle / think / off
export const face = (mood = 'idle', size = 40) => `<svg class="face ${mood}" viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true"><g class="head">
<path d="M19 10c-1-4-4-5.500-8-4M24 9c-.5-4 1.500-6.500 5-6.500M29 10c2-3 5-3 7.500-.5" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/>
<path d="M24 8.500c10.500 0 17.500 6.500 17.500 17S34.500 43 24 43 6.500 36 6.500 25.500 13.500 8.500 24 8.500z" fill="var(--accent)"/>
<g class="open"><path d="M11.500 25h11a5.500 5.500 0 0 1-11 0zM25.500 25h11a5.500 5.500 0 0 1-11 0z" fill="#fff"/><circle cx="17.500" cy="27" r="2" fill="#2b2320"/><circle cx="30.500" cy="27" r="2" fill="#2b2320"/><path d="M11 25h12M25 25h12" stroke="#2b2320" stroke-width="1.800" stroke-linecap="round"/></g>
<g class="shut"><path d="M12 26q5 3.500 10 0M26 26q5 3.500 10 0" fill="none" stroke="#2b2320" stroke-width="1.800" stroke-linecap="round"/></g>
<path d="M13 33q4.500 2.500 8.500 0M26.500 33q4 2.500 8.500 0" fill="none" stroke="#6b5a86" stroke-width="1.800" stroke-linecap="round"/>
<path d="M21.500 38.500h5" stroke="#2b2320" stroke-width="1.800" stroke-linecap="round"/></g></svg>`;

// 很小的 Markdown：粗體、行內程式碼、標題、清單、程式碼區塊。全部用節點組，不碰 innerHTML
function inline(s) {
  const out = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let i = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > i) out.push(s.slice(i, m.index));
    out.push(m[1] != null ? el('strong', {}, m[1]) : el('code', {}, m[2]));
    i = re.lastIndex;
  }
  if (i < s.length) out.push(s.slice(i));
  return out;
}
export function md(text) {
  const f = document.createDocumentFragment();
  const lines = String(text).split('\n');
  let list = null, para = null;
  const item = (tag, body, start) => {
    para = null;
    if (list?.tagName !== tag) f.append((list = el(tag, start ? { start } : {})));
    list.append(el('li', {}, inline(body)));
  };
  for (let i = 0; i < lines.length; i++) {
    const L = lines[i];
    let m;
    if (L.startsWith('```')) {
      const buf = [];
      while (++i < lines.length && !lines[i].startsWith('```')) buf.push(lines[i]);
      list = para = null;
      f.append(el('pre', {}, el('code', {}, buf.join('\n'))));
    } else if (!L.trim()) list = para = null;
    else if ((m = L.match(/^#{1,3}\s+(.*)/))) { list = para = null; f.append(el('h3', {}, inline(m[1]))); }
    else if ((m = L.match(/^\s*[-*•]\s+(.*)/))) item('UL', m[1]);
    else if ((m = L.match(/^\s*(\d+)[.、]\s+(.*)/))) item('OL', m[2], +m[1]);
    else {
      list = null;
      if (para) para.append(el('br')); else f.append((para = el('p')));
      para.append(...inline(L));
    }
  }
  return f;
}

// 收到的圖片只接受這三種 data URL
export const okImg = (s) => (typeof s === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : null);
export const okText = (s, max = 8000) => (typeof s === 'string' ? s.slice(0, max) : '');

export async function shrink(file, max = 900, q = 0.72) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = el('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q);
}

// 對話存在這台裝置的 IndexedDB；不能用時（例如某些無痕模式）就只留在記憶體
export async function openStore(name) {
  let db = null;
  try {
    db = await new Promise((ok, no) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('convs', { keyPath: 'cid' });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
  } catch { /* 只留在記憶體 */ }
  const run = (mode, fn) => new Promise((ok, no) => {
    const q = fn(db.transaction('convs', mode).objectStore('convs'));
    q.onsuccess = () => ok(q.result);
    q.onerror = () => no(q.error);
  });
  return {
    all: async () => (db ? run('readonly', (s) => s.getAll()) : []),
    put: (v) => db && run('readwrite', (s) => s.put(v)).catch((e) => console.warn('存檔失敗', e)),
  };
}
export const pref = {
  get: (k, d = null) => { try { return JSON.parse(localStorage.getItem('gld.' + k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('gld.' + k, JSON.stringify(v)); } catch { /* 無痕模式 */ } },
};

// 關不掉的視窗：Chrome 連按兩次 Esc 會硬關，所以關掉就再打開
export function wall(d) {
  document.body.classList.add('walled');
  d.addEventListener('close', () => d.showModal());
  d.showModal();
}

let toastTimer;
export function toast(text) {
  let t = $('#toast');
  if (!t) document.body.append((t = el('div', { id: 'toast', role: 'status' })));
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 2200);
}
export async function copy(text, done = '已複製') {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('瀏覽器不讓我複製，請自己選取文字'); }
}
export const dur = (s) => (s < 60 ? `${s} 秒` : s < 3600 ? `${Math.floor(s / 60)} 分 ${s % 60} 秒` : `${Math.floor(s / 3600)} 小時 ${Math.floor((s % 3600) / 60)} 分`);
// 使用上限：until 是恢復的時間點，-1＝等後台手動恢復
export const active = (l) => !!l && (l.until === -1 || l.until > Date.now());
export const left = (l) => dur(Math.max(0, Math.ceil((l.until - Date.now()) / 1000)));

// 輸入框自動長高；中文輸入法選字時的 Enter 不送出；手機上 Enter 是換行
export function composer(ta, submit) {
  const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, innerHeight * 0.35) + 'px'; };
  ta.addEventListener('input', fit);
  ta.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
    if (matchMedia('(pointer: coarse)').matches) return;
    e.preventDefault();
    submit();
  });
  return fit;
}
