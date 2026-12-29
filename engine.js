// Bus Bay Fever: rules and level generator. No drawing, no browser APIs, so Node can test it.
(function (root) {
  'use strict';

  const LOT = { x: 34, y: 234, w: 332, h: 366 }; // where parked vehicles may sit, in world units
  const KINDS = [
    { cap: 4, len: 36, wid: 25 },
    { cap: 6, len: 49, wid: 25 },
    { cap: 10, len: 66, wid: 25 },
  ];
  const BAYS = 5, MAX_BAYS = 7;

  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---- geometry: oriented rectangles ----
  const box = (x, y, a, len, wid) => ({ x, y, c: Math.cos(a), s: Math.sin(a), l: len / 2, w: wid / 2 });
  function overlap(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const reach = a.l + a.w + b.l + b.w;
    if (dx * dx + dy * dy > reach * reach) return false;
    const cc = Math.abs(a.c * b.c + a.s * b.s), sc = Math.abs(a.c * b.s - a.s * b.c);
    const e = 1e-6; // exact touching is not overlapping, whatever the rounding
    return Math.abs(dx * a.c + dy * a.s) < a.l + b.l * cc + b.w * sc - e &&
      Math.abs(dy * a.c - dx * a.s) < a.w + b.l * sc + b.w * cc - e &&
      Math.abs(dx * b.c + dy * b.s) < b.l + a.l * cc + a.w * sc - e &&
      Math.abs(dy * b.c - dx * b.s) < b.w + a.l * sc + a.w * cc - e;
  }
  const bodyOf = v => box(v.x, v.y, v.a, v.len, v.wid);
  // The strip of road a vehicle needs in order to leave the lot.
  function corridor(v, a = v.a) {
    const L = 620, d = v.len / 2 + L / 2;
    return box(v.x + Math.cos(a) * d, v.y + Math.sin(a) * d, a, L, v.wid - 1);
  }
  function isClear(v, others, a = v.a) {
    const lane = corridor(v, a);
    return !others.some(o => o !== v && overlap(lane, bodyOf(o)));
  }
  // How far v can drive before touching something, and what it touches.
  function firstHit(v, others) {
    for (let d = 0; d < 620; d += 2) {
      const b = box(v.x + Math.cos(v.a) * d, v.y + Math.sin(v.a) * d, v.a, v.len, v.wid - 1);
      const hit = others.find(o => o !== v && overlap(b, bodyOf(o)));
      if (hit) return { dist: Math.max(0, d - 2), hit };
    }
    return null;
  }

  // ---- levels ----
  function tier(n) { return n % 10 === 0 ? 2 : n % 5 === 0 ? 1 : 0; }

  function settings(n) {
    const t = tier(n), r = rng(n * 7919 + 13);
    const count = n < 4 ? [6, 9, 13][n - 1]
      : Math.min(46, Math.round(14 + Math.min(n, 60) * 0.42 + r() * 5 + t * 4));
    return {
      tier: t, count,
      colours: n < 4 ? [2, 3, 4][n - 1] : Math.min(9, 4 + Math.floor(n / 14) + t),
      // Bays the built-in solution uses. Fewer than 5 leaves room for mistakes.
      slots: n < 4 ? 2 : Math.min(4, 2 + (n > 40 ? 1 : 0) + t),
      chop: n < 4 ? 0.1 : Math.min(0.6, 0.12 + n * 0.004 + t * 0.1),
      mystery: n >= 12 && (n % 3 === 0 || t) ? 0.22 : 0,
      scale: count <= 9 ? 1.7 : count <= 14 ? 1.5 : count <= 24 ? 1.3 : count <= 34 ? 1.17 : 1.06,
      layout: n < 3 ? 'grid' : ['grid', 'diagonal', 'pinwheel', 'chevron', 'ring'][Math.floor(r() * 5)],
    };
  }

  const Q = Math.PI / 4;
  function axis(layout, dx, dy, r) {
    if (layout === 'diagonal') return r() < 0.5 ? Q : -Q;
    if (layout === 'chevron') return (dx < 0 ? 1 : -1) * (r() < 0.75 ? Q : -Q);
    if (layout === 'pinwheel') return (dx < 0) === (dy < 0) ? 0 : 2 * Q;
    if (layout === 'ring') return Math.round((Math.atan2(dy, dx) + Math.PI / 2) / Q) * Q;
    return r() < 0.5 ? 0 : 2 * Q;
  }

  function insideLot(v) {
    const c = Math.abs(Math.cos(v.a)), s = Math.abs(Math.sin(v.a));
    const hx = (v.len * c + v.wid * s) / 2, hy = (v.len * s + v.wid * c) / 2;
    return v.x - hx >= LOT.x && v.x + hx <= LOT.x + LOT.w && v.y - hy >= LOT.y && v.y + hy <= LOT.y + LOT.h;
  }

  // Grow a tight cluster outwards from the middle of the lot.
  function pack(cfg, r) {
    const cx = LOT.x + LOT.w / 2, cy = LOT.y + LOT.h / 2, spots = [];
    for (let x = LOT.x; x <= LOT.x + LOT.w; x += 7)
      for (let y = LOT.y; y <= LOT.y + LOT.h; y += 7)
        spots.push({ x, y, d: Math.hypot(x - cx, (y - cy) * 0.88) + r() * 16 });
    spots.sort((a, b) => a.d - b.d);
    const out = [];
    const target = cfg.count + 2;
    for (let fails = 0; out.length < target && fails < 30;) {
      const k = r(), kind = KINDS[fails > 12 ? 0 : k < 0.42 ? 0 : k < 0.78 ? 1 : 2];
      const len = kind.len * cfg.scale, wid = kind.wid * cfg.scale;
      let placed = null;
      const flip = r();
      for (const p of spots) {
        const v = { x: p.x, y: p.y, a: axis(cfg.layout, p.x - cx, p.y - cy, () => flip), len, wid, cap: kind.cap };
        if (!insideLot(v)) continue;
        const grown = box(v.x, v.y, v.a, len + 5, wid + 5);
        if (!out.some(o => overlap(grown, bodyOf(o)))) { placed = v; break; }
      }
      if (placed) out.push(placed); else fails++;
    }
    return out;
  }

  // Choose which way each vehicle faces by emptying the lot. The order they leave in is a
  // valid order for the player too. Blocked-looking directions are preferred: more puzzle.
  function peel(all, r) {
    let left = all.slice();
    const order = [];
    while (left.length) {
      const opts = [];
      for (const v of left) for (const a of [v.a, v.a + Math.PI])
        if (isClear(v, left, a)) opts.push({ v, a, w: isClear(v, all, a) ? 1 : 6 });
      if (!opts.length) break;
      let pick = r() * opts.reduce((s, o) => s + o.w, 0), o = opts[0];
      for (o of opts) if ((pick -= o.w) <= 0) break;
      o.v.a = o.a;
      order.push(o.v);
      left = left.filter(v => v !== o.v);
    }
    return order;
  }

  // Write the passenger queue by playing the solution: bring vehicles in, seat people, repeat.
  function makeQueue(order, cfg, r) {
    const queue = [], bays = [];
    let next = 0;
    while (next < order.length || bays.length) {
      if (next < order.length && bays.length < cfg.slots && (!bays.length || r() < 0.35 + cfg.chop * 0.55)) {
        bays.push({ c: order[next].colour, room: order[next].cap }); next++;
        continue;
      }
      const c = bays[Math.floor(r() * bays.length)].c;
      const bus = bays.find(b => b.c === c); // first in, first served
      const run = r() < cfg.chop ? 1 + Math.floor(r() * 3) : bus.room;
      for (let i = Math.min(run, bus.room); i > 0; i--) { queue.push(c); bus.room--; }
      if (!bus.room) bays.splice(bays.indexOf(bus), 1);
    }
    return queue;
  }

  // How often does a sensible but not brilliant player win? They always send a vehicle of the
  // next colour the queue needs if one can move, and otherwise guess.
  function winRate(order, queue, r, games = 16) {
    const blockers = order.map(v => order.map((o, i) => i).filter(i => order[i] !== v && !isClear(v, [order[i]])));
    let wins = 0;
    for (let g = 0; g < games; g++) {
      const gone = order.map(() => false), bays = [];
      let qi = 0;
      while (qi < queue.length && bays.length < BAYS) {
        const can = order.map((v, i) => i).filter(i => !gone[i] && blockers[i].every(j => gone[j]));
        const room = {};
        bays.forEach(b => { room[b.c] = (room[b.c] || 0) + b.room; });
        let picks = can;
        for (let i = qi; i < queue.length; i++) {
          const c = queue[i];
          if (room[c] > 0) { room[c]--; continue; }
          const match = can.filter(j => order[j].colour === c);
          if (match.length) { picks = match; break; }
        }
        const id = picks[Math.floor(r() * picks.length)];
        gone[id] = true;
        bays.push({ c: order[id].colour, room: order[id].cap });
        for (let b; qi < queue.length && (b = bays.find(x => x.c === queue[qi])); qi++)
          if (!--b.room) bays.splice(bays.indexOf(b), 1);
      }
      if (qi === queue.length) wins++;
    }
    return wins / games;
  }

  function candidate(n, cfg, attempt) {
    const r = rng(n * 104729 + attempt * 31 + 7);
    const order = peel(pack(cfg, r), r).slice(-cfg.count);
    const palette = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    if (n > 3) for (let i = 8; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [palette[i], palette[j]] = [palette[j], palette[i]]; }
    order.forEach((v, i) => {
      v.colour = palette[i < cfg.colours ? i : Math.floor(r() * cfg.colours)];
      v.id = i;
      v.mystery = r() < cfg.mystery && !isClear(v, order);
    });
    const queue = makeQueue(order, cfg, r);
    return { order, queue, ease: winRate(order, queue, r) };
  }

  // Try a few versions of the level and keep the one closest to the difficulty we want.
  function generate(n) {
    const cfg = settings(n);
    const want = cfg.tier === 2 ? 0.2 : cfg.tier === 1 ? 0.4 : Math.max(0.6, 0.95 - n * 0.006);
    let best = null, bestGap = Infinity;
    for (let attempt = 0; attempt < 10 && bestGap > 0.08; attempt++) {
      const c = candidate(n, cfg, attempt);
      const gap = Math.abs(c.ease - want) + (cfg.count - c.order.length);
      if (gap < bestGap) { best = c; bestGap = gap; }
    }
    return { n, tier: cfg.tier, layout: cfg.layout, ease: best.ease, vehicles: best.order, queue: best.queue, solution: best.order.map(v => v.id) };
  }

  // ---- shared rule: who does the front passenger board? ----
  // The vehicle of their colour that was sent first and still has a seat.
  const busFor = (bays, colour) => {
    let best = null;
    for (const b of bays) if (b && b.colour === colour && b.filled < b.cap && (!best || b.seq < best.seq)) best = b;
    return best;
  };

  // Instant version of the game, used by the tests.
  function createSim(level, bayCount = BAYS) {
    const s = { lot: level.vehicles.slice(), bays: [], qi: 0, seq: 0 };
    s.settle = () => {
      let b;
      while (s.qi < level.queue.length && (b = busFor(s.bays, level.queue[s.qi]))) {
        b.filled++; s.qi++;
        if (b.filled === b.cap) s.bays.splice(s.bays.indexOf(b), 1);
      }
    };
    s.movable = () => s.lot.filter(v => isClear(v, s.lot));
    s.send = id => {
      const v = s.lot.find(o => o.id === id);
      if (!v || s.bays.length >= bayCount || !isClear(v, s.lot)) return false;
      s.lot = s.lot.filter(o => o !== v);
      s.bays.push({ colour: v.colour, cap: v.cap, filled: 0, seq: s.seq++ });
      s.settle();
      return true;
    };
    s.won = () => s.qi === level.queue.length;
    s.lost = () => !s.won() && s.bays.length >= bayCount;
    return s;
  }

  const api = { LOT, KINDS, BAYS, MAX_BAYS, rng, overlap, bodyOf, isClear, firstHit, tier, settings, generate, busFor, createSim };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(typeof self !== 'undefined' ? self : this);
