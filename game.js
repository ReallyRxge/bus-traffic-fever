'use strict';
// Bus Bay Fever: drawing, animation, sound and saved progress. The rules live in engine.js.

const E = Engine, $ = id => document.getElementById(id);
const TAU = Math.PI * 2, UP = -Math.PI / 2;
const COLOURS = ['#e4373c', '#2c78e0', '#36a64f', '#f6c21c', '#8b4bd6', '#f57f20', '#f277b6', '#22bccb', '#8c5a3a'];
const SKIN = ['#f3c9a5', '#d99b6c', '#a96b43', '#6f4429', '#ffdcc0'];
const NAMES = ['Harbour Road', 'Station Street', 'Mill Lane', 'Market Square', 'Castle Hill', 'Park Avenue', 'Bridge Street', 'Church Row', 'Orchard Way', 'Ferry Terminal', 'King Street', 'Library Corner', 'Windmill Rise', 'Canal Side', 'Hospital', 'Stadium', 'Clock Tower', 'Beach Parade', 'Museum', 'Airport'];
const PRICE = { undo: 15, lift: 40, bay: 50 };
const W = 400, H = 636, BAY_Y = 165, STREET_Y = 106, PER_ROW = 22;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- saved progress ----------
const KEY = 'bus-bay-fever';
const save = { level: 1, best: 1, coins: 100, sound: true, symbols: false };
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* private mode: play without saving */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* ignore */ } };

// ---------- sound: all synthesised, no files ----------
let audio;
function tone(freq, dur, { type = 'triangle', vol = 0.12, to = freq, at = 0 } = {}) {
  if (!save.sound) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const t = audio.currentTime + at, o = audio.createOscillator(), g = audio.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + dur);
  } catch { /* no audio available */ }
}
const sfx = {
  go: () => tone(110, 0.35, { type: 'sawtooth', vol: 0.05, to: 210 }),
  honk: () => { tone(330, 0.16, { type: 'square', vol: 0.05 }); tone(415, 0.16, { type: 'square', vol: 0.05 }); },
  board: n => tone(420 + n * 45, 0.07, { vol: 0.08 }),
  full: () => { tone(784, 0.14); tone(1047, 0.25, { at: 0.1 }); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { at: i * 0.11 })),
  lose: () => [330, 277, 220].forEach((f, i) => tone(f, 0.35, { at: i * 0.17 })),
};
const buzz = ms => { if (navigator.vibrate) navigator.vibrate(ms); };

// ---------- game state ----------
let G;            // the level being played
let lifting = false;
let result = () => {}; // reopens the win or stuck ticket
let view = { k: 1, ox: 0, oy: 0, w: 0, h: 0 };

function start(n, run) {
  const level = E.generate(n);
  G = {
    level, over: false, paid: false, bayCount: E.BAYS, seq: 0, clock: 0, timer: 0.4,
    lot: level.vehicles.map(v => ({ ...v, bump: null, shake: 0, seen: !v.mystery })),
    bays: [], leaving: [], walkers: [], bits: [], history: [],
    queue: level.queue.map((c, i) => ({ c, at: i + 3, skin: (i * 7 + n) % 5 })),
  };
  if (run) restore(run);
  save.level = n; save.best = Math.max(save.best, n); store();
  lifting = false; result = () => {};
  $('num').textContent = n;
  $('route').textContent = NAMES[(n - 1) % NAMES.length];
  say(({
    1: 'Tap a bus to send it to a bay. It drives the way its arrow points.',
    2: 'Passengers board in order. Check who is at the front of the queue.',
    3: 'If all five bays fill up and nobody can board, you are stuck.',
    12: 'Grey buses show their colour once their way out is clear.',
  })[n] || ['', 'Hard route', 'Rush hour: very hard route'][level.tier], n <= 3 || n === 12 ? 0 : 2200);
  if (!run) keepGame();
  hud(); paintGround(); wake();
}

