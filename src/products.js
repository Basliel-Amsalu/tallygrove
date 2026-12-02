import {$, field, formData} from './ui.js';
import {moneyInput, parseMoney, parseUnits} from './domain.js';

export function bindProducts(ctx) {
  const dialog = $('#product-dialog'), form = $('#product-form');
  let productId, revision;
  const open = product => {
    form.reset(); form.querySelector('.form-error').textContent = '';
    productId = product?.id; revision = ctx.state.revision;
    $('#product-title').textContent = product ? 'Keep the catalog current.' : 'A new place on the shelf.';
    $('#product-archive').hidden = !product || product.stock !== 0;
    field(form, 'name').value = product?.name || '';
    field(form, 'sku').value = product?.sku || '';
    field(form, 'reorder').value = product?.reorder ?? 5;
    field(form, 'cost').value = product ? moneyInput(product.cost) : '';
    field(form, 'price').value = product ? moneyInput(product.price) : '';
    dialog.showModal();
  };
  $('#product-add').addEventListener('click', () => open());
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const values = formData(form);
    try {
      const command = {type: 'product', productId, expectedRevision: revision, sku: values.sku, name: values.name, reorder: parseUnits(values.reorder), cost: parseMoney(values.cost), price: parseMoney(values.price)};
      if (await ctx.run(() => ctx.store.command(command), dialog, 'Product saved.')) dialog.close();
    } catch (error) { form.querySelector('.form-error').textContent = error.message; }
  });
  $('#product-archive').addEventListener('click', async () => {
    if (await ctx.run(() => ctx.store.command({type: 'archive', productId, expectedRevision: revision}), dialog, 'Zero-stock product archived. Its journal is preserved.')) dialog.close();
  });
  return open;
}
