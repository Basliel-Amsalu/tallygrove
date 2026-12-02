import {$, button, formData, formatMoney, node} from './ui.js';

export function bindJournal(ctx) {
  let shown = 50, selected, revision;
  const dialog = $('#reverse-dialog'), form = $('#reverse-form');
  const labels = {receive: 'Stock received', sale: 'Sale recorded', count: 'Count correction', reverse: 'Entry reversed'};
  const open = entry => {
    selected = entry; revision = ctx.state.revision; form.reset(); form.querySelector('.form-error').textContent = '';
    $('#reverse-summary').textContent = `${entry.name} (${entry.sku}): reverse ${entry.delta > 0 ? '+' : ''}${entry.delta} units at ${formatMoney(entry.unitValue)} ETB each. The new change will be ${-entry.delta > 0 ? '+' : ''}${-entry.delta} units.`;
    dialog.showModal();
  };
  const render = () => {
    const state = ctx.state, filter = $('#journal-filter').value;
    const entries = [...state.movements].reverse().filter(m => filter === 'all' || m.kind === filter);
    const reversed = new Set(state.movements.map(m => m.reversalOf).filter(Boolean));
    const list = $('#journal-list'); list.replaceChildren();
    for (const entry of entries.slice(0, shown)) {
      const li = node('li', 'journal-entry');
      const date = new Date(entry.at), when = node('div', 'journal-date', date.toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'}));
      when.append(node('small', '', date.toLocaleTimeString(undefined, {hour: '2-digit', minute: '2-digit'})));
      const description = node('div'); description.append(node('span', 'journal-kind', labels[entry.kind]), node('strong', '', entry.name));
      description.append(node('p', '', `${entry.sku} · ${formatMoney(entry.unitValue)} ETB / unit${entry.note ? ' · ' + entry.note : ''}`));
      const amount = node('div', 'journal-change', `${entry.delta > 0 ? '+' : ''}${entry.delta}`); amount.append(node('small', '', `${entry.balance} units after entry`));
      li.append(when, description, amount);
      const product = state.products.find(p => p.id === entry.productId);
      if (entry.kind === 'reverse' || reversed.has(entry.id) || product?.archived) li.append(node('span', 'reversed-label', entry.kind === 'reverse' ? 'Correction' : reversed.has(entry.id) ? 'Reversed' : 'Archived product'));
      else {
        const reverse = button('Reverse', '', () => open(entry)); reverse.setAttribute('aria-label', `Reverse ${labels[entry.kind].toLowerCase()} for ${entry.name}`); li.append(reverse);
      }
      list.append(li);
    }
    $('#journal-empty').hidden = entries.length !== 0;
    $('#journal-more').hidden = entries.length <= shown;
  };
  $('#journal-filter').addEventListener('change', () => { shown = 50; render(); });
  $('#journal-more').addEventListener('click', () => { shown += 50; render(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (await ctx.run(() => ctx.store.command({type: 'reverse', expectedRevision: revision, productId: selected.productId, movementId: selected.id, note: formData(form).note}), dialog, 'Reversal posted. The original entry remains in the journal.')) dialog.close();
  });
  return {render};
}
