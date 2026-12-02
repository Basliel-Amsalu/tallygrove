import {apply, backup, emptyState} from './domain.js';

export function sampleBackup() {
  let state = emptyState(), serial = 0;
  const env = {uuid: () => `sample-${++serial}`, now: () => '2026-12-01T08:30:00.000Z'};
  const command = value => { state = apply(state, {...value, expectedRevision: state.revision}, env); };
  for (const [sku, name, cost, price, reorder, received, sold] of [
    ['COF-01', 'Highland coffee · 250 g', 24000, 32000, 8, 40, 12],
    ['TEA-02', 'Black tea · 100 g', 6500, 9500, 6, 24, 20],
    ['HNY-03', 'Wildflower honey · 500 g', 31000, 45000, 5, 18, 6],
    ['SPC-04', 'Berbere blend · 200 g', 12000, 18000, 5, 20, 20],
    ['CUP-05', 'Enamel cup · green', 18000, 26000, 4, 16, 7],
    ['BAG-06', 'Cotton carry bag', 9000, 15000, 5, 30, 9],
  ]) {
    command({type: 'product', sku, name, cost, price, reorder});
    const productId = state.products.at(-1).id;
    command({type: 'movement', productId, kind: 'receive', units: received, note: 'Fictional opening delivery'});
    command({type: 'movement', productId, kind: 'sale', units: sold, note: 'Fictional counter sales'});
  }
  state.demo = true;
  return backup(state);
}
