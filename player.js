// 同學的頁面：問問題
import { $, el, icons, face, md, okImg, okText, shrink, openStore, pref, copy, toast, dur, composer, wall, active, left, DEFAULT_AI, OWNER } from './common.js';
import { openRoom, newId, isSecret, roomId } from './net.js';

const IDEAS = [
  ['畫一隻加班的貓', 'draw'], ['用三句話解釋量子力學', 'text'], ['幫我想一個沒寫作業的理由', 'text'], ['6 7 到底是什麼意思', 'text'],
];
const HOST_GONE = 90_000; // 這麼久沒消息就當它離開了

const main = $('main'), lane = $('#lane'), thread = $('#thread'), input = $('#input'), thumb = $('#thumb');
const convs = new Map();
let cur = null; // null＝還沒送出第一句的新對話
let nick = pref.get('nick', '');
let host = { ...DEFAULT_AI, on: false, last: 0 };
let links = 0, net = null, store = null, mode = 'text', photo = null;
let lim = { until: 0, v: 0 }, limKey = '', wasLimited = false; // 使用上限
const fresh = new Set(); // 剛收到、要播打字動畫的回答

let me = pref.get('pid');
if (!me) pref.set('pid', (me = newId()));

// ---------- 靜態的部分 ----------
$('#menu').innerHTML = icons.menu;
$('#new').innerHTML = icons.plus;
$('#new').append('新對話');
$('#photo').innerHTML = icons.photo;
$('#draw').innerHTML = icons.pen;
$('#draw').append('畫圖');
$('#thumb button').innerHTML = icons.close;
$('#hi-face').innerHTML = face('idle', 60);
$('#lost-face').innerHTML = face('off', 60);
if (!OWNER) for (const x of document.querySelectorAll('.be-ai')) x.hidden = false;
$('#ideas').append(...IDEAS.map(([t, m]) => el('button', { type: 'button', class: 'ghost', onclick: () => { setMode(m); input.value = t; fit(); input.focus(); paintSend(); } }, t)));

const side = (on) => { document.body.classList.toggle('show-side', on); $('#scrim').hidden = !on; };
$('#menu').onclick = () => side(true);
$('#scrim').onclick = () => side(false);
$('#new').onclick = () => { open(null); input.focus(); };
$('#rename').onclick = () => { side(false); askNick(); };
$('#photo').onclick = () => $('#file').click();
$('#draw').onclick = () => { setMode(mode === 'draw' ? 'text' : 'draw'); input.focus(); };
$('#file').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try { setPhoto(await shrink(f)); } catch { toast('這張照片打不開，換一張試試'); }
};
$('#thumb button').onclick = () => setPhoto(null);
const fit = composer(input, () => submit());
input.addEventListener('input', () => paintSend());
input.addEventListener('paste', async (e) => {
  const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
  if (f) { e.preventDefault(); setPhoto(await shrink(f)); }
});
$('#ask').onsubmit = (e) => { e.preventDefault(); submit(); };

function setMode(m) {
  mode = m;
  $('#draw').setAttribute('aria-pressed', String(m === 'draw'));
  paintName();
}
function setPhoto(src) {
  photo = src;
  thumb.hidden = !src;
  if (src) $('img', thumb).src = src;
  paintSend();
}

// ---------- 畫面 ----------
const lastTurn = () => cur?.turns.at(-1);
const waiting = () => (lastTurn()?.state === 'pending' ? lastTurn() : null);
const hostOn = () => links > 0 && host.on && Date.now() - host.last < HOST_GONE;
const save = (c) => store.put(c);