// ---------- keeping a half-played level ----------
// Saved whenever the board goes still or the app is hidden, so closing it or updating loses nothing.
const RUN = KEY + '-run';
function snapshot() {
  return {
    lot: G.lot.map(v => ({ ...v, bump: null, shake: 0 })),
    bays: Array.from(G.bays, b => b && b.filled < b.cap ? { ...b, path: null } : null),
    queue: G.queue.map(p => ({ ...p })),
  };
}
// Anything that was still driving when the snapshot was taken is put straight in its bay.
function restoreBoard(s) {
  G.lot = s.lot;
  G.queue = s.queue;
  G.queue.forEach((p, i) => { p.at = i; });
  G.bays = s.bays.map(b => b && { ...b, state: 'bay', shown: b.filled, path: null });
  G.leaving = []; G.walkers = []; G.timer = 0.3; G.over = false;
}
function keepGame() {
  try {
    if (!G.queue.length) return localStorage.removeItem(RUN);
    localStorage.setItem(RUN, JSON.stringify({ n: G.level.n, bayCount: G.bayCount, seq: G.seq, board: snapshot(), history: G.history.slice(-5) }));
  } catch { /* no storage: the level restarts next time */ }
}
function restore(run) {
  restoreBoard(run.board);
  G.bayCount = run.bayCount; G.seq = run.seq; G.history = run.history;
}
function savedGame() {
  try { const run = JSON.parse(localStorage.getItem(RUN)); return run && run.n === save.level && run.board.queue.length ? run : null; } catch { return null; }
}
const canReload = () => !G.moving && !card.open && !lifting && !G.over;
addEventListener('pagehide', keepGame);
document.addEventListener('visibilitychange', () => { if (document.hidden) keepGame(); });

let sayTimer;
function say(text, ms = 0) {
  clearTimeout(sayTimer);
  $('hint').textContent = text || '';
  if (ms && text) sayTimer = setTimeout(() => { $('hint').textContent = ''; }, ms);
}

function hud() {
  $('coins').textContent = save.coins;
  $('left').textContent = G.queue.length ? G.queue.length + ' waiting' : '';
  $('undo').disabled = !G.history.length || save.coins < PRICE.undo;
  $('lift').disabled = !G.lot.length || (!lifting && save.coins < PRICE.lift);
  $('bay').disabled = G.bayCount >= E.MAX_BAYS || save.coins < PRICE.bay;
  $('lift').classList.toggle('on', lifting);
}

const bayX = i => 11 + 27 + i * 54;
const freeBay = () => { for (let i = 0; i < G.bayCount; i++) if (!G.bays[i]) return i; return -1; };

const remember = () => G.history.push(snapshot());

function undo() {
  const s = G.history.pop();
  if (!s) return;
  restoreBoard(s);
  hud(); wake();
}

function tapVehicle(v) {
  const slot = freeBay();
  if (slot < 0) { v.shake = 0.3; sfx.honk(); buzz(30); say('All bays are full', 1400); return wake(); }
  if (!lifting && !E.isClear(v, G.lot)) {
    if (!v.bump) {
      const hit = E.firstHit(v, G.lot);
      v.bump = { t: 0, dist: hit ? hit.dist : 0, hit: hit && hit.hit, done: false };
    }
    return wake();
  }
  remember();
  const air = lifting;
  if (air) { save.coins -= PRICE.lift; store(); lifting = false; say(''); }
  G.lot = G.lot.filter(o => o !== v);
  G.bays[slot] = {
    colour: v.colour, cap: v.cap, len: v.len, wid: v.wid, filled: 0, shown: 0, seq: G.seq++, slot,
    state: 'in', d: 0, speed: 90, air, path: air ? line([[v.x, v.y], [bayX(slot), BAY_Y]]) : routeIn(v, bayX(slot)),
    from: { x: v.x, y: v.y, a: v.a }, k: v.wid / 25,
  };
  G.lot.forEach(o => { if (!o.seen && E.isClear(o, G.lot)) o.seen = true; });
  sfx.go();
  if (G.level.n === 1 && G.history.length === 2) say('');
  hud(); wake();
}

// ---------- driving routes ----------
function line(pts) {
  const at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, at, len: at[at.length - 1] };
}
function routeIn(v, bx) {
  const L = 17, R = W - 17, T = 220, B = 617;
  const c = Math.cos(v.a), s = Math.sin(v.a), hits = [];
  if (c > 0.01) hits.push([(R - v.x) / c, 'side']);
  if (c < -0.01) hits.push([(L - v.x) / c, 'side']);
  if (s > 0.01) hits.push([(B - v.y) / s, 'bottom']);
  if (s < -0.01) hits.push([(T - v.y) / s, 'top']);
  const [t, wall] = hits.sort((a, b) => a[0] - b[0])[0];
  const x = v.x + c * t, y = v.y + s * t, pts = [[v.x, v.y], [x, y]];
  const side = wall === 'side' ? x : (x + bx < W ? L : R);
  if (wall === 'bottom') pts.push([side, B]);
  if (wall !== 'top') pts.push([side, T]);
  pts.push([bx, T], [bx, BAY_Y]);
  return line(pts.filter((p, i) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.5));
}
function along(path, d) { // carries on in a straight line past either end
  const { pts, at } = path;
  let i = 1;
  while (i < pts.length - 1 && at[i] < d) i++;
  const f = (d - at[i - 1]) / ((at[i] - at[i - 1]) || 1);
  return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
}
function pose(path, d) { // follow front and back axles, which rounds the corners
  const f = along(path, d + 13), b = along(path, d - 13);
  return { x: (f[0] + b[0]) / 2, y: (f[1] + b[1]) / 2, a: Math.atan2(f[1] - b[1], f[0] - b[0]) };
}

