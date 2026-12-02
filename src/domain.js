export const LIMITS = Object.freeze({products: 100, movements: 5000, stock: 1_000_000, money: 100_000_000});
export class LedgerError extends Error {}
const fail = message => { throw new LedgerError(message); };
const integer = (value, max, label, min = 0) => {
  if (!Number.isSafeInteger(value) || value < min || value > max) fail(`${label} is out of range.`);
  return value;
};
const text = (value, max, label, allowEmpty = false) => {
  if (typeof value !== 'string') fail(`${label} must be text.`);
  const clean = value.trim();
  if ((!allowEmpty && !clean) || clean.length > max || /[\x00-\x1f\x7f]/.test(clean)) fail(`${label} is invalid.`);
  return clean;
};
const id = value => text(value, 80, 'Record ID');
const stamp = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) || !Number.isFinite(Date.parse(value))) fail('Record date is invalid.');
  return value;
};
export function parseMoney(input) {
  if (typeof input !== 'string' || !/^\d{1,7}(\.\d{1,2})?$/.test(input.trim())) fail('Use a positive amount with at most two decimals.');
  const [whole, fraction = ''] = input.trim().split('.');
  return integer(Number(whole) * 100 + Number(fraction.padEnd(2, '0')), LIMITS.money, 'Amount');
}
export function parseUnits(input) {
  if (typeof input !== 'string' || !/^\d{1,7}$/.test(input.trim())) fail('Use a whole-unit quantity.');
  return integer(Number(input.trim()), LIMITS.stock, 'Quantity');
}
export const moneyInput = amount => `${Math.floor(amount / 100)}.${String(amount % 100).padStart(2, '0')}`;
export const emptyState = () => ({revision: 0, demo: false, products: [], movements: []});
export function totals(state) {
  const products = state.products.filter(p => !p.archived);
  const value = products.reduce((n, p) => n + p.stock * p.cost, 0);
  if (!Number.isSafeInteger(value)) fail('The total stock value exceeds the exact-money limit.');
  return {
    lines: products.length,
    units: products.reduce((n, p) => n + p.stock, 0),
    value,
    attention: products.filter(p => p.stock <= p.reorder).length,
  };
}
function productFields(input) {
  return {
    sku: text(input.sku, 24, 'SKU').toUpperCase(),
    name: text(input.name, 80, 'Product name'),
    cost: integer(input.cost, LIMITS.money, 'Unit cost'),
    price: integer(input.price, LIMITS.money, 'Selling price'),
    reorder: integer(input.reorder, LIMITS.stock, 'Reorder point'),
  };
}
export function apply(state, command, {uuid = () => crypto.randomUUID(), now = () => new Date().toISOString()} = {}) {
  if (command.expectedRevision !== state.revision) fail('The ledger changed in another tab. Review the refreshed stock and try again.');
  const next = structuredClone(state);
  const product = next.products.find(p => p.id === command.productId);
  const requireProduct = () => { if (!product || product.archived) fail('Choose an active product.'); };
  if (command.type === 'product') {
    const fields = productFields(command);
    if (next.products.some(p => p.sku === fields.sku && p.id !== command.productId)) fail('That SKU is already in the catalog.');
    if (command.productId) { requireProduct(); Object.assign(product, fields); }
    else {
      if (next.products.length >= LIMITS.products) fail('This ledger has reached its 100-product limit.');
      next.products.push({id: id(uuid()), ...fields, stock: 0, archived: false});
    }
  } else if (command.type === 'archive') {
    requireProduct();
    if (product.stock !== 0) fail('Only zero-stock products can be archived.');
    product.archived = true;
  } else if (command.type === 'movement' || command.type === 'reverse') {
    requireProduct();
    if (next.movements.length >= LIMITS.movements) fail('This ledger has reached its 5,000-movement limit.');
    let kind, delta, unitValue, snapshot, reversalOf = null;
    if (command.type === 'reverse') {
      const original = next.movements.find(m => m.id === command.movementId && m.productId === product.id);
      if (!original || original.kind === 'reverse' || next.movements.some(m => m.reversalOf === original.id)) fail('This entry cannot be reversed again.');
      kind = 'reverse'; delta = -original.delta; unitValue = original.unitValue;
      snapshot = {sku: original.sku, name: original.name}; reversalOf = original.id;
    } else {
      kind = command.kind;
      if (!['receive', 'sale', 'count'].includes(kind)) fail('Choose a valid movement type.');
      const units = integer(command.units, LIMITS.stock, 'Quantity', kind === 'count' ? 0 : 1);
      delta = kind === 'count' ? units - product.stock : kind === 'sale' ? -units : units;
      if (delta === 0) fail('That count matches the current stock. No entry is needed.');
      unitValue = kind === 'sale' ? product.price : product.cost;
      snapshot = {sku: product.sku, name: product.name};
    }
    integer(product.stock + delta, LIMITS.stock, 'Resulting stock');
    const note = text(command.note || '', 160, 'Note', true);
    if ((kind === 'count' || kind === 'reverse') && !note) fail('Add a reason for this correction.');
    product.stock += delta;
    next.movements.push({id: id(uuid()), productId: product.id, kind, delta, unitValue, ...snapshot, note, reversalOf, at: stamp(now()), balance: product.stock});
  } else fail('Unknown ledger command.');
  totals(next); // Guard the aggregate as well as each individual amount.
  next.revision += 1;
  return next;
}