function paintName() {
  const full = `${host.name} ${host.ver}`.trim();
  $('#brand').textContent = host.name;
  $('#model').textContent = host.ver;
  $('#hi-name').textContent = full;
  input.placeholder = active(lim) ? '額度恢復後才能繼續問' : mode === 'draw' ? '描述你想要的圖' : `問${host.name}任何事`;
  document.title = `${full}（不是 Claude）`;
}
function paintStatus() {
  const s = $('#status'), on = hostOn();
  s.classList.toggle('on', on);
  s.textContent = on ? '上班中' : links ? '不在位子上' : '連線中';
  const mood = on || !links ? 'idle' : 'off';
  if ($('#mascot').dataset.mood !== mood) { $('#mascot').dataset.mood = mood; $('#mascot').innerHTML = face(mood, 58); }
}
function paintHello() {
  const h = new Date().getHours();
  const t = h < 5 ? '這麼晚還沒睡' : h < 11 ? '早安' : h < 14 ? '午安' : h < 18 ? '下午好' : '晚安';
  $('#greet').textContent = nick ? `${t}，${nick}` : t;
  $('#rename').replaceChildren(el('span', { class: 'grow clip' }, nick || '設定暱稱'), el('span', { class: 'note' }, '改暱稱'));
}
function paintList() {
  const all = [...convs.values()].sort((a, b) => b.upd - a.upd);
  $('#list').replaceChildren(...all.map((c) => el('button', { type: 'button', class: 'row', 'aria-current': String(c === cur), onclick: () => open(c) }, el('span', { class: 'grow clip' }, c.title))));
}
function paintSend() {
  const b = $('#send'), w = waiting();
  b.innerHTML = w ? icons.stop : icons.up;
  b.setAttribute('aria-label', w ? '停止' : '送出');
  b.disabled = active(lim) || (!w && !input.value.trim() && !photo);
}
function paintLimit() {
  const on = active(lim);
  if (on) {
    $('#limit-what').textContent = `你已達到${host.name} ${host.ver} 的使用上限`;
    $('#limit-when').textContent = lim.until === -1 ? `恢復時間：等${host.name}心情好` : `還有 ${left(lim)}恢復`;
  }
  if (on === wasLimited) return;
  wasLimited = on;
  $('#limit').hidden = !on;
  for (const x of [input, $('#photo'), $('#draw'), ...$('#ideas').children]) x.disabled = on;
  paintName();
  paintSend();
  if (lastTurn()) paint(lastTurn());
}
function open(c) {
  cur = c;
  side(false);
  main.classList.toggle('empty', !c);
  $('#title').textContent = c?.title ?? '';
  lane.replaceChildren(...(c?.turns ?? []).map(turnNode));
  thread.scrollTop = thread.scrollHeight;
  paintList();
  paintHello();
  paintSend();
}
const nearEnd = () => thread.scrollHeight - thread.scrollTop - thread.clientHeight < 140;
function paint(t) {
  const old = document.getElementById('t-' + t.id);
  if (!old) return;
  const stick = nearEnd();
  old.replaceWith(turnNode(t));
  if (stick) thread.scrollTop = thread.scrollHeight;
  paintSend();
}