// ---------- queue ----------
function queueSpot(i) {
  const row = Math.floor(i / PER_ROW), n = i % PER_ROW;
  return [28 + (row % 2 ? PER_ROW - 1 - n : n) * 16.4, 77 - row * 25];
}
function queuePos(f) {
  const i = Math.floor(f), a = queueSpot(i), b = queueSpot(i + 1), t = f - i;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

// ---------- one tick; returns true while anything is moving ----------
function update(dt) {
  let busy = false;
  G.clock += dt;
  for (const v of G.lot) {
    if (v.shake > 0) { v.shake -= dt; busy = true; }
    if (v.bump) {
      const b = v.bump, out = 0.06 + b.dist / 420;
      b.t += dt; busy = true;
      if (b.t >= out && !b.done) {
        b.done = true; sfx.honk(); buzz(25);
        if (b.hit) b.hit.shake = 0.3;
      }
      if (b.t >= out * 2) v.bump = null;
    }
  }
  for (const b of G.bays) if (b && b.state === 'in') {
    busy = true;
    b.speed = Math.min(b.air ? 420 : 640, b.speed + 1500 * dt);
    b.d += b.speed * dt;
    if (b.d >= b.path.len) { b.state = 'bay'; b.path = null; }
  }
  for (const b of G.leaving) { b.speed = Math.min(700, b.speed + 1100 * dt); b.d += b.speed * dt; busy = true; }
  G.leaving = G.leaving.filter(b => b.d < b.path.len);

  for (const w of G.walkers) {
    w.t += dt / 0.24; busy = true;
    if (w.t >= 1) {
      w.bus.shown++; sfx.board(w.bus.shown);
      if (w.bus.shown === w.bus.cap) depart(w.bus);
    }
  }
  G.walkers = G.walkers.filter(w => w.t < 1);

  G.queue.forEach((p, i) => {
    if (p.at > i) { p.at = Math.max(i, p.at - dt * Math.max(15, (p.at - i) * 12)); busy = true; }
  });

  G.timer -= dt;
  if (G.queue.length) {
    const bus = E.busFor(G.bays, G.queue[0].c);
    if (bus) {
      busy = true;
      if (bus.state === 'bay' && G.timer <= 0) {
        const p = G.queue.shift();
        bus.filled++;
        G.walkers.push({ c: p.c, skin: p.skin, bus, t: 0, from: queuePos(p.at) });
        G.timer = 0.068;
        hud();
      }
    } else if (!G.over && freeBay() < 0 && !G.walkers.length && G.bays.every(b => !b || b.state === 'bay')) {
      G.over = true; sfx.lose(); buzz(120); setTimeout(showLost, 450);
    }
  } else if (!G.over && !G.walkers.length) {
    G.over = true; setTimeout(won, 550);
  }
  for (const c of G.bits) { c.x += c.vx * dt; c.y += c.vy * dt; c.vy += 420 * dt; c.r += c.vr * dt; }
  G.bits = G.bits.filter(c => c.y < H + 60);
  const was = G.moving;
  G.moving = busy || G.bits.length > 0;
  if (was && !G.moving) settled();
  return G.moving || pointing();
}

function settled() {
  if (!G.over) keepGame();
  if (window.applyUpdate) applyUpdate();
}

function depart(b) {
  G.bays[b.slot] = null;
  b.path = line([[bayX(b.slot), BAY_Y], [bayX(b.slot), STREET_Y], [W / 2 + view.w / view.k / 2 + 60, STREET_Y]]);
  b.d = 0; b.speed = 60; G.leaving.push(b);
  sfx.full(); buzz(15);
}

const pointing = () => G.level.n === 1 && G.history.length < 2 && !G.over;

// ---------- drawing ----------
const canvas = $('game'), ctx = canvas.getContext('2d');
const ground = document.createElement('canvas');

function shade(hex, f) { // f below 0 darkens, above 0 lightens
  const n = parseInt(hex.slice(1), 16);
  return 'rgb(' + [n >> 16, (n >> 8) & 255, n & 255].map(c => Math.round(f < 0 ? c * (1 + f) : c + (255 - c) * f)).join() + ')';
}
const skins = {};
const skinOf = hex => skins[hex] ||= { roof: hex, rim: shade(hex, 0.28), side: shade(hex, -0.34), low: shade(hex, -0.48) };

function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

function paintGround() {
  const dpr = Math.min(3, devicePixelRatio || 1), c = ground.getContext('2d');
  ground.width = canvas.width; ground.height = canvas.height;
  const { k, ox, oy, w, h } = view, x0 = -ox / k, x1 = (w - ox) / k, y0 = -oy / k, y1 = (h - oy) / k;
  c.setTransform(k * dpr, 0, 0, k * dpr, ox * dpr, oy * dpr);
  c.fillStyle = '#79bd68'; c.fillRect(x0, y0, x1 - x0, y1 - y0);
  const r = E.rng(5);
  for (let i = 0; i < 260; i++) { // grass flecks
    c.fillStyle = i % 2 ? '#6db05d' : '#8acb78';
    c.fillRect(x0 + r() * (x1 - x0), 200 + r() * (y1 - 200), 3, 7);
  }
  // Paved square where people wait
  c.fillStyle = '#ecdcb9'; c.fillRect(x0, y0, x1 - x0, 90 - y0);
  c.strokeStyle = '#dfcb9f'; c.lineWidth = 1; c.beginPath();
  for (let y = 90; y > y0; y -= 25) { c.moveTo(x0, y); c.lineTo(x1, y); }
  for (let x = Math.floor(x0 / 33) * 33; x < x1; x += 33) { c.moveTo(x, y0); c.lineTo(x, 90); }
  c.stroke();
  // Street and kerb
  c.fillStyle = '#fff6dd'; c.fillRect(x0, 88, x1 - x0, 4);
  c.fillStyle = '#4b4f5b'; c.fillRect(x0, 92, x1 - x0, 30);
  c.strokeStyle = '#f3f0e4'; c.lineWidth = 2; c.setLineDash([12, 12]);
  c.beginPath(); c.moveTo(x0, STREET_Y + 1); c.lineTo(x1, STREET_Y + 1); c.stroke(); c.setLineDash([]);
  // Station yard: bays, ring road and lot
  c.fillStyle = '#fff6dd'; rr(c, -3, 118, W + 6, H - 115, 20); c.fill();
  c.fillStyle = '#4b4f5b'; rr(c, 0, 118, W, H - 118, 17); c.fill(); c.fillRect(0, 112, W, 30);
  c.fillStyle = '#626775'; rr(c, 33, 237, W - 66, 363, 10); c.fill();
  c.strokeStyle = '#777d8c'; c.lineWidth = 1.5; c.beginPath();
  for (let y = 262; y < 595; y += 30) { c.moveTo(46, y); c.lineTo(W - 46, y); }
  c.stroke();
  for (let i = 0; i < E.MAX_BAYS; i++) {
    const open = i < G.bayCount, x = bayX(i);
    c.fillStyle = open ? '#747a8a' : '#434651'; rr(c, x - 24, 126, 48, 78, 6); c.fill();
    c.strokeStyle = open ? '#fff' : '#6a6e7c'; c.lineWidth = 2.5; c.setLineDash(open ? [] : [6, 6]);
    c.beginPath(); c.moveTo(x - 24, 204); c.lineTo(x - 24, 126); c.moveTo(x + 24, 204); c.lineTo(x + 24, 126); c.stroke(); c.setLineDash([]);
    c.fillStyle = open ? '#969cab' : '#8a8e9c'; c.font = '700 26px Blind, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(open ? i + 1 : '+', x, BAY_Y);
  }
  // Trees fill wide screens
  for (let y = 175; y < y1 + 20; y += 52) for (let x = -34; x > x0 - 30; x -= 56) for (const m of [x, W - x]) {
    const tx = m + r() * 22 - 11, ty = y + r() * 24, s = 14 + r() * 9;
    c.fillStyle = '#0002'; c.beginPath(); c.ellipse(tx + 5, ty + 6, s, s * 0.8, 0, 0, TAU); c.fill();
    c.fillStyle = '#3f8f4b'; c.beginPath(); c.arc(tx, ty, s, 0, TAU); c.fill();
    c.fillStyle = '#58ab5c'; c.beginPath(); c.arc(tx - s * 0.2, ty - s * 0.28, s * 0.68, 0, TAU); c.fill();
  }
  // Bus stop flag at the front of the queue
  c.fillStyle = '#3a3d47'; c.fillRect(11, 50, 3, 38);
  c.fillStyle = '#b51f2b'; rr(c, 4, 42, 17, 17, 4); c.fill();
  c.fillStyle = '#fff'; rr(c, 7.500, 46, 10, 7, 1.5); c.fill(); c.fillRect(8.500, 53, 2, 2); c.fillRect(14.500, 53, 2, 2);
}

function drawVehicle(o) { // a stack of flat slices, which looks solid from any angle
  const { x, y, a, len, wid, k } = o, s = skinOf(o.colour), c = ctx, lift = o.z || 0;
  const slice = (z, inset, fill) => {
    c.save(); c.translate(x, y - z * k - lift); c.rotate(a); c.fillStyle = fill;
    rr(c, -len / 2 + inset, -wid / 2 + inset, len - inset * 2, wid - inset * 2, 5 * k); c.fill(); c.restore();
  };
  c.save(); c.translate(x + 2 + lift * 0.3, y + 3 + lift * 0.3); c.rotate(a); c.fillStyle = '#0003';
  rr(c, -len / 2, -wid / 2, len, wid, 6 * k); c.fill(); c.restore();
  slice(0, 1.5, '#1d1f26'); slice(1.5, 1, '#1d1f26');
  for (let z = 2.5; z < 5; z++) slice(z, 0, s.low);
  for (let z = 5; z < 8; z++) slice(z, 0.7, '#27394c');
  slice(8, 0, s.side); slice(9, 0, s.side); slice(10, 0, s.rim); slice(10.4, 1.4 * k, s.roof);
  c.save(); c.translate(x, y - 10.4 * k - lift); c.rotate(a); c.scale(k, k);
  const l = len / k, w = wid / k;
  c.fillStyle = '#27394c'; rr(c, l / 2 - 5.5, -w / 2 + 3, 3.5, w - 6, 1.5); c.fill(); // windscreen
  c.fillStyle = '#fff3b0'; c.fillRect(l / 2 - 1.6, -w / 2 + 3, 1.6, 4); c.fillRect(l / 2 - 1.6, w / 2 - 7, 1.6, 4);
  if (o.seats) {
    const cols = o.cap / 2, gap = Math.min(10, (l - 12) / cols);
    for (let i = 0; i < o.cap; i++) {
      const sx = l / 2 - 11 - Math.floor(i / 2) * gap, sy = i % 2 ? 5 : -5;
      c.beginPath(); c.arc(sx, sy, 3.7, 0, TAU);
      c.fillStyle = i < o.shown ? '#fff' : '#0005'; c.fill();
    }
  } else {
    const t = l > 60 ? 13 : l > 45 ? 10 : 7, off = o.mark ? 6 : -1;
    c.translate(off, 0);
    c.strokeStyle = '#fff'; c.fillStyle = '#fff'; c.lineWidth = 4; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(-t, 0); c.lineTo(t - 3, 0); c.stroke();
    c.beginPath(); c.moveTo(t - 3, -5); c.lineTo(t + 3, 0); c.lineTo(t - 3, 5); c.closePath(); c.fill(); c.lineWidth = 2; c.stroke();
    c.translate(-off, 0);
  }
  if (o.mark && !o.seats) {
    c.translate(-l / 2 + 8, 0); c.rotate(-a);
    c.fillStyle = '#17181c'; c.beginPath(); c.arc(0, 0, 6.5, 0, TAU); c.fill();
    c.fillStyle = '#fff'; c.font = '700 11px Blind, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(o.mark, 0, 0.8);
  }
  c.restore();
  if (lift) { // airlift rotor
    c.save(); c.translate(x, y - 20 * k - lift); c.scale(1, 0.6); c.rotate(G.clock * 28);
    c.fillStyle = '#17181ccc'; for (let i = 0; i < 4; i++) { c.rotate(Math.PI / 2); rr(c, 0, -2.5, 27, 5, 2); c.fill(); }
    c.restore();
  }
}

function drawPerson(x, y, colour, skin) {
  const c = ctx, s = skinOf(COLOURS[colour]);
  c.fillStyle = '#0002'; c.beginPath(); c.ellipse(x + 1, y + 7, 6, 3, 0, 0, TAU); c.fill();
  c.fillStyle = s.low; c.fillRect(x - 3.5, y + 2, 3, 5); c.fillRect(x + 0.5, y + 2, 3, 5);
  c.fillStyle = s.side; rr(c, x - 6, y - 6, 12, 11, 4.5); c.fill();
  c.fillStyle = s.roof; rr(c, x - 6, y - 6.500, 12, 9.5, 4.5); c.fill();
  c.fillStyle = SKIN[skin]; c.beginPath(); c.arc(x, y - 9.5, 4.3, 0, TAU); c.fill();
  c.fillStyle = skin === 4 ? '#b8702e' : '#3a2a22'; c.beginPath(); c.arc(x, y - 10.2, 4.4, Math.PI, TAU); c.fill();
  if (save.symbols) {
    c.fillStyle = '#fff'; c.font = '700 9px Blind, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('ABCDEFGHI'[colour], x, y - 1);
  }
}

const jiggle = t => t > 0 && !calm ? Math.sin(t * 60) * 2.4 * (t / 0.3) : 0;
const letter = c => save.symbols ? 'ABCDEFGHI'[c] : '';

function draw() {
  const dpr = Math.min(3, devicePixelRatio || 1), { k, ox, oy } = view;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(ground, 0, 0);
  ctx.setTransform(k * dpr, 0, 0, k * dpr, ox * dpr, oy * dpr);

  const list = [], sky = [];
  for (const v of G.lot) {
    let d = 0;
    if (v.bump) { const out = 0.06 + v.bump.dist / 420, t = v.bump.t / out; d = (t < 1 ? t : 2 - t) * (v.bump.dist + 1.5); }
    list.push({
      x: v.x + Math.cos(v.a) * d + jiggle(v.shake), y: v.y + Math.sin(v.a) * d, a: v.a, len: v.len, wid: v.wid, k: v.wid / 25, cap: v.cap,
      colour: v.seen ? COLOURS[v.colour] : '#9a9da6', mark: v.seen ? letter(v.colour) : '?',
    });
  }
  for (const b of [...G.bays, ...G.leaving]) if (b) {
    let p = { x: bayX(b.slot), y: BAY_Y, a: UP }, size = 1, z = 0;
    if (b.path) {
      const t = Math.min(1, b.d / b.path.len);
      p = pose(b.path, b.d);
      if (b.state === 'in') size = b.k + (1 - b.k) * t;
      if (b.air) {
        [p.x, p.y] = along(b.path, b.d);
        const turn = Math.atan2(Math.sin(UP - b.from.a), Math.cos(UP - b.from.a));
        p.a = b.from.a + turn * t; z = 0.1 + Math.sin(t * Math.PI) * 34;
      }
    }
    (z ? sky : list).push({
      ...p, z, k: size, len: b.len / b.k * size, wid: 25 * size, cap: b.cap, colour: COLOURS[b.colour],
      seats: b.state !== 'in', shown: b.shown, mark: letter(b.colour),
    });
  }
  list.sort((a, b) => a.y - b.y).forEach(drawVehicle);

  if (pointing()) {
    const v = G.lot.find(o => o.id === G.level.solution[G.history.length]);
    if (v) {
      const t = calm ? 0.5 : (G.clock * 1.1) % 1;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 5 * (1 - t) + 1; ctx.globalAlpha = 1 - t * 0.8;
      ctx.beginPath(); ctx.arc(v.x, v.y - 8, 22 + t * 26, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
  const shown = Math.min(G.queue.length, PER_ROW * 3);
  for (let i = shown - 1; i >= 0; i--) {
    const p = G.queue[i], [x, y] = queuePos(p.at), hop = p.at > i && !calm ? Math.abs(Math.sin(p.at * 5)) * 1.8 : 0;
    drawPerson(x, y - hop, p.c, p.skin);
  }
  for (const w of G.walkers) {
    const tx = bayX(w.bus.slot), ty = BAY_Y - 20;
    drawPerson(w.from[0] + (tx - w.from[0]) * w.t, w.from[1] + (ty - w.from[1]) * w.t - Math.sin(w.t * Math.PI) * 14, w.c, w.skin);
  }
  sky.forEach(drawVehicle);
  for (const c of G.bits) { ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.r); ctx.fillStyle = c.f; ctx.fillRect(-4, -2.5, 8, 5); ctx.restore(); }
}

// Only runs while something moves, so an idle game does not drain the battery.
let running = false, last = 0;
function wake() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const busy = update(dt);
  draw();
  if (busy) requestAnimationFrame(frame); else running = false;
}

function resize() {
  const w = $('stage').clientWidth, h = $('stage').clientHeight, dpr = Math.min(3, devicePixelRatio || 1);
  if (!w || !h) return;
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const k = Math.min(w / W, h / H);
  view = { k, w, h, ox: (w - W * k) / 2, oy: (h - H * k) / 2 };
  $('left').style.left = view.ox + (W - 8) * k + 'px';
  $('left').style.top = view.oy + (STREET_Y + 1) * k + 'px';
  if (G) { paintGround(); draw(); wake(); }
}

// ---------- input ----------
canvas.addEventListener('pointerdown', e => {
  if (G.over) return;
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left - view.ox) / view.k, y = (e.clientY - r.top - view.oy) / view.k;
  if (y > 124 && y < 206) {
    const i = Math.round((x - bayX(0)) / 54);
    if (i >= G.bayCount && i < E.MAX_BAYS) buyBay();
    return;
  }
  let best = null, bestD = 9; // forgiving: the nearest vehicle within a few pixels counts
  for (const v of G.lot) {
    const dx = x - v.x, dy = y - (v.y - 6 * v.wid / 25), c = Math.cos(v.a), s = Math.sin(v.a);
    const d = Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - v.len / 2), Math.max(0, Math.abs(dy * c - dx * s) - v.wid / 2));
    const score = d || Math.hypot(dx, dy) / 1000;
    if (score < bestD) { best = v; bestD = score; }
  }
  if (best) tapVehicle(best);
});

