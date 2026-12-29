// AI 後台：你扮演 AI
import { $, el, icons, face, md, okImg, okText, openStore, pref, copy, toast, dur, composer, wall, active, left, DEFAULT_AI, OWNER } from './common.js';
import { openRoom, newId, newSecret, isSecret, roomId, ownerMark } from './net.js';
import { createPad } from './draw.js';

// 想加自己的梗，改這兩排就好
const STATES = [
  '正在搜尋網路', '翻課本中', '問隔壁同學中', '泡咖啡中', '假裝在思考', '重新開機中', '去上廁所了', '正在驗算',
  '正在問 ChatGPT', '題目看不懂，再看一次', '正在擲筊，已經三個笑筊', '被媽媽叫去倒垃圾', '剛剛睡著了，重新思考',
  '正在數手指頭', '寫到一半發現寫錯', '正在說服自己這是對的', '手機剩 3% 電', '偷看隔壁的答案', '正在燒肝',
  '跟老闆吵加班費', '假裝沒看到這題', '電風扇開始大叫', '正在等紅燈', '正在通靈',
];
const CANNED = [
  '這是一個很棒的問題！', '你說得對，我剛剛搞錯了。', '抱歉，我無法協助這個要求。',
  '需要我幫你整理成表格嗎？', '身為一個 AI，我也想下班。',
  '先說結論：我不知道。', '這題超出我的薪水範圍。', '根據我剛剛編的資料，答案是肯定的。', '好問題，下一題。',
  '我的知識只更新到昨晚睡著之前。', '這題我會，但我不想講。', '建議你去問真的 AI。', '答案是 67。', '你這題有附加班費嗎？',
  '讓我用更簡單的方式解釋：就是這樣。', '為了省電，我只回答一半：因為', '剛剛那句你就當沒看到。', '抱歉久等了，我剛剛在吃飯。',
  '先確認一下，你是機器人嗎？因為我不是。', '以上內容純手工打字，錯字也是手工的。', '照這個寫作業，後果自負。',
];
const SLOW = 90; // 讓同學等超過幾秒，計時器變紅
const PLAYER_GONE = 90_000;

// ---------- 門鎖：沒有專屬連結的人停在這裡，後面都不會執行 ----------
if (OWNER) {
  const given = location.hash.slice(1);
  if (given) history.replaceState(null, '', location.pathname);
  if (isSecret(given) && (await ownerMark(given)) === OWNER) pref.set('owner', given);
  if ((await ownerMark(pref.get('owner', ''))) !== OWNER) {
    $('#locked-face').innerHTML = face('off', 60);
    wall($('#locked'));
    await new Promise(() => {});
  }
}

const lane = $('#lane'), thread = $('#thread'), input = $('#input');
const convs = new Map(), peers = new Map(), drafts = new Map();
let cur = null, links = 0, net = null, store = null, drawing = false, sound = pref.get('sound', true);
let ai = { ...DEFAULT_AI, ...pref.get('ai', {}) };
let secret = pref.get('room');
if (!isSecret(secret ?? '')) pref.set('room', (secret = newSecret()));
const link = new URL('./', location.href).href.split('#')[0] + '#' + secret;

const pad = createPad(() => paintSend());
$('#padbox').append(pad.root);

// ---------- 靜態的部分 ----------
$('#menu').innerHTML = icons.menu;
$('#invite').innerHTML = icons.invite;
$('#invite').append('邀請同學');
$('#settings').innerHTML = icons.gear;
$('#settings').append('設定');
$('#draw').innerHTML = icons.pen;
$('#draw').append('畫圖');
$('#send').innerHTML = icons.up;
$('#mascot').innerHTML = face('idle', 70);
$('#link').value = link;
$('#link').onclick = (e) => e.target.select();
$('#copy').onclick = () => copy(link, '連結已複製，傳給同學吧');