function turnNode(t) {
  const ask = el('div', { class: 'ask' },
    t.mode === 'draw' && el('div', { class: 'tag', svg: icons.pen + '畫圖' }),
    t.img && el('img', { src: t.img, alt: '你附的照片' }), t.text);
  return el('article', { class: 'turn', id: 't-' + t.id }, ask, el('div', { class: 'ai' }, t.state === 'pending' ? pendingNodes(t) : doneNodes(t)));
}
function pendingNodes(t) {
  const now = !t.sent ? (hostOn() ? '傳送中' : `${host.name}不在位子上，它回來就會看到`) : t.log.at(-1)?.text ?? (t.mode === 'draw' ? '正在畫' : '思考中');
  const row = el('div', { class: 'think' });
  row.innerHTML = face(t.sent ? 'think' : hostOn() ? 'idle' : 'off', 34);
  row.append(el('span', { class: 'now' }, now), t.sent ? el('time', { 'data-since': t.at }, dur(Math.max(0, Math.round((Date.now() - t.at) / 1000)))) : '');
  return [row, t.mode === 'draw' && t.sent && el('div', { class: 'canvas-wait', role: 'img', 'aria-label': '圖還沒畫好' })];
}
function doneNodes(t) {
  const a = t.as[t.vi];
  if (!a) return [el('p', { class: 'note' }, t.state === 'stopped' ? '你按了停止' : t.state === 'limited' ? '額度用完了，這一則沒有回答' : '這一則沒有回答'), acts(t, null)];
  const log = el('ol', { class: 'log', hidden: true }, (a.log.length ? a.log : [{ text: '它沒說它在想什麼' }]).map((x) => el('li', {}, x.text)));
  const head = el('button', { type: 'button', class: 'think', 'aria-expanded': 'false', onclick: () => { log.hidden = !log.hidden; head.setAttribute('aria-expanded', String(!log.hidden)); } }, `思考了 ${dur(a.sec)}`);
  head.insertAdjacentHTML('beforeend', icons.next);
  const isNew = fresh.delete(a.id);
  const body = el('div', { class: 'answer' });
  if (isNew && a.text) type(body, a.text, a.img ? 2600 : 200); else body.append(md(a.text));
  return [head, log,
    a.img && el('div', { class: 'pic' + (isNew ? ' fresh' : '') }, el('img', { src: a.img, alt: `${host.name}畫的圖` })),
    a.text && body, t.state === 'stopped' && el('p', { class: 'note' }, '重新生成被你停掉了，這是上一個版本'),
    t.state === 'limited' && el('p', { class: 'note' }, '額度用完了，沒有重新生成，這是上一個版本'), acts(t, a)];
}
function type(box, text, delay) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return box.append(md(text));
  const chars = [...text], step = Math.max(1, Math.ceil(chars.length / 220)); // 再長也大約 5 秒內打完
  let i = 0;
  const tick = () => {
    i += step;
    const stick = nearEnd();
    box.replaceChildren(md(chars.slice(0, i).join('')));
    if (stick) thread.scrollTop = thread.scrollHeight;
    if (i < chars.length && box.isConnected) setTimeout(tick, 24);
  };
  setTimeout(tick, delay);
}
function acts(t, a) {
  const btn = (icon, label, onclick, pressed) => el('button', { type: 'button', class: 'icon', title: label, 'aria-label': label, 'aria-pressed': pressed == null ? null : String(pressed), onclick, svg: icons[icon] });
  const rate = (v) => () => {
    a.fb = a.fb === v ? 0 : v;
    net.reliable('h', { k: 'fb', cid: cur.cid, qid: t.id, n: a.n, v: a.fb });
    save(cur);
    paint(t);
  };
  const go = (d) => () => { t.vi += d; save(cur); paint(t); };
  const isLast = t === lastTurn();
  return el('div', { class: 'acts' },
    t.as.length > 1 && el('span', { class: 'pager' },
      Object.assign(btn('prev', '上一個版本', go(-1)), { disabled: !t.as[t.vi - 1] }), `${t.vi + 1}/${t.as.length}`,
      Object.assign(btn('next', '下一個版本', go(1)), { disabled: !t.as[t.vi + 1] })),
    a?.text && btn('copy', '複製', () => copy(a.text)),
    a?.img && el('a', { class: 'icon', href: a.img, download: `${host.name}-${a.id}.${a.img.slice(11, 15) === 'webp' ? 'webp' : a.img.slice(11, 14) === 'png' ? 'png' : 'jpg'}`, title: '存這張圖', 'aria-label': '存這張圖', svg: icons.save }),
    a && btn('good', '答得好', rate(1), a.fb === 1),
    a && btn('bad', '答得爛', rate(-1), a.fb === -1),
    isLast && Object.assign(btn('redo', '重新生成', () => again(t)), { disabled: active(lim) }));
}

// ---------- 動作 ----------
function submit() {
  if (!net || active(lim)) return;
  const w = waiting();
  if (w) return stop(w);
  const text = input.value.trim();
  if (!text && !photo) return;
  if (!nick) return askNick(submit);
  let c = cur;
  if (!c) {
    c = { cid: newId(), title: (text || '一張照片').replace(/\s+/g, ' ').slice(0, 18), turns: [], upd: Date.now() };
    convs.set(c.cid, c);
  }
  const t = { id: newId(), text, img: photo, mode, n: 0, sent: false, state: 'pending', at: Date.now(), log: [], as: [], vi: 0 };
  c.turns.push(t);
  c.upd = Date.now();
  input.value = '';
  fit();
  setPhoto(null);
  setMode('text');
  sendQ(c, t);
  save(c);
  open(c);
}
function sendQ(c, t) {
  t.mid = net.reliable('h', { k: 'q', cid: c.cid, qid: t.id, n: t.n, nick, title: c.title, text: t.text, img: t.img, mode: t.mode }, () => {
    if (t.sent) return;
    t.sent = true;
    t.at = Date.now();
    save(c);
    if (c === cur) paint(t);
  });
}
function again(t) {
  if (waiting() || active(lim)) return;
  Object.assign(t, { n: t.n + 1, sent: false, state: 'pending', at: Date.now(), log: [] });
  sendQ(cur, t);
  save(cur);
  paint(t);
}
function stop(t) {
  net.cancel(t.mid);
  t.state = 'stopped';
  net.reliable('h', { k: 'stop', cid: cur.cid, qid: t.id, n: t.n });
  save(cur);
  paint(t);
}
function askNick(then) {
  const d = $('#hi');
  $('#nick').value = nick;
  d.showModal();
  d.onclose = () => {
    const v = $('#nick').value.trim();
    if (v) { nick = v; pref.set('nick', nick); hello(); }
    paintHello();
    if (v && typeof then === 'function') then();
  };
}