function buyBay() {
  if (G.bayCount >= E.MAX_BAYS) return false;
  if (save.coins < PRICE.bay) { say('An extra bay costs ' + PRICE.bay + ' coins', 1600); return false; }
  save.coins -= PRICE.bay; store();
  G.bayCount++; G.over = false;
  tone(520, 0.2, { to: 780 }); hud(); paintGround(); wake();
  return true;
}
function buyUndo() {
  if (!G.history.length || save.coins < PRICE.undo) return;
  save.coins -= PRICE.undo; store(); undo();
}
$('undo').onclick = () => { if (!G.over) buyUndo(); };
$('bay').onclick = () => { if (!G.over) buyBay(); };
$('lift').onclick = () => {
  if (G.over) return;
  lifting = !lifting;
  say(lifting ? 'Pick any bus to airlift, even a blocked one' : '');
  hud();
};
$('restart').onclick = () => start(G.level.n);
$('menu').onclick = showMenu;
$('routes').onclick = () => { if (!G.over) showLevels(); };

// ---------- tickets ----------
const card = $('card'), ticket = $('ticket');
let locked = false; // win and stuck tickets need a choice
function open(html, actions, lock = false) {
  locked = lock;
  ticket.innerHTML = html + (lock ? '' : '<button class="shut" data-do="back" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>');
  ticket.querySelectorAll('[data-do]').forEach(b => { b.onclick = () => actions[b.dataset.do](b); });
  if (!card.open) card.showModal();
  ticket.scrollTop = 0;
}
const close = () => { if (card.open) card.close(); };
card.addEventListener('close', () => { if (G.over) result(); else if (window.applyUpdate) applyUpdate(); });
card.addEventListener('cancel', e => { if (locked) e.preventDefault(); });
card.addEventListener('click', e => { if (e.target === card && !locked) close(); });

