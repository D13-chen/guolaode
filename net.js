// 連線層：訊息經過公開的 MQTT 轉送站，內容先用邀請連結裡的密鑰加密（AES-GCM）。
// 同一則訊息同時送三個站，收到重複的就丟掉，所以壞一兩個站也能玩。
/* global mqtt */
const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];
const RETRY = [3000, 5000, 9000, 15000]; // 沒收到回條就重送；送完四次改等對方上線再送

const te = new TextEncoder();
const td = new TextDecoder();
const hex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(s)));

export const ownerMark = async (key) => hex(await sha('gld-owner|' + key));
export const newId = (bytes = 8) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
export const newSecret = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
    .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
export const isSecret = (s) => /^[\w-]{22}$/.test(s);
export const roomId = async (secret) => hex((await sha('gld-topic|' + secret)).slice(0, 16));

// me: 'h'（扮演 AI 的人）或玩家 id
export async function openRoom(secret, { me, onMessage, onLink }) {
  const key = await crypto.subtle.importKey('raw', await sha('gld-key|' + secret), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const base = 'gld/' + (await roomId(secret)) + '/';
  const inbox = me === 'h' ? [base + 'h'] : [base + me, base + 'all'];

  const seen = new Set();
  const remember = (id) => {
    if (seen.has(id)) return false;
    seen.add(id);
    if (seen.size > 3000) seen.delete(seen.values().next().value);
    return true;
  };

  async function seal(msg) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(msg))));
    const out = new Uint8Array(12 + ct.length);
    out.set(iv);
    out.set(ct, 12);
    return out;
  }
  const put = (to, packet) => {
    for (const c of clients) if (c.connected) c.publish(base + to, packet, { qos: 0 });
  };
  const linked = () => clients.filter((c) => c.connected).length;

  async function send(to, msg) {
    if (linked()) put(to, await seal({ m: newId(), f: me, ...msg }));
  }

  // ---- 要回條的訊息 ----
  const outbox = new Map();
  function reliable(to, msg, onAck) {
    const m = newId();
    outbox.set(m, { to, msg: { ...msg, m, f: me, r: 1 }, onAck, tries: 0, next: 0 });
    flush();
    return m;
  }
  const cancel = (m) => outbox.delete(m);
  async function flush() {
    if (!linked()) return;
    const now = Date.now();
    for (const it of outbox.values()) {
      if (it.tries >= RETRY.length || now < it.next) continue;
      it.next = now + RETRY[it.tries++];
      put(it.to, await seal(it.msg));
    }
  }
  setInterval(flush, 1000);
  // 對方有動靜：把先前送不到的重新排進去
  function peerSeen(id) {
    for (const it of outbox.values()) if (it.to === id && it.tries >= RETRY.length) { it.tries = 0; it.next = 0; }
    flush();
  }

  async function receive(raw) {
    const u8 = new Uint8Array(raw);
    if (u8.length < 29 || !remember(hex(u8.slice(0, 12)))) return; // 其他轉送站送來的同一包
    let msg;
    try {
      msg = JSON.parse(td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u8.slice(0, 12) }, key, u8.slice(12))));
    } catch {
      return; // 不是這個房間的人送的
    }
    if (!msg || typeof msg.f !== 'string' || msg.f === me) return;
    if (msg.k === 'ok') {
      const it = outbox.get(msg.ref);
      if (it) { outbox.delete(msg.ref); it.onAck?.(); }
      return;
    }
    if (msg.r) send(msg.f, { k: 'ok', ref: msg.m });
    if (remember(msg.m)) onMessage(msg);
  }

  const clients = BROKERS.map((url) => {
    const c = mqtt.connect(url, {
      clientId: 'gld' + newId(), protocolVersion: 4, clean: true, resubscribe: false,
      keepalive: 25, reconnectPeriod: 3000, connectTimeout: 12000, queueQoSZero: false,
    });
    c.on('connect', () => c.subscribe(inbox, { qos: 0 }, (err) => {
      if (err) return;
      onLink(linked());
      for (const it of outbox.values()) { it.tries = 0; it.next = 0; }
      flush();
    }));
    c.on('close', () => onLink(linked()));
    c.on('error', () => {});
    c.on('message', (_t, p) => receive(p));
    return c;
  });

  // 關頁面時來不及加密，所以「我走了」要先包好
  let bye = null;
  const armBye = async (to, msg) => { bye = { to, packet: await seal({ m: newId(), f: me, ...msg }) }; };
  addEventListener('pagehide', () => { if (bye) put(bye.to, bye.packet); });

  return {
    send, reliable, cancel, peerSeen, armBye, linked,
    wake: () => clients.forEach((c) => { if (!c.connected && !c.reconnecting) c.reconnect(); }),
    close: () => clients.forEach((c) => c.end(true)),
  };
}