export function backup(state) {
  return {format: 'tallygrove', version: 1, currency: 'ETB', exportedAt: new Date().toISOString(), demo: state.demo, products: state.products, movements: state.movements};
}

// Rebuild quantities from the append-only journal; never trust imported totals.
export function validateBackup(input) {
  if (!input || input.format !== 'tallygrove' || input.version !== 1 || input.currency !== 'ETB' || typeof input.demo !== 'boolean') fail('Choose a Tallygrove version 1 ETB backup.');
  if (!Array.isArray(input.products) || input.products.length > LIMITS.products || !Array.isArray(input.movements) || input.movements.length > LIMITS.movements) fail('Backup size is outside this ledger’s limits.');
  const products = input.products.map(p => ({id: id(p.id), ...productFields(p), stock: integer(p.stock, LIMITS.stock, 'Stock'), archived: p.archived}));
  if (products.some(p => typeof p.archived !== 'boolean')) fail('Invalid archive flag.');
  if (new Set(products.map(p => p.id)).size !== products.length || new Set(products.map(p => p.sku)).size !== products.length) fail('Backup contains duplicate products.');
  const balances = new Map(products.map(p => [p.id, 0]));
  const entries = new Map(), reversals = new Set();
  const movements = input.movements.map(m => {
    if (!m || !balances.has(m.productId) || entries.has(m.id)) fail('Backup contains an invalid movement reference.');
    if (!['receive', 'sale', 'count', 'reverse'].includes(m.kind)) fail('Backup contains an unknown movement.');
    integer(m.delta, LIMITS.stock, 'Movement quantity', -LIMITS.stock);
    if (!m.delta || (m.kind === 'receive' && m.delta < 0) || (m.kind === 'sale' && m.delta > 0)) fail('Backup contains an invalid movement direction.');
    const clean = {id: id(m.id), productId: m.productId, kind: m.kind, delta: m.delta, unitValue: integer(m.unitValue, LIMITS.money, 'Historical value'), sku: text(m.sku, 24, 'Historical SKU'), name: text(m.name, 80, 'Historical name'), note: text(m.note, 160, 'Note', true), reversalOf: m.reversalOf, at: stamp(m.at), balance: integer(m.balance, LIMITS.stock, 'Movement balance')};
    if (['count', 'reverse'].includes(clean.kind) && !clean.note) fail('A correction is missing its reason.');
    if (m.kind === 'reverse') {
      const original = entries.get(m.reversalOf);
      if (!original || original.kind === 'reverse' || original.productId !== m.productId || reversals.has(m.reversalOf) || m.delta !== -original.delta || m.unitValue !== original.unitValue || m.sku !== original.sku || m.name !== original.name) fail('Backup has an invalid reversal.');
      reversals.add(m.reversalOf);
    } else if (m.reversalOf !== null) fail('Unexpected reversal reference.');
    const balance = balances.get(m.productId) + m.delta;
    integer(balance, LIMITS.stock, 'Replayed stock');
    if (balance !== m.balance) fail('Backup movement balances do not reconcile.');
    balances.set(m.productId, balance); entries.set(m.id, clean);
    return clean;
  });
  if (products.some(p => p.stock !== balances.get(p.id) || (p.archived && p.stock !== 0))) fail('Backup stock does not reconcile with its journal.');
  const clean = {revision: 0, demo: input.demo, products, movements};
  totals(clean);
  return clean;
}

// Prefix formula-leading cells, then quote every field for spreadsheet-safe CSV.
export function journalCSV(state) {
  const cell = value => {
    let s = String(value ?? '');
    if (/^[\s]*[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replaceAll('"', '""')}"`;
  };
  const rows = [['Date UTC', 'SKU', 'Product', 'Type', 'Units change', 'Units after', 'Unit value ETB', 'Note', 'Entry ID', 'Reverses ID'], ...state.movements.map(m => [m.at, m.sku, m.name, m.kind, m.delta, m.balance, moneyInput(m.unitValue), m.note, m.id, m.reversalOf])];
  return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n');
}