function won() {
  if (G.paid || !G.over) return;
  G.paid = true;
  const n = G.level.n, first = n >= save.best, pay = first ? [20, 40, 70][G.level.tier] : 5;
  save.coins += pay; save.best = Math.max(save.best, n + 1); save.level = n + 1; store();
  keepGame(); sfx.win(); hud(); say('');
  if (!calm) {
    for (let i = 0; i < 90; i++) G.bits.push({ x: Math.random() * W, y: -Math.random() * 160 - 10, vx: Math.random() * 60 - 30, vy: Math.random() * 120, r: Math.random() * 6, vr: Math.random() * 10 - 5, f: COLOURS[i % 9] });
    wake();
  }
  result = () => open(`<h2>Everyone’s aboard!</h2><p>Route ${n}, ${NAMES[(n - 1) % NAMES.length]}, is clear.</p><p class="fare"><i></i>+${pay} coins</p>
    <button class="go main" data-do="next">Next route</button><div class="pair"><button class="go" data-do="again">Play again</button><button class="go" data-do="levels">All routes</button></div>`,
    { next: () => { close(); start(n + 1); }, again: () => { close(); start(n); }, levels: () => showLevels() }, true);
  result();
}

function showLost() {
  if (!G.over) return;
  result = showLost;
  const can = p => save.coins >= p ? '' : 'disabled';
  open(`<h2>Bays are jammed</h2><p>Nobody at the front of the queue can board. You have ${save.coins} coins.</p>
    <button class="go main" data-do="retry">Try again, free</button>
    <button class="go" data-do="undo" ${can(PRICE.undo)}>Undo last bus <i></i>${PRICE.undo}</button>
    ${G.bayCount < E.MAX_BAYS ? `<button class="go" data-do="bay" ${can(PRICE.bay)}>Open another bay <i></i>${PRICE.bay}</button>` : ''}
    <button class="go" data-do="levels">All routes</button>`,
    { retry: () => { close(); start(G.level.n); }, undo: () => { close(); buyUndo(); }, bay: () => { close(); buyBay(); }, levels: () => showLevels() }, true);
}