// ---------- 收訊息 ----------
const hello = () => net?.send('h', { k: 'hi', nick });
function onMessage(m) {
  if (m.f !== 'h') return;
  if (m.k === 'hb') {
    host = { name: okText(m.name, 16) || DEFAULT_AI.name, ver: okText(m.ver, 20), on: m.on === true, last: Date.now() };
    paintName();
    refresh();
    if (host.on) net.peerSeen('h');
    return;
  }
  if (m.k === 'lim') {
    if (+m.v > lim.v) { lim = { until: +m.until || 0, v: +m.v }; pref.set(limKey, lim); }
    for (const c of convs.values()) for (const t of c.turns) {
      if (t.state !== 'pending' || !(active(lim) || m.shut === t.id)) continue;
      net.cancel(t.mid);
      t.state = 'limited';
      save(c);
      if (c === cur) paint(t);
    }
    return paintLimit();
  }
  const c = convs.get(m.cid);
  if (!c) return;
  if (m.k === 'ti') {
    c.title = okText(m.title, 40) || c.title;
    if (c === cur) $('#title').textContent = c.title;
    save(c);
    return paintList();
  }
  const t = c.turns.find((x) => x.id === m.qid);
  if (!t || t.state !== 'pending' || m.n !== t.n) return;
  if (m.k === 'st') {
    t.sent = true;
    t.log.push({ text: okText(m.text, 60) });
  } else if (m.k === 'a') {
    const a = { id: String(m.id), text: okText(m.text), img: okImg(m.img), sec: Math.max(0, Math.round(+m.sec || 0)), log: t.log, fb: 0, n: t.n };
    t.vi = t.as.push(a) - 1;
    t.state = 'done';
    t.sent = true;
    c.upd = Date.now();
    if (c === cur) fresh.add(a.id); else toast(`「${c.title}」有新回答`);
    if (document.hidden) document.title = `(1) ${host.name}回你了`;
  } else return;
  save(c);
  if (c === cur) paint(t);
}
let shown = '';
function refresh() { // 只有狀態真的變了才重畫等待中的那一則
  const now = `${links > 0}${hostOn()}${host.name}`;
  if (now === shown) return;
  shown = now;
  paintStatus();
  const w = waiting();
  if (w) paint(w);
}

// ---------- 開始 ----------
async function boot() {
  paintName();
  paintStatus();
  setMode('text');
  const secret = location.hash.slice(1);
  if (!isSecret(secret)) { open(null); return wall($('#lost')); }
  const room = await roomId(secret);
  limKey = 'lim.' + room;
  lim = pref.get(limKey, lim);
  store = await openStore('gld-p-' + room);
  for (const c of await store.all()) convs.set(c.cid, c);
  net = await openRoom(secret, {
    me, onMessage,
    onLink: (n) => { const up = !links && n; links = n; refresh(); if (up) hello(); },
  });
  for (const c of convs.values()) for (const t of c.turns) if (t.state === 'pending' && !t.sent) sendQ(c, t);
  open([...convs.values()].sort((a, b) => b.upd - a.upd).find((c) => c.turns.at(-1)?.state === 'pending') ?? null);
  paintLimit();
  net.armBye('h', { k: 'bye' });
  setInterval(() => { if (!document.hidden) hello(); }, 25_000);
  setInterval(() => {
    refresh();
    paintLimit();
    for (const x of document.querySelectorAll('time[data-since]')) x.textContent = dur(Math.max(0, Math.round((Date.now() - x.dataset.since) / 1000)));
  }, 1000);
  const back = () => { if (document.hidden) return; paintName(); net.wake(); hello(); };
  document.addEventListener('visibilitychange', back);
  addEventListener('pageshow', (e) => { if (e.persisted) { net.armBye('h', { k: 'bye' }); back(); } });
  if (!nick) askNick();
}
addEventListener('hashchange', () => location.reload());
boot();
