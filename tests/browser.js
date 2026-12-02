import {openLedger} from '../src/store.js';
import {backup} from '../src/domain.js';
const list = document.querySelector('#results');
let passed = 0, failed = 0;
const assert = (value, message) => { if (!value) throw new Error(message); };
const reject = async promise => { try { await promise; } catch { return; } throw new Error('Expected rejection'); };
const tests = [];
const test = (name, run) => tests.push({name, run});
const database = `tallygrove-test-${crypto.randomUUID()}`;
const a = await openLedger(database), b = await openLedger(database);
let state, product;
test('new database starts empty', async () => {
  state = await a.read(); assert(state.revision === 0 && state.products.length === 0, 'Unexpected initial state');
});
test('product and receipt persist through a second connection', async () => {
  state = await a.command({type: 'product', expectedRevision: 0, name: 'Test coffee', sku: 'COF', cost: 1000, price: 1500, reorder: 2});
  product = state.products[0].id;
  await a.command({type: 'movement', expectedRevision: 1, productId: product, kind: 'receive', units: 5, note: 'Integration fixture'});
  state = await b.read(); assert(state.products[0].stock === 5 && state.movements.length === 1, 'Save was not visible');
});
test('simultaneous stale sales commit only one journal entry', async () => {
  const command = {type: 'movement', expectedRevision: state.revision, productId: product, kind: 'sale', units: 4, note: 'Concurrent sale'};
  const results = await Promise.allSettled([a.command(command), b.command(command)]);
  assert(results.filter(r => r.status === 'fulfilled').length === 1, 'Both writes committed');
  state = await a.read(); assert(state.products[0].stock === 1 && state.movements.length === 2, 'Stock did not reconcile');
});
test('oversale abort leaves persisted revision and journal untouched', async () => {
  const before = JSON.stringify(state);
  await reject(a.command({type: 'movement', expectedRevision: state.revision, productId: product, kind: 'sale', units: 2}));
  state = await a.read(); assert(JSON.stringify(state) === before, 'Failed write partially saved');
});
test('invalid replacement and stale replacement preserve current ledger', async () => {
  const before = JSON.stringify(state), invalid = structuredClone(backup(state)); invalid.products[0].stock = 999;
  await reject(Promise.resolve().then(() => a.replace(invalid, state.revision)));
  await reject(a.replace(backup(state), state.revision - 1));
  state = await a.read(); assert(JSON.stringify(state) === before, 'Rejected replacement changed state');
});
test('validated backup replacement commits atomically and survives reopen', async () => {
  const saved = backup(state); await a.replace(saved, state.revision);
  const c = await openLedger(database), read = await c.read(); c.close();
  assert(read.revision === state.revision + 1 && read.products[0].stock === 1, 'Reopen lost data');
});
for (const {name, run} of tests) {
  const item = document.createElement('li');
  try { await run(); passed++; item.textContent = `PASS — ${name}`; }
  catch (error) { failed++; item.textContent = `FAIL — ${name}: ${error.message}`; }
  list.append(item);
}
a.close(); b.close(); indexedDB.deleteDatabase(database);
document.querySelector('#status').textContent = `${passed} passed; ${failed} failed`;
