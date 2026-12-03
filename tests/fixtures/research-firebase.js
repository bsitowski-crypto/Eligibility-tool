// Browser-test double for the Firebase compat calls used by the planner.
// Runs only in a fresh Playwright context served from the local test server.
'use strict';

(() => {
  if (location.hostname !== '127.0.0.1') throw Error('Test server must use loopback');
  const user = { uid: 'research-test-staff', email: 'research@example.invalid' };
  const records = new Map([['approvedUsers', new Map([[user.uid, { approved: true }]])]]);
  const metadata = { fromCache: false, hasPendingWrites: false };

  function listen(read, args) {
    const next = args.find(arg => typeof arg === 'function');
    queueMicrotask(() => next(read()));
    return () => {};
  }

  function collection(name) {
    if (!records.has(name)) records.set(name, new Map());
    const rows = records.get(name);
    const snapshot = () => ({
      metadata,
      forEach(fn) { rows.forEach((value, id) => fn({ id, data: () => structuredClone(value) })); }
    });
    return {
      get: async () => snapshot(),
      onSnapshot(...args) { return listen(snapshot, args); },
      where() { return this; },
      add: async data => { rows.set(crypto.randomUUID(), structuredClone(data)); },
      doc(id) {
        const read = () => ({ id, exists: rows.has(id), metadata, data: () => structuredClone(rows.get(id)) });
        return {
          get: async () => read(),
          set: async data => { rows.set(id, structuredClone(data)); },
          delete: async () => { rows.delete(id); },
          onSnapshot(...args) { return listen(read, args); }
        };
      }
    };
  }

  const auth = () => ({
    currentUser: user,
    setPersistence: async () => {},
    onAuthStateChanged(next) { queueMicrotask(() => next(user)); return () => {}; }
  });
  auth.Auth = { Persistence: { LOCAL: 'local' } };
  const firestore = () => ({ collection, enablePersistence: async () => {} });
  firestore.FieldValue = { serverTimestamp: () => new Date().toISOString() };
  window.firebase = { apps: [{}], auth, firestore };
})();
