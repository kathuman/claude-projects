/*
 * gamestore.js — your games in this browser's IndexedDB (database "chess-games", store "games", keyed by
 * the record's id; see src/library.js for the record). Browser only. Every call returns a Promise.
 *   ChessGameStore.all() · get(id) · put(rec) · putMany(recs) · remove(id) · clear() · count()
 * putMany skips records already stored (same id) unless replace is true, and resolves to the number added.
 */
(function (root) {
  "use strict";
  var DB = "chess-games", STORE = "games", dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve, reject) {
      if (!root.indexedDB) { reject(new Error("This browser can't store games (no IndexedDB).")); return; }
      var rq = root.indexedDB.open(DB, 1);
      rq.onupgradeneeded = function () { var db = rq.result; if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" }); };
      rq.onsuccess = function () { resolve(rq.result); };
      rq.onerror = function () { reject(rq.error); };
    });
    dbp.catch(function () { dbp = null; });
    return dbp;
  }
  function tx(mode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(STORE, mode), st = t.objectStore(STORE), out = { value: undefined };
        fn(st, out);
        t.oncomplete = function () { resolve(out.value); };
        t.onerror = function () { reject(t.error); };
        t.onabort = function () { reject(t.error || new Error("aborted")); };
      });
    });
  }
  var api = {
    all: function () { return tx("readonly", function (st, out) { var rq = st.getAll(); rq.onsuccess = function () { out.value = rq.result || []; }; }); },
    get: function (id) { return tx("readonly", function (st, out) { var rq = st.get(id); rq.onsuccess = function () { out.value = rq.result || null; }; }); },
    count: function () { return tx("readonly", function (st, out) { var rq = st.count(); rq.onsuccess = function () { out.value = rq.result; }; }); },
    put: function (rec) { return tx("readwrite", function (st) { st.put(rec); }); },
    putMany: function (recs, replace) {
      return tx("readwrite", function (st, out) {
        out.value = 0;
        recs.forEach(function (r) {
          if (replace) { st.put(r); out.value++; return; }
          var rq = st.getKey(r.id);
          rq.onsuccess = function () { if (rq.result === undefined) { st.put(r); out.value++; } };
        });
      });
    },
    remove: function (id) { return tx("readwrite", function (st) { st.delete(id); }); },
    clear: function () { return tx("readwrite", function (st) { st.clear(); }); }
  };
  root.ChessGameStore = api;
})(typeof self !== "undefined" ? self : this);