const side = (on) => { document.body.classList.toggle('show-side', on); $('#scrim').hidden = !on; };
$('#menu').onclick = () => side(true);
$('#scrim').onclick = () => side(false);
$('#invite').onclick = () => open(null);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
for (const x of [$('#states'), $('#canned')]) { // 滑鼠滾輪也能左右捲
  x.addEventListener('wheel', (e) => { if (e.deltaY && !e.shiftKey) { x.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
}
const insert = (s) => {
  input.setRangeText(s, input.selectionStart, input.selectionEnd, 'end');
  input.focus();
  fit();
  paintSend();
};
$('#states').append(el('button', { type: 'button', onclick: () => tell(pick(STATES)) }, '隨機一個'), ...STATES.map((s) => el('button', { type: 'button', onclick: () => tell(s) }, s)),
  el('button', { type: 'button', onclick: () => { const s = input.value.trim().slice(0, 60); if (!s) return toast('先在輸入框打字，再按這顆'); tell(s); input.value = ''; fit(); paintSend(); } }, '用輸入框的字當狀態'));
$('#canned').append(el('button', { type: 'button', onclick: () => insert(pick(CANNED)) }, '隨機一句'),
  ...CANNED.map((s) => el('button', { type: 'button', onclick: () => insert(s) }, s)));
$('#draw').onclick = () => setDraw(!drawing);
const fit = composer(input, () => reply());
input.addEventListener('input', () => paintSend());
$('#reply').onsubmit = (e) => { e.preventDefault(); reply(); };

function paintSound() {
  $('#sound').innerHTML = sound ? icons.sound : icons.mute;
  $('#sound').append(sound ? '提示音：開' : '提示音：關');
  $('#sound').setAttribute('aria-pressed', String(sound));
}
$('#sound').onclick = () => { sound = !sound; pref.set('sound', sound); paintSound(); if (sound) beep(); };
$('#settings').onclick = () => { side(false); $('#ai-name').value = ai.name; $('#ai-ver').value = ai.ver; armed = false; $('#reset').textContent = '換新的邀請連結'; $('#set').showModal(); };
$('#set form').onsubmit = () => {
  ai = { name: $('#ai-name').value.trim() || DEFAULT_AI.name, ver: $('#ai-ver').value.trim() };
  pref.set('ai', ai);
  paintName();
  beat();
};
let armed = false;
$('#reset').onclick = (e) => {
  if (!armed) { armed = true; e.target.textContent = '確定要換？再按一次'; return; }
  net?.send('all', { k: 'hb', on: false, ...ai });
  pref.set('room', newSecret());
  setTimeout(() => location.reload(), 400);
};
$('#retitle').onclick = () => { $('#ti-in').value = cur.title; $('#ti').showModal(); };
$('#ti form').onsubmit = () => {
  const v = $('#ti-in').value.trim();
  if (!v || !cur) return;
  cur.title = v;
  net.reliable(cur.pid, { k: 'ti', cid: cur.cid, title: v });
  store.put(cur);
  paintHead();
  paintList();
};

// ---------- 使用上限：真的鎖住他的輸入框 ----------
const limits = new Map(Object.entries(pref.get('limits', {}))); // 同學 id → { until, v }
const limited = (pid) => active(limits.get(pid));
let wasLimited = '';
function setLimit(pid, until) {
  const l = { until, v: Date.now() };
  limits.set(pid, l);
  pref.set('limits', Object.fromEntries(limits));
  net.reliable(pid, { k: 'lim', ...l });
  for (const c of convs.values()) {
    const t = c.pid === pid && until && pendingOf(c);
    if (!t) continue;
    t.state = 'limited';
    store.put(c);
    paint(c, t);
  }
  paintList();
  paintLive();
}
$('#lim').addEventListener('close', () => {
  const v = +$('#lim').returnValue;
  if (v && cur) setLimit(cur.pid, v === -1 ? -1 : Date.now() + v * 60_000);
});

let audio = null;
addEventListener('pointerdown', () => { audio ??= new AudioContext(); audio.resume(); });
function beep() {
  if (!sound || !audio) return;
  [[660, 0], [880, 0.13]].forEach(([hz, at]) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.frequency.value = hz;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + 0.25);
  });
}

// ---------- 畫面 ----------
const pendingOf = (c) => { const t = c?.turns.at(-1); return t?.state === 'pending' ? t : null; };
const online = (pid) => Date.now() - (peers.get(pid) ?? 0) < PLAYER_GONE;
const waited = (t) => Math.max(0, Math.round((Date.now() - t.at) / 1000));
const nearEnd = () => thread.scrollHeight - thread.scrollTop - thread.clientHeight < 140;

function paintName() {
  $('#brand').textContent = `${ai.name}後台`;
  input.placeholder = drawing ? '配一句話（可以不寫）' : `以${ai.name}的身分回答`;
  paintTab();
}
function paintTab() {
  const n = [...convs.values()].filter(pendingOf).length;
  document.title = (n ? `(${n}) ` : '') + `${ai.name}後台`;
}
function paintStatus() {
  $('#status').textContent = links ? '上班中' : '連線中';
  $('#status').classList.toggle('on', links > 0);
}
function paintList() {
  const all = [...convs.values()].sort((a, b) => !!pendingOf(b) - !!pendingOf(a) || b.upd - a.upd);
  $('#list').replaceChildren(...all.map((c) => {
    const w = pendingOf(c);
    return el('button', { type: 'button', class: 'conv', 'aria-current': String(c === cur), onclick: () => open(c) },
      el('b', { class: 'clip' }, c.nick), el('small', { class: 'clip' }, c.title),
      !w && limited(c.pid) && el('span', { class: 'wait' }, '已達上限'),
      w && el('span', { class: 'wait' + (waited(w) > SLOW ? ' long' : ''), 'data-since': w.at }, dur(waited(w))));
  }));
  if (!all.length) $('#list').append(el('p', { class: 'note', style: 'padding:4px 10px;margin:0' }, '還沒有人來問'));
  paintTab();
}
function paintHead() {
  $('#title').textContent = cur ? `${cur.nick}：${cur.title}` : '邀請同學';
  $('#retitle').hidden = !cur;
}
function paintLive() {
  const t = pendingOf(cur), l = cur && limits.get(cur.pid), locked = active(l);
  const lock = locked
    ? el('button', { type: 'button', class: 'ghost lock', onclick: () => setLimit(cur.pid, 0) }, '恢復額度')
    : el('button', { type: 'button', class: 'ghost lock', onclick: () => { $('#lim').returnValue = ''; $('#lim').showModal(); } }, '達到使用上限');
  $('#live').replaceChildren(...(locked
    ? [el('span', {}, '他被鎖住了，不能打字。'), l.until === -1 ? el('span', {}, '等你恢復') : el('span', { 'data-until': l.until }, `還有 ${left(l)}`)]
    : t
    ? [drawing && el('div', { class: 'topic' }, `題目：${t.text || '看他附的照片'}`), el('span', {}, '他現在看到：', el('b', {}, t.log.at(-1)?.text ?? (t.mode === 'draw' ? '正在畫' : '思考中'))), el('span', { 'data-since': t.at }, dur(waited(t)))].filter(Boolean)
    : [el('span', {}, '沒有等待中的問題，等他問下一題。')]), lock);
  $('#states').hidden = !t;
  paintSend();
}
function paintSend() {
  $('#send').disabled = !pendingOf(cur) || !(input.value.trim() || (drawing && pad.dirty));
}
function setDraw(on) {
  drawing = on;
  $('#draw').setAttribute('aria-pressed', String(on));
  $('#padbox').hidden = !on;
  $('#write').hidden = on;
  $('#hint').hidden = on;
  input.rows = on ? 1 : 2;
  fit();
  paintName();
  paintLive();
}
function open(c) {
  if (cur) drafts.set(cur.cid, { text: input.value, drawing, pad: pad.dirty ? pad.stash() : null });
  cur = c;
  side(false);
  const d = c && drafts.get(c.cid);
  input.value = d?.text ?? '';
  fit();
  if (d?.pad) pad.restore(d.pad); else pad.reset();
  setDraw(d ? d.drawing : pendingOf(c)?.mode === 'draw');
  $('#start').hidden = !!c;
  $('#dock').hidden = !c;
  lane.hidden = !c;
  lane.replaceChildren(...(c?.turns ?? []).map(turnNode));
  thread.scrollTop = c ? thread.scrollHeight : 0;
  paintHead();
  paintList();
  paintLive();
}
function paint(c, t) {
  if (c === cur) {
    const stick = nearEnd(), old = document.getElementById('t-' + t.id);
    if (old) old.replaceWith(turnNode(t)); else lane.append(turnNode(t));
    paintLive();
    if (stick || !old) thread.scrollTop = thread.scrollHeight;
  }
  paintList();
}
function turnNode(t) {
  return el('article', { class: 'turn', id: 't-' + t.id },
    el('div', { class: 'ask' },
      t.mode === 'draw' && el('div', { class: 'tag', svg: icons.pen + '他要你畫圖' }),
      t.img && el('img', { src: t.img, alt: '他附的照片' }), t.text),
    t.as.map((a, i) => el('div', { class: 'mine' },
      a.img && el('div', { class: 'pic' }, el('img', { src: a.img, alt: '你畫的圖' })),
      a.text && el('div', { class: 'answer' }, md(a.text)),
      el('div', { class: 'meta' }, [t.as.length > 1 && `第 ${i + 1} 版`, `想了 ${dur(a.sec)}`, a.ok ? '已送達' : online(cur.pid) ? '傳送中' : '他不在線上，回來就會收到', a.fb === 1 && '他按了讚', a.fb === -1 && '他按了倒讚'].filter(Boolean).join('，')))),
    t.state === 'pending' && t.n > 0 && el('p', { class: 'note' }, '他按了重新生成，要你再答一次。'),
    t.state === 'stopped' && el('p', { class: 'note' }, '他等不下去，按了停止。'),
    t.state === 'limited' && el('p', { class: 'note' }, '他達到使用上限，這題不用答了。'));
}

// ---------- 動作 ----------
function tell(text) {
  const t = pendingOf(cur);
  if (!t) return;
  t.log.push({ text });
  net.reliable(cur.pid, { k: 'st', cid: cur.cid, qid: t.id, n: t.n, text });
  store.put(cur);
  paintLive();
}
function reply() {
  const t = pendingOf(cur), text = input.value.trim(), img = drawing && pad.dirty ? pad.toImage() : null;
  if (!t || (!text && !img)) return;
  const a = { id: newId(), text, img, sec: waited(t), n: t.n, ok: false, fb: 0 };
  t.as.push(a);
  t.state = 'done';
  cur.upd = Date.now();
  deliver(cur, t, a);
  store.put(cur);
  input.value = '';
  fit();
  pad.reset();
  setDraw(false);
  paint(cur, t);
}
function deliver(c, t, a) {
  net.reliable(c.pid, { k: 'a', cid: c.cid, qid: t.id, n: a.n, id: a.id, text: a.text, img: a.img, sec: a.sec }, () => {
    a.ok = true;
    store.put(c);
    paint(c, t);
  });
}

// ---------- 收訊息 ----------
const beat = () => net?.send('all', { k: 'hb', on: true, ...ai });
function onMessage(m) {
  peers.set(m.f, Date.now());
  if (m.k === 'bye') return void peers.delete(m.f);
  net.peerSeen(m.f);
  if (m.k === 'hi') {
    beat();
    const l = limits.get(m.f); // 每次打招呼都重報一次，漏掉的會補上
    net.send(m.f, { k: 'lim', until: active(l) ? l.until : 0, v: l?.v ?? Date.now() });
    const nick = okText(m.nick, 16);
    for (const c of convs.values()) if (nick && c.pid === m.f && c.nick !== nick) { c.nick = nick; store.put(c); paintList(); if (c === cur) paintHead(); }
    return;
  }
  let c = convs.get(m.cid);
  if (c && c.pid !== m.f) return;
  if (m.k === 'q') {
    if (typeof m.cid !== 'string' || typeof m.qid !== 'string') return;
    if (!c) convs.set(m.cid, (c = { cid: m.cid, pid: m.f, nick: okText(m.nick, 16) || '同學', title: okText(m.title, 40) || '新對話', turns: [], upd: 0 }));
    let t = c.turns.find((x) => x.id === m.qid);
    if (!t) c.turns.push((t = { id: m.qid, text: okText(m.text, 4000), img: okImg(m.img), mode: m.mode === 'draw' ? 'draw' : 'text', as: [] }));
    else if (!(m.n > t.n)) return;
    Object.assign(t, { n: +m.n || 0, state: 'pending', at: Date.now(), log: [] });
    c.upd = Date.now();
    if (limited(m.f)) { // 剛好在鎖住的瞬間送出來的
      t.state = 'limited';
      store.put(c);
      net.reliable(m.f, { k: 'lim', ...limits.get(m.f), shut: t.id });
      return paint(c, t);
    }
    store.put(c);
    beep();
    if (!cur) open(c);
    else {
      if (c === cur && t.mode === 'draw' && !input.value.trim()) setDraw(true);
      paint(c, t);
      if (c !== cur) toast(`${c.nick}在等你回答`);
    }
    return;
  }
  const t = c?.turns.find((x) => x.id === m.qid);
  if (!t) return;
  if (m.k === 'stop' && m.n === t.n && t.state === 'pending') t.state = 'stopped';
  else if (m.k === 'fb') { const a = t.as.find((x) => x.n === m.n); if (a) a.fb = [1, -1].includes(m.v) ? m.v : 0; } else return;
  store.put(c);
  paint(c, t);
}

// ---------- 開始 ----------
async function boot() {
  paintName();
  paintSound();
  paintStatus();
  const qr = window.qrcode(0, 'M');
  qr.addData(link);
  qr.make();
  $('#qr').innerHTML = qr.createSvgTag({ scalable: true, margin: 0 });
  store = await openStore('gld-h-' + (await roomId(secret)));
  for (const c of await store.all()) convs.set(c.cid, c);
  net = await openRoom(secret, {
    me: 'h', onMessage,
    onLink: (n) => { const up = !links && n; links = n; paintStatus(); if (up) beat(); },
  });
  for (const c of convs.values()) for (const t of c.turns) for (const a of t.as) if (!a.ok) deliver(c, t, a);
  open([...convs.values()].filter(pendingOf).sort((a, b) => pendingOf(a).at - pendingOf(b).at)[0] ?? null);
  const bye = () => net.armBye('all', { k: 'hb', on: false, ...ai });
  bye();
  setInterval(beat, 20_000);
  setInterval(() => {
    for (const x of document.querySelectorAll('[data-since]')) {
      const s = Math.max(0, Math.round((Date.now() - x.dataset.since) / 1000));
      x.textContent = dur(s);
      if (x.classList.contains('wait')) x.classList.toggle('long', s > SLOW);
    }
    for (const x of document.querySelectorAll('[data-until]')) x.textContent = `還有 ${left({ until: +x.dataset.until })}`;
    const now = [...limits.keys()].filter(limited).join();
    if (now !== wasLimited) { wasLimited = now; paintList(); paintLive(); }
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { net.wake(); beat(); } });
  addEventListener('pageshow', (e) => { if (e.persisted) { bye(); net.wake(); beat(); } });
}
boot();
