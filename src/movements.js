import {$, field, formData, formatMoney} from './ui.js';
import {parseUnits} from './domain.js';

export function bindMovements(ctx) {
  const dialog = $('#movement-dialog'), form = $('#movement-form');
  let product, revision;
  const preview = () => {
    if (!product) return;
    const values = formData(form), kind = values.kind;
    $('#quantity-label').firstChild.nodeValue = kind === 'count' ? 'Actual units counted' : kind === 'sale' ? 'Units sold' : 'Units received';
    $('#note-optional').textContent = kind === 'count' ? '(required for corrections)' : '(optional)';
    field(form, 'note').required = kind === 'count';
    let units;
    try { units = parseUnits(values.units); } catch { units = NaN; }
    const after = kind === 'count' ? units : product.stock + (kind === 'sale' ? -units : units);
    $('#movement-before').textContent = product.stock.toLocaleString();
    $('#movement-after').textContent = Number.isFinite(after) ? after.toLocaleString() : '—';
    $('#movement-after').classList.toggle('invalid', after < 0 || after > 1000000);
    $('#movement-explanation').textContent = kind === 'count' ? 'A count records the difference from current stock. Add a reason so the correction is understandable later.' : `${kind === 'sale' ? 'Selling price' : 'Unit cost'} snapshot: ${formatMoney(kind === 'sale' ? product.price : product.cost)} ETB per unit. This is a stock entry, not an invoice.`;
  };
  form.addEventListener('input', preview);
  form.addEventListener('change', preview);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const values = formData(form);
    try {
      const command = {type: 'movement', expectedRevision: revision, productId: product.id, kind: values.kind, units: parseUnits(values.units), note: values.note};
      if (await ctx.run(() => ctx.store.command(command), dialog, 'Movement posted. Stock and journal saved together.')) dialog.close();
    } catch (error) { form.querySelector('.form-error').textContent = error.message; }
  });
  return current => {
    product = structuredClone(current); revision = ctx.state.revision;
    form.reset(); form.querySelector('.form-error').textContent = '';
    $('#movement-name').textContent = product.name; $('#movement-sku').textContent = product.sku;
    preview(); dialog.showModal();
  };
}
