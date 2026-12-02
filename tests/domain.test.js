import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apply, backup, emptyState, journalCSV, parseMoney, parseUnits, totals, validateBackup} from '../src/domain.js';
let seq = 0;
const env = {uuid: () => `record-${++seq}`, now: () => '2026-12-02T06:00:00.000Z'};
const step = (s, c) => apply(s, {...c, expectedRevision: s.revision}, env);
const initial = () => step(emptyState(), {type: 'product', sku: 'tea', name: 'Tea', cost: 10_25, price: 15_75, reorder: 3});
const move = (s, kind, units, note = '') => step(s, {type: 'movement', productId: s.products[0].id, kind, units, note});

test('money parses decimal strings exactly without floating-point rounding', () => {
  assert.equal(parseMoney('0.29'), 29); assert.equal(parseMoney('123.4'), 12340);
  for (const x of ['1.001', '-1', '1e4', '', 'Infinity', '1000001']) assert.throws(() => parseMoney(x));
  assert.equal(parseUnits('0003'), 3); assert.throws(() => parseUnits('2.5'));
});
test('an oversale rejects the whole command without changing the original state', () => {
  const s = move(initial(), 'receive', 3);
  assert.throws(() => move(s, 'sale', 4));
  assert.equal(s.products[0].stock, 3); assert.equal(s.movements.length, 1);
});
test('stock count is an absolute count and records its signed correction and reason', () => {
  let s = move(initial(), 'receive', 12);
  assert.throws(() => move(s, 'count', 8));
  s = move(s, 'count', 8, 'Four damaged packets');
  assert.equal(s.movements[1].delta, -4); assert.equal(s.movements[1].balance, 8);
  assert.throws(() => move(s, 'count', 8, 'Same count'));
});
test('historical prices survive catalog edits; current-cost value is explicit', () => {
  let s = move(move(initial(), 'receive', 10), 'sale', 2);
  s = step(s, {type: 'product', productId: s.products[0].id, sku: 'tea', name: 'Tea new', cost: 1200, price: 2000, reorder: 3});
  assert.equal(s.movements[1].unitValue, 1575); assert.equal(s.movements[1].name, 'Tea');
  assert.deepEqual(totals(s), {lines: 1, units: 8, value: 9600, attention: 0});
});
test('a reversal appends the exact opposite once and preserves historical snapshots', () => {
  let s = move(move(initial(), 'receive', 10), 'sale', 4);
  const original = s.movements[1];
  s = step(s, {type: 'reverse', productId: original.productId, movementId: original.id, note: 'Entry was duplicated'});
  assert.equal(s.products[0].stock, 10); assert.equal(s.movements[2].delta, 4);
  assert.equal(s.movements[2].reversalOf, original.id);
  assert.throws(() => step(s, {type: 'reverse', productId: original.productId, movementId: original.id, note: 'Again'}));
});
test('reversing old receipts cannot take current stock negative', () => {
  const s = move(move(initial(), 'receive', 10), 'sale', 8);
  assert.throws(() => step(s, {type: 'reverse', productId: s.products[0].id, movementId: s.movements[0].id, note: 'Wrong receipt'}));
});
test('SKU uniqueness includes archived entries and only empty lines archive', () => {
  let s = initial();
  const fields = {type: 'product', sku: 'Tea', name: 'Other', cost: 1, price: 1, reorder: 0};
  assert.throws(() => step(s, fields));
  assert.throws(() => step(move(s, 'receive', 1), {type: 'archive', productId: s.products[0].id}));
  s = step(s, {type: 'archive', productId: s.products[0].id});
  assert.throws(() => step(s, fields));
  assert.throws(() => move(s, 'receive', 1));
});
test('stale revision is rejected before touching the ledger', () => {
  assert.throws(() => apply(initial(), {type: 'archive', expectedRevision: 0}), /another tab/);
});
test('round trip replays and reconciles every journal entry', () => {
  let s = move(move(initial(), 'receive', 10), 'sale', 3);
  s = move(s, 'count', 5, 'Counted shelf');
  const imported = validateBackup(backup(s));
  assert.deepEqual(imported.products, s.products); assert.deepEqual(imported.movements, s.movements);
});
test('tampered backups cannot smuggle inconsistent totals, duplicate IDs or reversals', () => {
  const s = move(move(initial(), 'receive', 10), 'sale', 3);
  for (const tamper of [
    b => b.products[0].stock++, b => b.movements[0].balance++,
    b => b.movements[1].id = b.movements[0].id,
    b => b.movements[1].productId = 'missing',
    b => b.movements[1].kind = 'reverse',
    b => b.products[0].archived = true,
    b => b.movements[1].unitValue = NaN,
    b => b.version = 2,
  ]) { const b = structuredClone(backup(s)); tamper(b); assert.throws(() => validateBackup(b)); }
});
test('limits and noninteger inputs are rejected', () => {
  for (const n of [-1, 1.5, Infinity, 1000001]) assert.throws(() => move(initial(), 'receive', n));
  assert.throws(() => step(initial(), {type: 'product', sku: 'X', name: 'Bad\nname', cost: 1, price: 1, reorder: 0}));
});
test('CSV neutralizes formula cells, preserves commas and escapes quotes', () => {
  let s = step(emptyState(), {type: 'product', sku: '=SUM(A1)', name: 'Tea, "green"', cost: 1, price: 1, reorder: 0});
  s = move(s, 'receive', 2, '@SUM(1)');
  const csv = journalCSV(s);
  assert.ok(csv.includes('"\'=SUM(A1)"'));
  assert.ok(csv.includes('"Tea, ""green"""')); assert.ok(csv.includes('"\'@SUM(1)"'));
});
test('aggregate stock valuation rejects unsafe integer sums before saving', () => {
  let s = emptyState();
  for (let i = 0; i < 90; i++) {
    s = step(s, {type: 'product', sku: `MAX-${i}`, name: 'Bounded value fixture', cost: 100000000, price: 100000000, reorder: 0});
    s = step(s, {type: 'movement', productId: s.products.at(-1).id, kind: 'receive', units: 1000000});
  }
  assert.equal(totals(s).value, 9000000000000000);
  s = step(s, {type: 'product', sku: 'OVER', name: 'One too many', cost: 100000000, price: 100000000, reorder: 0});
  assert.throws(() => step(s, {type: 'movement', productId: s.products.at(-1).id, kind: 'receive', units: 1000000}), /exact-money/);
  assert.equal(s.products.at(-1).stock, 0);
});
