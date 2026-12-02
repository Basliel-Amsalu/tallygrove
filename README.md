# Tallygrove

**A little order for your stock.** A browser-local small-shop inventory ledger with atomic stock movements, an inspectable journal and reconciled backups.

[Open the demo](https://basliel-amsalu.github.io/tallygrove/) · [Design brief](DESIGN.md)

## Try it

Choose **Try the sample ledger** to explore six fictional products. Record a receipt, sale or absolute stock count. Inspect the movement journal and reverse an entry with a reason. Export JSON, then restore it through Backups & exports. The sample is explicitly labeled; clear it before recording real stock.

New products start at zero. Add opening quantities as receipts so every unit has a journal entry. Stock cannot go negative. Only zero-stock products can be archived; their journal remains available. Archived products currently cannot be reactivated.

## Run locally

Use Node.js 22+ for checks/build and Python 3 for the static server. There are **no npm dependencies, credentials or API integrations**.

```sh
npm test
npm run build
python -m http.server 4180 --bind 127.0.0.1
```

Open `http://127.0.0.1:4180/`. Serve the project root for development; `dist/` is the explicit public publication output. Do not open `index.html` as a `file:` URL: IndexedDB and service-worker behavior require a suitable origin. For browser storage integration tests, open `http://127.0.0.1:4180/tests/browser.html`. They create a separate temporary database and do not touch the app ledger.

## Engineering walkthrough

1. **Input → command.** Forms parse monetary decimal strings into integer minor units, and quantities into bounded whole units. No financial calculation depends on parsing a floating-point decimal.
2. **Command → transaction.** `src/store.js` opens a read/write IndexedDB transaction, reads the single bounded ledger record, applies `src/domain.js` synchronously inside the request callback, and writes the result. The promise resolves on transaction completion, not merely request success. A failed invariant aborts the write.
3. **Concurrency → explicit retry.** Overlapping read/write transactions on the same object store serialize. Every form captures its opening revision. If another tab writes first, the stale command is rejected. BroadcastChannel and focus refreshes update the surrounding interface; a stale form must be reopened. No last-write-wins stock overwrite or automatic oversale retry.
4. **Stock → journal.** Every movement stores its signed delta, resulting balance, product name/SKU snapshot, historical unit value and timestamp. A count stores the difference between the counted quantity and current stock. A reversal appends the exact opposite of one original entry, with the original price snapshot, and can happen only once. It is also subject to the nonnegative-stock invariant.
5. **Backup → replay.** Import checks version, currency, bounded fields, unique identifiers, product references and reversal references. It replays every delta from zero, verifies every running balance, and compares final quantities with the product catalog. Only then can a revision-checked transaction replace the ledger. A malformed file leaves current data intact. This checks consistency, not whether a file's history is authentic.
6. **Offline → complete shell.** `sw.js` precaches an explicit list of same-origin assets and serves those assets cache-first. A new worker waits for all older tabs to close, avoiding forced mid-session updates. Versioned caches are scoped to this app and do not delete other applications' caches. No ledger data is placed in the shell cache.

Reference behavior: [IndexedDB transaction scheduling and atomicity](https://www.w3.org/TR/IndexedDB/), [transaction activity](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction), [service-worker lifecycle](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers).

## What the numbers mean

- Currency is fixed to **ETB**, with two decimal places. Prices are entered per whole unit.
- **Stock at current cost** is `sum(current units × current catalog cost)`. Editing cost changes this valuation. It is not FIFO, weighted-average costing, profit, tax or a certified accounting balance.
- Sale entries snapshot the catalog selling price; receipts/counts snapshot the catalog cost. These entries are not customer receipts or tax invoices.
- Limits: 100 catalog products (including archived), 5,000 movements, one million units per product, one million ETB per unit price, 4 MB JSON imports. Unsafe aggregate monetary sums are rejected instead of rounded.
- CSV exports quote fields and prefix formula-leading cells. CSV is for inspection; JSON is the restorable format.

## Verification

Thirteen Node tests cover decimal parsing, oversales, absolute counts, historical prices, current-cost totals, valid/invalid reversals, SKU uniqueness, archive rules, stale revisions, backup reconciliation, malformed inputs, spreadsheet-formula escaping and aggregate integer precision.

Six tests in the actual browser's IndexedDB cover separate connections, simultaneous stale sales, rollback after rejected writes, rejected invalid/stale replacements and successful replacement/reopen. Browser UI checks also verified receipt → oversale rejection → sale → reversal → reload, an actual downloaded/reconciled JSON file, tampered-file rejection and a confirmed valid restore.

**Offline check:** after the first successful cache installation, the local HTTP server was stopped. The app reopened from cache, posted another receipt and preserved that movement through another reload. This verifies operation without its server; it is not a claim about every browser's eviction policy or install UX.

The interface was visually reviewed at measured 762 px and 1280 px viewport widths without horizontal overflow. The available browser viewport override did not apply the requested 390 px size, so the narrower phone breakpoint remains unverified in this session. Responsive CSS and reduced-motion support are included.

## Deployment and storage limits

GitHub Actions runs the domain tests, builds an allowlisted `dist/`, and publishes to GitHub Pages. [Public repository Pages hosting is available on GitHub Free](https://docs.github.com/en/pages/getting-started-with-github-pages). This educational demo has no server, subscription, payment integration or paid inference. Runtime resources are same-origin; there are no analytics or third-party font requests.

The ledger is in IndexedDB on **this browser and origin**, not synced or encrypted by the app. Other devices, profiles and origins have separate data. As with any same-origin browser storage, other scripts hosted on that origin may have access. Browser clearing, private mode, storage eviction, profile loss and device loss can remove the ledger. Keep JSON backups. This is a bounded single-device demonstration, not a production multi-user stock or accounting service.

## Extension exercises

- Add unit-of-measure support without allowing fractional stock to break integer arithmetic.
- Model purchase lots and a documented costing method; test returns against the original lot.
- Add an authenticated server and an explicit outbox/synchronization protocol. Specify conflict handling before adding a sync button.
- Add a scanned-SKU workflow while keeping keyboard and screen-reader paths first-class.
- Make a browser-runner CI job execute the IndexedDB test page, then test service-worker upgrade and eviction behavior across browsers.

MIT licensed. Built by Basliel Amsalu.