function showMenu() {
  if (G.over) return;
  const n = G.level.n;
  const row = (key, name) => `<button class="row" data-do="${key}" aria-pressed="${save[key]}">${name}<em>${save[key] ? 'On' : 'Off'}</em></button>`;
  const flip = key => () => { save[key] = !save[key]; store(); draw(); showMenu(); };
  open(`<h2>Bus Bay Fever</h2><p>Send buses to the bays so the queue can board matching colours. If the bays fill up and nobody can board, you’re stuck.</p>
    ${row('sound', 'Sound')}${row('symbols', 'Letters on colours')}
    <button class="go main" data-do="back">Keep playing</button>
    <div class="pair"><button class="go" data-do="prev" ${n > 1 ? '' : 'disabled'}>‹ Route ${Math.max(1, n - 1)}</button><button class="go" data-do="next" ${n < save.best ? '' : 'disabled'}>Route ${n + 1} ›</button>
    <button class="go" data-do="levels">All routes</button><button class="go" data-do="again">Restart</button></div>`,
    { sound: flip('sound'), symbols: flip('symbols'), levels: () => showLevels(), back: close,
      prev: () => { close(); start(n - 1); }, next: () => { close(); start(n + 1); }, again: () => { close(); start(n); } });
}

function showLevels(page = Math.floor((G.level.n - 1) / 25)) {
  const back = () => G.over ? result() : close(), here = save.best === G.level.n;
  const cells = Array.from({ length: 25 }, (_, i) => page * 25 + i + 1).map(n =>
    `<button data-do="go" data-n="${n}" class="${n === G.level.n ? 'now' : ['', 'hard', 'super'][E.tier(n)]}" ${n > save.best ? 'disabled' : ''}>${n}</button>`).join('');
  open(`<h2>All routes</h2><p>Orange is hard, pink is very hard. There’s no last one.</p>
    <div class="levels">${cells}</div>
    <div class="pager"><button data-do="prev" aria-label="Earlier routes" ${page ? '' : 'disabled'}>‹</button>${page * 25 + 1} to ${page * 25 + 25}<button data-do="next" aria-label="Later routes" ${(page + 1) * 25 < save.best ? '' : 'disabled'}>›</button></div>
    <button class="go main" data-do="newest">${here ? 'Back to the game' : 'Go to route ' + save.best}</button>`,
    { go: b => { const n = +b.dataset.n; if (n === G.level.n && !G.over) return close(); close(); start(n); }, prev: () => showLevels(page - 1), next: () => showLevels(page + 1), newest: () => here ? back() : (close(), start(save.best)), back });
}

// ---------- go ----------
start(save.level, savedGame());
resize();
try {
  if (sessionStorage.getItem('updated')) { sessionStorage.removeItem('updated'); say('Updated to the newest version', 2500); }
} catch { /* no storage */ }
new ResizeObserver(resize).observe($('stage'));
if (document.fonts) document.fonts.ready.then(() => { paintGround(); draw(); });
if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
