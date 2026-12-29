// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const E = require('../engine.js');
const LEVELS = 300;
const levels = Array.from({ length: LEVELS }, (_, i) => E.generate(i + 1));

test('every level can be won with the five free bays', () => {
  for (const l of levels) {
    const s = E.createSim(l);
    for (const id of l.solution) assert.ok(s.send(id), `level ${l.n}: vehicle ${id} could not leave`);
    assert.ok(s.won(), `level ${l.n} not finished`);
  }
});
test('seats match passengers, colour by colour', () => {
  for (const l of levels) {
    const t = {};
    l.vehicles.forEach(v => t[v.colour] = (t[v.colour] || 0) + v.cap);
    l.queue.forEach(c => t[c]--);
    assert.ok(Object.values(t).every(x => x === 0), `level ${l.n}`);
  }
});
test('no parked vehicles overlap', () => {
  for (const l of levels) l.vehicles.forEach((v, i) => l.vehicles.slice(i + 1).forEach(o =>
    assert.ok(!E.overlap(E.bodyOf(v), E.bodyOf(o)), `level ${l.n}`)));
});
test('a level is the same every time', () => assert.deepStrictEqual(E.generate(37), E.generate(37)));
test('filling every bay with the wrong colours loses', () => {
  const l = { queue: [9], vehicles: [0, 1, 2, 3, 4].map(i => ({ id: i, x: 60 + i * 60, y: 400, a: -Math.PI / 2, len: 36, wid: 25, cap: 4, colour: i })) };
  const s = E.createSim(l);
  for (let i = 0; i < 5; i++) assert.ok(s.send(i));
  assert.ok(s.lost());
});
test('a blocked vehicle cannot leave', () => {
  const v = (id, y) => ({ id, x: 200, y, a: -Math.PI / 2, len: 36, wid: 25, cap: 4, colour: 0 });
  const s = E.createSim({ queue: [0], vehicles: [v(0, 300), v(1, 400)] });
  assert.equal(s.send(1), false);
  assert.ok(s.send(0));
});
