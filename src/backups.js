import {$, download} from './ui.js';
import {backup, emptyState, journalCSV, validateBackup} from './domain.js';

export function bindBackups(ctx) {
  const dialog = $('#backup-dialog');
  let candidate = null, revision = null;
  const error = message => { $('#backup-error').textContent = message; };
  const resetCandidate = () => {
    candidate = null; $('#replace-label').hidden = true; $('#replace-confirm').value = '';
    $('#import-apply').disabled = true; $('#import-summary').textContent = '';
  };
  const open = () => {
    error(''); resetCandidate(); $('#clear-confirm').value = ''; $('#import-file').value = ''; dialog.showModal();
  };
  $('#backup-open').addEventListener('click', open); $('#backup-side').addEventListener('click', open);
  $('#export-json').addEventListener('click', async () => {
    try {
      const current = await ctx.store.read();
      download(`tallygrove-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(backup(current), null, 2), 'application/json');
      ctx.notify('JSON backup prepared. Keep the downloaded file in a safe place.');
    } catch { error('Could not read the ledger for export.'); }
  });
  $('#export-csv').addEventListener('click', async () => {
    try { download('tallygrove-journal.csv', journalCSV(await ctx.store.read()), 'text/csv;charset=utf-8'); }
    catch { error('Could not read the journal for export.'); }
  });
  $('#import-file').addEventListener('change', async event => {
    error(''); resetCandidate();
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) { error('Choose a JSON backup smaller than 4 MB.'); return; }
    try {
      const input = JSON.parse(await file.text());
      const clean = validateBackup(input);
      candidate = backup(clean); revision = ctx.state.revision;
      $('#import-summary').textContent = `${clean.products.length} products · ${clean.movements.length} journal entries · ${clean.demo ? 'fictional sample' : 'personal ledger'}. All stock balances reconcile.`;
      $('#replace-label').hidden = false;
    } catch { error('This file is not a valid reconciled Tallygrove backup. Your current ledger is unchanged.'); }
  });
  $('#replace-confirm').addEventListener('input', () => { $('#import-apply').disabled = !candidate || $('#replace-confirm').value !== 'REPLACE'; });
  $('#import-apply').addEventListener('click', async () => {
    if (!candidate || $('#replace-confirm').value !== 'REPLACE') return;
    if (await ctx.run(() => ctx.store.replace(candidate, revision), dialog, 'Backup restored. All imported journal balances reconcile.')) dialog.close();
    else $('#import-apply').disabled = true;
  });
  $('#clear-ledger').addEventListener('click', async () => {
    if ($('#clear-confirm').value !== 'CLEAR') { error('Type CLEAR exactly to confirm removing this device’s ledger.'); return; }
    const expectedRevision = ctx.state.revision;
    if (await ctx.run(() => ctx.store.replace(backup(emptyState()), expectedRevision), dialog, 'Local ledger cleared. Start with a product or explore the fictional sample.')) dialog.close();
  });
}
