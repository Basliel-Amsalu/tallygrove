import {openLedger} from './store.js';
import {totals} from './domain.js';
import {$, button, formatMoney, initializeDialogs, node} from './ui.js';
import {bindProducts} from './products.js';
import {bindMovements} from './movements.js';
import {bindJournal} from './journal.js';
import {bindBackups} from './backups.js';
import {sampleBackup} from './sample.js';

initializeDialogs();
const ctx = {state: null, store: null};
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('tallygrove-changes-v1') : null;
let lowOnly = false, openProduct, openMovement, journal;
ctx.notify = (message, error = false) => {
  $('#notice').textContent = message; $('#notice').classList.toggle('error', error);
};
ctx.refresh = async () => { ctx.state = await ctx.store.read(); render(); };
ctx.run = async (operation, dialog, message) => {
  const errorRegion = dialog?.querySelector('.form-error');
  if (errorRegion) errorRegion.textContent = '';
  const controls = [...(dialog || document).querySelectorAll('button[type=submit], #product-archive, #import-apply, #clear-ledger')];
  controls.forEach(control => { control.disabled = true; });
  try {
    await operation(); await ctx.refresh(); channel?.postMessage('changed'); ctx.notify(message); return true;
  } catch (error) {
    const message = (error.message || 'The operation failed.') + (error.message?.includes('another tab') ? ' Close and reopen this form before retrying.' : '');
    if (errorRegion) errorRegion.textContent = message;
    else ctx.notify(message, true);
    try { await ctx.refresh(); } catch { ctx.notify('Storage is unavailable. Reload before making more changes.', true); }
    return false;
  } finally { controls.forEach(control => { control.disabled = false; }); }
};

function render() {
  const state = ctx.state, summary = totals(state);
  for (const [key, value] of Object.entries(summary)) $(`#metric-${key === 'value' ? 'value' : key}`).textContent = key === 'value' ? `${formatMoney(value)} ETB` : value.toLocaleString();
  $('#inventory-count').textContent = summary.lines;
  $('#journal-count').textContent = state.movements.length;
  $('#ledger-kind').textContent = state.demo ? 'Fictional sample · ETB' : 'Your device · ETB';
  $('#product-add').disabled = false;
  $('#empty').hidden = state.products.length !== 0;
  $('#stock-table').hidden = state.products.length === 0;
  const query = $('#search').value.toLocaleLowerCase().trim();
  const products = state.products.filter(p => ($('#show-archived').checked || !p.archived) && (!lowOnly || (!p.archived && p.stock <= p.reorder)) && `${p.name} ${p.sku}`.toLocaleLowerCase().includes(query));
  const body = $('#products'); body.replaceChildren();
  for (const p of products) {
    const row = node('tr');
    const name = node('td'); name.append(node('strong', 'product-name', p.name), node('span', 'product-sku', p.sku + (p.archived ? ' · ARCHIVED' : '')));
    const stock = node('td', p.stock === 0 ? 'stock-out' : p.stock <= p.reorder ? 'stock-low' : '');
    stock.append(node('span', 'stock-quantity', p.stock.toLocaleString()), node('span', 'stock-status', p.archived ? 'Archived' : p.stock === 0 ? 'Out of stock' : p.stock <= p.reorder ? `Low · reorder at ${p.reorder}` : `Reorder at ${p.reorder}`));
    const actions = node('td'), group = node('div', 'row-actions');
    if (!p.archived) {
      const record = button('Record stock', 'record-button', () => openMovement(p)); record.setAttribute('aria-label', `Record stock for ${p.name}`);
      const edit = button('Edit', 'edit-button', () => openProduct(p)); edit.setAttribute('aria-label', `Edit ${p.name}`);
      group.append(record, edit);
    } else group.append(node('span', 'fine', 'Journal retained'));
    actions.append(group); row.append(name, stock, node('td', 'price', formatMoney(p.cost)), node('td', 'price', formatMoney(p.price)), actions); body.append(row);
  }
  $('#no-results').hidden = products.length !== 0 || state.products.length === 0;
  $('#shown-count').textContent = `${products.length} shown / ${state.products.length} catalog products`;
  const restock = state.products.filter(p => !p.archived && p.stock <= p.reorder).sort((a, b) => a.stock - b.stock);
  $('#attention-intro').textContent = restock.length ? `${restock.length} ${restock.length === 1 ? 'product is' : 'products are'} at or below the reorder point.` : 'Your active stock is above its reorder points.';
  $('#restock-list').replaceChildren();
  restock.slice(0, 5).forEach(p => {
    const li = node('li'); li.append(button(p.name, '', () => openMovement(p)), node('span', '', `${p.stock} / ${p.reorder}`)); $('#restock-list').append(li);
  });
  if (restock.length > 5) $('#restock-list').append(node('li', 'fine', `${restock.length - 5} more · use the attention filter`));
  journal?.render();
}
function view(which) {
  for (const name of ['inventory', 'journal']) {
    $(`#${name}-view`).hidden = name !== which; $(`#${name}-tab`).setAttribute('aria-pressed', String(name === which));
  }
}
$('#inventory-tab').addEventListener('click', () => view('inventory'));
$('#journal-tab').addEventListener('click', () => view('journal'));
$('#search').addEventListener('input', () => ctx.state && render());
$('#show-archived').addEventListener('change', () => ctx.state && render());
$('#attention-filter').addEventListener('click', () => { lowOnly = !lowOnly; $('#attention-filter').setAttribute('aria-pressed', String(lowOnly)); if (ctx.state) render(); });
$('#sample-load').addEventListener('click', async () => {
  if (!ctx.state || ctx.state.products.length) return;
  await ctx.run(() => ctx.store.replace(sampleBackup(), ctx.state.revision), null, 'Fictional sample loaded. Clear it from Backups before starting your own ledger.');
});

async function start() {
  try {
    ctx.store = await openLedger();
    openProduct = bindProducts(ctx); openMovement = bindMovements(ctx); journal = bindJournal(ctx); bindBackups(ctx);
    await ctx.refresh();
    ctx.notify(ctx.state.demo ? 'Fictional sample ledger. Clear it from Backups before recording real stock.' : 'Saved on this device. Download a JSON backup to keep another copy.');
    const refreshExternal = async () => {
      if (!ctx.store) return;
      const previous = ctx.state.revision;
      await ctx.refresh();
      if (ctx.state.revision !== previous) ctx.notify('Ledger refreshed from another tab. Reopen any active form to use the latest stock.');
    };
    channel?.addEventListener('message', () => refreshExternal().catch(() => ctx.notify('Could not refresh local storage.', true)));
    window.addEventListener('focus', () => refreshExternal().catch(() => {}));
  } catch (error) { ctx.notify(error.message, true); $('#sample-load').disabled = true; $('#backup-open').disabled = true; $('#backup-side').disabled = true; }
}
start();

function connection() { $('#connection').textContent = navigator.onLine ? 'On this device' : 'Offline · local mode'; }
window.addEventListener('online', connection); window.addEventListener('offline', connection); connection();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(async registration => {
    await navigator.serviceWorker.ready;
    $('#offline-status').textContent = 'Offline access ready after this visit.';
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) $('#offline-status').textContent = 'An update is ready. Close all Tallygrove tabs and reopen to apply it.';
      });
    });
  }).catch(() => { $('#offline-status').textContent = 'Offline shell unavailable. Your ledger still saves locally while this page is open.'; });
} else $('#offline-status').textContent = 'This browser cannot cache the app for offline access.';
