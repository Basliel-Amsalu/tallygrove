import {apply, emptyState, LedgerError, validateBackup} from './domain.js';

export function openLedger(name = 'tallygrove-v1') {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(new LedgerError('This browser does not support local ledger storage.'));
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('ledger');
    request.onerror = () => reject(new LedgerError('Local storage could not be opened. Check browser storage permissions.'));
    request.onblocked = () => reject(new LedgerError('Close other Tallygrove tabs to finish the storage upgrade.'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(new LedgerStore(db));
    };
  });
}

class LedgerStore {
  constructor(db) { this.db = db; }
  close() { this.db.close(); }
  read() { return this.transact(null); }
  command(command) { return this.transact(state => apply(state, command)); }
  replace(input, expectedRevision) {
    const clean = validateBackup(input);
    return this.transact(state => {
      if (state.revision !== expectedRevision) throw new LedgerError('The ledger changed in another tab. Review it before replacing.');
      return {...clean, revision: state.revision + 1};
    });
  }
  transact(reduce) {
    return new Promise((resolve, reject) => {
      let result, failure;
      const transaction = this.db.transaction('ledger', reduce ? 'readwrite' : 'readonly');
      const store = transaction.objectStore('ledger');
      const request = store.get('state');
      request.onsuccess = () => {
        // No await or unrelated work inside this callback: keep the IDB transaction active.
        try {
          const current = request.result || emptyState();
          result = reduce ? reduce(current) : current;
          if (reduce) store.put(result, 'state');
        } catch (error) { failure = error; transaction.abort(); }
      };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(failure || new LedgerError('The save failed. No changes were applied. Check available browser storage.'));
      transaction.onerror = () => { /* onabort reports failures once, after rollback. */ };
    });
  }
}
