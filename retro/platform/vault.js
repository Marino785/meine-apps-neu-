/* RETRO REVIVAL AI – Lokale Spieleplattform: Spiele-Tresor (IndexedDB + OPFS), Import, Erkennung, Kompatibilitäts-Agent.
   Grundsätze:
   - Importierte Dateien sind nicht vertrauenswürdig. Sie werden nur als Bytes gelesen und NIE als Skript ausgeführt.
   - Originaldateien werden genau einmal geschrieben und danach nur noch gelesen (nie verändert).
   - Kein Umgehen von Kopierschutz/DRM.
   - Spielbarkeit wird erst nach einem echten Start- und Funktionstest als "A – vollständig lokal spielbar" markiert. */
(function (global) {
  'use strict';
  var RRP = global.RRP = global.RRP || {};
  var DBNAME = 'rra-platform', DBVER = 1;
  var STORES = { games: 'id', files: 'id', blobs: 'id', saves: 'id', profiles: 'id', reports: 'id', log: 'id' };
  var LIMITS = { maxFile: 4 * 1024 * 1024 * 1024, maxFiles: 400, hashFull: 64 * 1024 * 1024, reserve: 200 * 1024 * 1024 };
  RRP.LIMITS = LIMITS;
  RRP.state = { ready: false, games: [], reports: {}, saves: [], profiles: [], log: [], backend: null, error: null };
  var listeners = [];
  RRP.on = function (f) { listeners.push(f); };
  function changed(what) { listeners.forEach(function (f) { try { f(what); } catch (e) { console.error(e); } }); }
  RRP.changed = changed;
  RRP.uid = function (p) { return (p || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };

  /* ---------------- IndexedDB ---------------- */
  var dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      if (!global.indexedDB) return rej(new Error('IndexedDB nicht verfügbar'));
      var rq = indexedDB.open(DBNAME, DBVER);
      rq.onupgradeneeded = function () {
        var d = rq.result;
        Object.keys(STORES).forEach(function (s) {
          if (!d.objectStoreNames.contains(s)) {
            var os = d.createObjectStore(s, { keyPath: STORES[s] });
            if (s === 'files' || s === 'saves' || s === 'reports') os.createIndex('gameId', 'gameId', { unique: false });
          }
        });
      };
      rq.onsuccess = function () { res(rq.result); };
      rq.onerror = function () { rej(rq.error || new Error('IndexedDB-Fehler')); };
      rq.onblocked = function () { rej(new Error('Datenbank blockiert – andere Tabs schließen')); };
    });
    return dbp;
  }
  function tx(store, mode, fn) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(store, mode), os = t.objectStore(store), out;
        try { out = fn(os); } catch (e) { rej(e); return; }
        t.oncomplete = function () { res(typeof IDBRequest !== 'undefined' && out instanceof IDBRequest ? out.result : out); };
        t.onerror = function () { rej(t.error || new Error('Speicherfehler (privates Surfen oder Speicher voll?)')); }; t.onabort = function () { rej(t.error || new Error('Speichern abgebrochen (privates Surfen oder Speicher voll?)')); };
      });
    });
  }
  var idb = RRP.idb = {
    put: function (s, v) { return tx(s, 'readwrite', function (os) { os.put(v); }).then(function () { return v; }); },
    del: function (s, k) { return tx(s, 'readwrite', function (os) { os.delete(k); }); },
    get: function (s, k) { return tx(s, 'readonly', function (os) { return os.get(k); }); },
    all: function (s) { return tx(s, 'readonly', function (os) { return os.getAll(); }); },
    byGame: function (s, gid) { return tx(s, 'readonly', function (os) { return os.index('gameId').getAll(gid); }); },
    clear: function (s) { return tx(s, 'readwrite', function (os) { os.clear(); }); }
  };

  /* ---------------- OPFS (Origin Private File System) ---------------- */
  var opfs = RRP.opfs = { supported: false, writable: false, sync: false };
  opfs.root = function () { return navigator.storage.getDirectory(); };
  opfs.dir = async function (parts, create) {
    var d = await opfs.root();
    for (var i = 0; i < parts.length; i++) d = await d.getDirectoryHandle(parts[i], { create: !!create });
    return d;
  };
  opfs.detect = async function () {
    try {
      if (!navigator.storage || !navigator.storage.getDirectory) return;
      var d = await opfs.dir(['probe'], true), fh = await d.getFileHandle('p.bin', { create: true });
      opfs.supported = true; opfs.writable = typeof fh.createWritable === 'function';
      opfs.sync = typeof Worker !== 'undefined';
      await (await opfs.root()).removeEntry('probe', { recursive: true });
    } catch (e) { opfs.supported = false; }
  };
  var WORKER_SRC = "onmessage=async e=>{const m=e.data;try{let d=await navigator.storage.getDirectory();for(const p of m.dir)d=await d.getDirectoryHandle(p,{create:true});" +
    "const fh=await d.getFileHandle(m.name,{create:true});const h=await fh.createSyncAccessHandle();h.truncate(0);let o=0;const C=4194304;" +
    "while(o<m.file.size){const b=new Uint8Array(await m.file.slice(o,o+C).arrayBuffer());h.write(b,{at:o});o+=b.length;postMessage({p:o})}h.flush();h.close();postMessage({done:o})}catch(err){postMessage({err:String(err&&err.message||err)})}}";
  opfs.write = async function (dirParts, name, blob, onProg) {
    var dir = await opfs.dir(dirParts, true), fh = await dir.getFileHandle(name, { create: true });
    if (typeof fh.createWritable === 'function') {
      var w = await fh.createWritable(), o = 0, C = 4 * 1024 * 1024;
      try { while (o < blob.size) { await w.write(blob.slice(o, o + C)); o = Math.min(blob.size, o + C); onProg && onProg(o); } await w.close(); }
      catch (e) { try { await w.abort(); } catch (x) { } throw e; }
      return;
    }
    // Safari ohne createWritable: Schreiben im Worker über Sync Access Handle
    await new Promise(function (res, rej) {
      var url = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' })), wk = new Worker(url);
      wk.onmessage = function (e) { if (e.data.p) onProg && onProg(e.data.p); if (e.data.done !== undefined) { wk.terminate(); URL.revokeObjectURL(url); res(); } if (e.data.err) { wk.terminate(); URL.revokeObjectURL(url); rej(new Error(e.data.err)); } };
      wk.onerror = function (e) { wk.terminate(); URL.revokeObjectURL(url); rej(new Error(e.message || 'Worker-Fehler')); };
      wk.postMessage({ dir: dirParts, name: name, file: blob });
    });
  };
  opfs.read = async function (dirParts, name) { var d = await opfs.dir(dirParts, false); return (await d.getFileHandle(name)).getFile(); };
  opfs.removeDir = async function (dirParts) {
    try { var parent = await opfs.dir(dirParts.slice(0, -1), false); await parent.removeEntry(dirParts[dirParts.length - 1], { recursive: true }); } catch (e) { }
  };

  /* ---------------- Sicherheit: Namen & Pfade ---------------- */
  RRP.safeName = function (n) {
    n = String(n || 'datei').split(/[\\/]/).pop().replace(/[\u0000-\u001f<>:"|?*]/g, '_').replace(/^\.+/, '_').trim();
    return (n || 'datei').slice(0, 120);
  };
  RRP.safePath = function (p) {
    // Archivpfade (Zip-Slip-Schutz): keine absoluten Pfade, kein "..", keine Laufwerksbuchstaben
    var parts = String(p || '').replace(/\\/g, '/').split('/').filter(function (s) { return s && s !== '.'; });
    if (/^[a-z]:/i.test(parts[0] || '') || parts.some(function (s) { return s === '..'; }) || /^\//.test(String(p))) return null;
    return parts.map(function (s) { return s.replace(/[\u0000-\u001f<>:"|?*]/g, '_').slice(0, 120); }).join('/');
  };
  RRP.ext = function (n) { var m = /\.([a-z0-9]+)$/i.exec(n || ''); return m ? m[1].toLowerCase() : ''; };
  RRP.fmtSize = function (b) { if (b == null || isNaN(b)) return '–'; var u = ['B', 'KB', 'MB', 'GB', 'TB'], i = 0; while (b >= 1024 && i < 4) { b /= 1024; i++; } return (i ? b.toFixed(b < 10 ? 1 : 0) : b) + ' ' + u[i]; };

  /* ---------------- Prüfsummen ---------------- */
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  RRP.hash = async function (blob) {
    if (!global.crypto || !crypto.subtle) return { algo: 'keine', value: '' };
    if (blob.size <= LIMITS.hashFull) return { algo: 'SHA-256', value: hex(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())) };
    // Große Dateien: Stichproben-Fingerabdruck (Anfang, Mitte, Ende je 1 MB + Größe). Ehrlich als solcher gekennzeichnet.
    var M = 1024 * 1024, mid = Math.floor(blob.size / 2);
    var parts = [blob.slice(0, M), blob.slice(mid, mid + M), blob.slice(blob.size - M), new Blob([String(blob.size)])];
    return { algo: 'SHA-256-Stichprobe (3 × 1 MB + Größe)', value: hex(await crypto.subtle.digest('SHA-256', await new Blob(parts).arrayBuffer())) };
  };

  /* ---------------- Speicher ---------------- */
  RRP.storage = {
    estimate: async function () { try { return navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (e) { return null; } },
    persisted: async function () { try { return navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null; } catch (e) { return null; } },
    persist: async function () { try { return navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false; } catch (e) { return false; } },
    cacheBytes: async function () {
      if (!global.caches) return null; var total = 0, per = {};
      var keys = await caches.keys();
      for (var i = 0; i < keys.length; i++) {
        var c = await caches.open(keys[i]), reqs = await c.keys(), s = 0;
        for (var j = 0; j < reqs.length; j++) { var r = await c.match(reqs[j]); if (r) { var len = +r.headers.get('content-length'); if (!len) { try { len = (await r.blob()).size; } catch (e) { len = 0; } } s += len; } }
        per[keys[i]] = { bytes: s, entries: reqs.length }; total += s;
      }
      return { total: total, per: per };
    },
    check: async function (needed) {
      var e = await RRP.storage.estimate();
      if (!e || !e.quota) return { ok: true, unknown: true };
      var free = e.quota - e.usage;
      return { ok: needed + LIMITS.reserve < free, free: free, quota: e.quota, usage: e.usage };
    }
  };

  /* ---------------- Protokoll ---------------- */
  RRP.log = async function (msg, type, gameId) {
    var e = { id: RRP.uid('l'), t: Date.now(), msg: String(msg).slice(0, 400), type: type || 'info', gameId: gameId || null };
    RRP.state.log.unshift(e); RRP.state.log = RRP.state.log.slice(0, 500);
    try { await idb.put('log', e); } catch (x) { }
    changed('log'); return e;
  };

  /* ---------------- Init ---------------- */
  RRP.init = async function () {
    try {
      await opfs.detect();
      RRP.state.backend = opfs.supported ? 'OPFS' : 'IndexedDB';
      var r = await Promise.all([idb.all('games'), idb.all('reports'), idb.all('saves'), idb.all('profiles'), idb.all('log')]);
      RRP.state.games = r[0] || []; r[1].forEach(function (x) { RRP.state.reports[x.gameId] = x; });
      RRP.state.saves = r[2] || []; RRP.state.profiles = r[3] || []; RRP.state.log = (r[4] || []).sort(function (a, b) { return b.t - a.t; }).slice(0, 500);
      RRP.Controls && RRP.Controls.ensureDefaults && await RRP.Controls.ensureDefaults();
      await RRP.ensureFree();
      // Unvollständige Importe (z. B. App während Import geschlossen) erkennen
      RRP.state.games.forEach(function (g) { if (g.install === 'Import läuft') { g.install = 'Import unvollständig'; idb.put('games', g); } });
      RRP.state.ready = true;
      if (await RRP.storage.persisted() === false && RRP.state.games.length) await RRP.storage.persist();
    } catch (e) { RRP.state.error = e.message || String(e); RRP.state.ready = true; console.error(e); }
    changed('init');
  };

  /* ---------------- Spiele ---------------- */
  RRP.game = function (id) { return RRP.state.games.filter(function (g) { return g.id === id; })[0] || null; };
  RRP.saveGame = async function (g) {
    g.updated = Date.now();
    await idb.put('games', g);
    var i = RRP.state.games.findIndex(function (x) { return x.id === g.id; });
    if (i < 0) RRP.state.games.push(g); else RRP.state.games[i] = g;
    changed('games'); return g;
  };
  RRP.files = function (gid) { return idb.byGame('files', gid); };
  RRP.readFile = async function (f) {
    if (f.storage === 'opfs') return opfs.read(['games', f.gameId, f.role], f.name);
    var b = await idb.get('blobs', f.id); if (!b) throw new Error('Datei fehlt im Speicher: ' + f.name);
    return new File([b.blob], f.name);
  };
  RRP.storeFile = async function (gid, role, name, blob, onProg, extra) {
    name = RRP.safeName(name);
    var rec = Object.assign({ id: RRP.uid('f'), gameId: gid, role: role, name: name, size: blob.size, created: Date.now(), storage: opfs.supported ? 'opfs' : 'idb', readOnly: role === 'original' }, extra || {});
    if (rec.storage === 'opfs') {
      try { await opfs.write(['games', gid, role], name, blob, onProg); }
      catch (e) { if (/quota|space|NoModificationAllowed|NotAllowed/i.test(e.name + e.message)) throw e; rec.storage = 'idb'; }
    }
    if (rec.storage === 'idb') { await idb.put('blobs', { id: rec.id, blob: blob }); onProg && onProg(blob.size); }
    await idb.put('files', rec); return rec;
  };
  RRP.deleteGame = async function (gid) {
    if (/^free_/.test(gid)) { try { var rm = JSON.parse(localStorage.getItem('rra:freeRemoved') || '[]'); rm.push(gid); localStorage.setItem('rra:freeRemoved', JSON.stringify(rm)); } catch (e) { } }
    var files = await RRP.files(gid);
    for (var i = 0; i < files.length; i++) { if (files[i].storage === 'idb') await idb.del('blobs', files[i].id); await idb.del('files', files[i].id); }
    await opfs.removeDir(['games', gid]);
    var saves = await idb.byGame('saves', gid); for (var j = 0; j < saves.length; j++) await idb.del('saves', saves[j].id);
    await idb.del('reports', 'r_' + gid); await idb.del('games', gid);
    RRP.state.games = RRP.state.games.filter(function (g) { return g.id !== gid; });
    RRP.state.saves = RRP.state.saves.filter(function (s) { return s.gameId !== gid; });
    delete RRP.state.reports[gid];
    await RRP.log('Spiel gelöscht (inkl. Originalkopie, Spielstände, Bericht)', 'warn', gid);
    changed('games');
  };
  RRP.verify = async function (gid) {
    var files = await RRP.files(gid), out = [];
    for (var i = 0; i < files.length; i++) {
      var f = files[i], res = { name: f.name, role: f.role };
      try {
        var b = await RRP.readFile(f);
        if (b.size !== f.size) res.status = 'Größe abweichend (' + b.size + ' statt ' + f.size + ')';
        else if (f.hash && f.hash.value) { var h = await RRP.hash(b); res.status = h.value === f.hash.value ? 'OK' : 'Prüfsumme abweichend'; }
        else res.status = 'OK (ohne Prüfsumme)';
      } catch (e) { res.status = 'Fehlt: ' + e.message; }
      out.push(res);
    }
    var g = RRP.game(gid); if (g) { g.integrity = { at: Date.now(), ok: out.every(function (r) { return /^OK/.test(r.status); }), files: out }; await RRP.saveGame(g); }
    return out;
  };


  /* ================= Freie PC-Spiele (fest eingebaut, ohne CD) ================= */
  RRP.FREE = [
    { id: 'free_freedoom1', title: 'Freedoom: Phase 1', cover: 'free/freedoom/cover1.jpg', url: 'free/freedoom/freedoom1.zip', core: 'prboom', size: 10247713, year: '2024 (v0.13)', developer: 'Freedoom-Projekt', publisher: 'frei (BSD-Lizenz)', genre: 'Ego-Shooter',
      notes: 'Komplettes Ego-Shooter-Spiel auf der Doom-Engine (PC, 1993) mit freien Inhalten. 4 Episoden. Engine: PrBoom (GPL). Inhalte: Freedoom (BSD-Lizenz).' },
    { id: 'free_freedoom2', title: 'Freedoom: Phase 2', cover: 'free/freedoom/cover2.jpg', url: 'free/freedoom/freedoom2.zip', core: 'prboom', size: 10867268, year: '2024 (v0.13)', developer: 'Freedoom-Projekt', publisher: 'frei (BSD-Lizenz)', genre: 'Ego-Shooter',
      notes: 'Zweiter Teil: 32 Level, Doom-II-kompatibel, mit doppelläufiger Schrotflinte. Engine: PrBoom (GPL). Inhalte: Freedoom (BSD-Lizenz).' }
  ];
  RRP.ensureFree = async function () {
    var removed = []; try { removed = JSON.parse(localStorage.getItem('rra:freeRemoved') || '[]'); } catch (e) { }
    for (var i = 0; i < RRP.FREE.length; i++) {
      var f = RRP.FREE[i], ex = RRP.game(f.id);
      if (ex) { if (!ex.cover && f.cover) { ex.cover = f.cover; await RRP.saveGame(ex); } continue; }
      if (removed.indexOf(f.id) >= 0) continue;
      var g = { id: f.id, kind: 'pc', builtin: { url: f.url, core: f.core }, title: f.title, platform: 'PC (Doom-Engine, freie Version)', created: Date.now(), imported: Date.now(), updated: Date.now(), size: f.size, format: 'WAD (ZIP)',
        install: 'Fest eingebaut – keine CD nötig', compat: 'E', runtime: 'emulatorjs:' + f.core, fav: false, notes: f.notes, year: f.year, developer: f.developer, publisher: f.publisher, genre: f.genre, cover: f.cover || null, lastPlayed: null, playCount: 0, metaSource: 'mitgeliefert' };
      await RRP.saveGame(g);
    }
  };

  /* ================= ZIP lesen & schreiben ================= */
  var Zip = RRP.Zip = {};
  async function rb(blob, s, e) { return new Uint8Array(await blob.slice(s, e).arrayBuffer()); }
  Zip.list = async function (blob) {
    var size = blob.size, tl = Math.min(size, 66000), tail = await rb(blob, size - tl, size), eo = -1;
    for (var i = tail.length - 22; i >= 0; i--) if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 5 && tail[i + 3] === 6) { eo = i; break; }
    if (eo < 0) throw new Error('ZIP-Inhaltsverzeichnis nicht gefunden (beschädigt oder ZIP64)');
    var dv = new DataView(tail.buffer), n = dv.getUint16(eo + 10, true), cs = dv.getUint32(eo + 12, true), co = dv.getUint32(eo + 16, true);
    if (n === 0xffff || co === 0xffffffff) throw new Error('ZIP64-Archive werden noch nicht unterstützt');
    var cd = await rb(blob, co, co + cs), v = new DataView(cd.buffer), p = 0, out = [];
    for (var k = 0; k < n && p + 46 <= cd.length; k++) {
      if (v.getUint32(p, true) !== 0x02014b50) break;
      var fl = v.getUint16(p + 8, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true);
      var raw = cd.subarray(p + 46, p + 46 + nl), name = (fl & 0x800) ? new TextDecoder().decode(raw) : Array.prototype.map.call(raw, function (c) { return String.fromCharCode(c); }).join('');
      out.push({ name: name, safe: RRP.safePath(name), dir: /\/$/.test(name), method: v.getUint16(p + 10, true), crc: v.getUint32(p + 16, true), csz: v.getUint32(p + 20, true), usz: v.getUint32(p + 24, true), lho: v.getUint32(p + 42, true), enc: !!(fl & 1) });
      p += 46 + nl + xl + cl;
    }
    return out;
  };
  Zip.extract = async function (blob, e) {
    if (e.enc) throw new Error('Verschlüsselter Eintrag: ' + e.name);
    var lh = await rb(blob, e.lho, e.lho + 30), dv = new DataView(lh.buffer);
    if (dv.getUint32(0, true) !== 0x04034b50) throw new Error('Lokaler ZIP-Kopf fehlerhaft: ' + e.name);
    var st = e.lho + 30 + dv.getUint16(26, true) + dv.getUint16(28, true), comp = blob.slice(st, st + e.csz);
    if (e.method === 0) return new Uint8Array(await comp.arrayBuffer());
    if (e.method === 8 && typeof DecompressionStream !== 'undefined') return new Uint8Array(await new Response(comp.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    throw new Error('Kompressionsverfahren ' + e.method + ' nicht unterstützt (' + e.name + ')');
  };
  var CRC = null;
  function crc32(u8) {
    if (!CRC) { CRC = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
    var x = 0xffffffff; for (var i = 0; i < u8.length; i++) x = CRC[(x ^ u8[i]) & 255] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0;
  }
  RRP.crc32 = crc32;
  // Schreibt ein unkomprimiertes ZIP (für js-dos-Bundles). entries: [{name, data:Uint8Array}]
  Zip.build = function (entries) {
    var parts = [], central = [], off = 0, enc = new TextEncoder();
    entries.forEach(function (e) {
      var nm = enc.encode(e.name), d = e.data, c = crc32(d), h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(8, 0, true);
      h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, nm.length, true);
      parts.push(new Uint8Array(h.buffer), nm, d);
      var ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x800, true);
      ch.setUint32(16, c, true); ch.setUint32(20, d.length, true); ch.setUint32(24, d.length, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
      if (/\/$/.test(e.name)) ch.setUint32(38, 0x10, true);
      central.push(new Uint8Array(ch.buffer), nm); off += 30 + nm.length + d.length;
    });
    var cs = central.reduce(function (a, b) { return a + b.length; }, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true); end.setUint32(12, cs, true); end.setUint32(16, off, true);
    return new Blob(parts.concat(central, [new Uint8Array(end.buffer)]), { type: 'application/zip' });
  };

  /* ================= ISO 9660 (inkl. Raw-BIN 2352 B/Sektor) ================= */
  var Iso = RRP.Iso = {};
  function a(u, o, n) { var s = ''; for (var i = 0; i < n; i++) { var c = u[o + i]; if (!c) break; s += String.fromCharCode(c); } return s; }
  Iso.open = async function (blob) {
    var cands = [[0x8000, 2048, 0], [16 * 2352 + 16, 2352, 16], [16 * 2352 + 24, 2352, 24]];
    for (var i = 0; i < cands.length; i++) {
      if (blob.size < cands[i][0] + 2048) continue;
      var u = await rb(blob, cands[i][0], cands[i][0] + 2048);
      if (u[0] === 1 && a(u, 1, 5) === 'CD001') {
        var dv = new DataView(u.buffer);
        return { blob: blob, sec: cands[i][1], hdr: cands[i][2], volume: a(u, 40, 32).trim(), system: a(u, 8, 32).trim(), blocks: dv.getUint32(80, true), publisher: a(u, 318, 128).trim(), app: a(u, 574, 128).trim(), created: a(u, 813, 8), rootLba: dv.getUint32(158, true), rootLen: dv.getUint32(166, true) };
      }
    }
    return null;
  };
  Iso.read = async function (iso, lba, len) {
    if (iso.sec === 2048) return rb(iso.blob, lba * 2048, lba * 2048 + len);
    var out = new Uint8Array(len), o = 0, s = lba;
    while (o < len) { var n = Math.min(2048, len - o), off = s * 2352 + iso.hdr; out.set(await rb(iso.blob, off, off + n), o); o += n; s++; }
    return out;
  };
  Iso.walk = async function (iso, maxEntries) {
    var out = [], queue = [{ lba: iso.rootLba, len: iso.rootLen, path: '' }], seen = {}, max = maxEntries || 6000;
    while (queue.length && out.length < max) {
      var d = queue.shift(); if (seen[d.lba] || d.path.split('/').length > 10) continue; seen[d.lba] = 1;
      var data = await Iso.read(iso, d.lba, Math.min(d.len, 2048 * 64)), p = 0;
      while (p < data.length && out.length < max) {
        var len = data[p]; if (!len) { p = (Math.floor(p / 2048) + 1) * 2048; continue; }
        var nl = data[p + 32], nm = a(data, p + 33, nl), isDir = !!(data[p + 25] & 2), dv = new DataView(data.buffer, data.byteOffset + p);
        if (!(nl === 1 && (data[p + 33] === 0 || data[p + 33] === 1))) {
          nm = nm.replace(/;\d+$/, '').replace(/\.$/, '');
          var ent = { path: d.path + nm + (isDir ? '/' : ''), name: nm, dir: isDir, lba: dv.getUint32(2, true), size: dv.getUint32(10, true) };
          out.push(ent); if (isDir) queue.push({ lba: ent.lba, len: ent.size, path: ent.path });
        }
        p += len;
      }
    }
    return out;
  };

  /* ================= Erkennung ================= */
  var CONSOLE = {
    nes: { sys: 'nes', label: 'NES / Famicom', core: 'fceumm' }, fds: { sys: 'nes', label: 'Famicom Disk System', core: 'fceumm', bios: 'disksys.rom (eigene Kopie nötig)' },
    sfc: { sys: 'snes', label: 'Super Nintendo', core: 'snes9x' }, smc: { sys: 'snes', label: 'Super Nintendo', core: 'snes9x' },
    gb: { sys: 'gb', label: 'Game Boy', core: 'gambatte' }, gbc: { sys: 'gb', label: 'Game Boy Color', core: 'gambatte' },
    gba: { sys: 'gba', label: 'Game Boy Advance', core: 'mgba' },
    md: { sys: 'segaMD', label: 'Sega Mega Drive / Genesis', core: 'genesis_plus_gx' }, gen: { sys: 'segaMD', label: 'Sega Mega Drive / Genesis', core: 'genesis_plus_gx' }, smd: { sys: 'segaMD', label: 'Sega Mega Drive / Genesis', core: 'genesis_plus_gx' },
    sms: { sys: 'segaMS', label: 'Sega Master System', core: 'genesis_plus_gx' }, gg: { sys: 'segaGG', label: 'Sega Game Gear', core: 'genesis_plus_gx' }
  };
  RRP.CONSOLE = CONSOLE;
  var KIND = RRP.KIND = { vm: 'Virtueller PC (Windows 9x)', pc: 'PC-Spiel (Windows)', dos: 'DOS-Spiel', retro: 'Klassische Konsole', modern: 'Moderne Konsole', ipad: 'Natives iPad-Spiel', unknown: 'Unbekannt' };
  var MODERN = /\.(xci|nsp|nro|wbfs|rvz|gcm|cia|3ds|pkg|xex|chd|cso|pbp)$/i;
  var PC_EXT = ['iso', 'bin', 'cue', 'img', 'zip', '7z', 'rar', 'exe', 'dll', 'cab', 'ini', 'cfg', 'com', 'bat', 'msi', 'txt', 'inf', 'hlp', 'dat', 'mdf', 'mds', 'ccd', 'sub', 'nrg', 'ogg', 'wav', 'mp3', 'flac', 'pak', 'lib', 'ovl', 'drv', 'vxd', 'conf'];
  RRP.ACCEPT = Object.keys(CONSOLE).map(function (e) { return '.' + e; }).concat(PC_EXT.map(function (e) { return '.' + e; })).join(',');

  /* ================= Bekannte Spielefamilien (dokumentierte Eigenschaften) ================= */
  var FAMILIES = RRP.FAMILIES = [
    { id: 'mechwarrior', rx: /mech\s*warrior|^mech[\s_-]?[234]|mw[234]\b|mech3/i, titles: [
      { t: 'MechWarrior 2: 31st Century Combat (DOS, 1995)', kind: 'dos', note: 'DOS-Version läuft grundsätzlich in DOSBox. Titanium-/3D-Editionen sind Windows-Versionen.' },
      { t: 'MechWarrior 2: Mercenaries (DOS/Win95, 1996)', kind: 'dos', note: 'DOS-Fassung DOSBox-tauglich; Windows-/3D-Fassungen nicht.' },
      { t: 'MechWarrior 3 (Windows, 1999)', kind: 'pc', profile: 'mw3' }, { t: 'MechWarrior 3: Pirate\'s Moon (Add-on, 1999)', kind: 'pc', profile: 'mw3' },
      { t: 'MechWarrior 4: Vengeance (Windows, 2000)', kind: 'pc', note: 'Windows, Direct3D 7/8, Pentium II 300+ – im iPad-Browser nicht lauffähig.' },
      { t: 'MechWarrior 4: Mercenaries (Windows, 2002)', kind: 'pc', note: 'Windows, Direct3D – im iPad-Browser nicht lauffähig.' }] },
    { id: 'borderlands', rx: /borderlands/i, titles: [{ t: 'Borderlands (2009, Windows)', kind: 'pc', note: 'Unreal Engine 3, DirectX 9, x86 – nicht im Browser lauffähig.' }, { t: 'Borderlands 2 (2012, Windows)', kind: 'pc', note: 'DirectX 9, x86 – nicht im Browser lauffähig.' }, { t: 'Borderlands: The Pre-Sequel (2014)', kind: 'pc' }, { t: 'Borderlands 3 (2019, Windows x64)', kind: 'pc', note: '64-Bit, DirectX 11/12 – nicht im Browser lauffähig.' }] },
    { id: 'fallout', rx: /fallout/i, titles: [{ t: 'Fallout (1997, DOS/Windows)', kind: 'pc', note: 'Windows-Fassung (DirectDraw). Für das iPad gibt es Open-Source-Neuimplementierungen der Engine, die eigene Originaldaten nutzen – nicht Teil dieser App.' }, { t: 'Fallout 2 (1998, Windows)', kind: 'pc', note: 'DirectDraw, Win95 – keine Windows-Laufzeit im iPad-Browser.' }, { t: 'Fallout Tactics (2001)', kind: 'pc' }, { t: 'Fallout 3 (2008, DirectX 9)', kind: 'pc', note: 'Nicht im Browser lauffähig.' }, { t: 'Fallout: New Vegas (2010, DirectX 9)', kind: 'pc', note: 'Nicht im Browser lauffähig.' }] },
    { id: 'civilization', rx: /civili[sz]ation|^civ\b|civ[1-6]\b/i, titles: [{ t: 'Sid Meier\'s Civilization (1991, DOS)', kind: 'dos', note: 'DOS – grundsätzlich über die DOS-Laufzeit möglich.' }, { t: 'Civilization II (1996, Windows)', kind: 'pc', note: 'Win95/Win3.1-Fassungen – keine Windows-Laufzeit integriert.' }, { t: 'Civilization III (2001, Windows)', kind: 'pc' }, { t: 'Civilization IV (2005, Windows)', kind: 'pc' }, { t: 'Civilization V (2010, DirectX 9/11)', kind: 'pc' }] },
    { id: 'fifa', rx: /fifa/i, titles: [{ t: 'FIFA 13 (2012, Windows, PC-CD/DVD)', kind: 'pc', note: 'Windows x86, DirectX 9, Origin-Aktivierung – nicht im Browser lauffähig; Aktivierung wird nicht umgangen.' }, { t: 'FIFA International Soccer (1993, DOS)', kind: 'dos' }, { t: 'FIFA 96/97/98 (DOS/Win95)', kind: 'pc', note: 'Version genau angeben: DOS-Fassungen sind DOSBox-tauglich.' }] }
  ];
  RRP.matchFamily = function (s) { s = String(s || ''); return FAMILIES.filter(function (f) { return f.rx.test(s); })[0] || null; };

  /* ================= Import ================= */
  // files: FileList/Array<File>. opts.onStep(text, pct)
  RRP.importFiles = async function (files, opts) {
    opts = opts || {}; files = Array.prototype.slice.call(files || []);
    var step = function (t, p) { opts.onStep && opts.onStep(t, p); };
    if (!files.length) throw new Error('Keine Dateien gewählt');
    if (files.length > LIMITS.maxFiles) throw new Error('Zu viele Dateien (max. ' + LIMITS.maxFiles + ' pro Import). Bitte als ZIP packen.');
    var total = 0, rejected = [];
    files = files.filter(function (f) {
      if (f.size > LIMITS.maxFile) { rejected.push(f.name + ' (> 4 GB)'); return false; }
      if (!f.size) { rejected.push(f.name + ' (leer)'); return false; }
      total += f.size; return true;
    });
    if (!files.length) throw new Error('Keine gültigen Dateien: ' + rejected.join(', '));
    var chk = await RRP.storage.check(total);
    if (!chk.ok) throw new Error('Nicht genug Speicher: benötigt ' + RRP.fmtSize(total) + ', frei ' + RRP.fmtSize(chk.free) + ' (abzüglich ' + RRP.fmtSize(LIMITS.reserve) + ' Reserve).');
    var gid = RRP.uid('g'), now = Date.now(), log = [];
    var L = function (m, lvl) { log.push({ t: Date.now(), msg: m, level: lvl || 'info' }); };
    L('Import gestartet: ' + files.length + ' Datei(en), ' + RRP.fmtSize(total) + (chk.unknown ? ' (Speicherquote nicht ermittelbar)' : ', frei vorher ' + RRP.fmtSize(chk.free)));
    rejected.forEach(function (r) { L('Abgelehnt: ' + r, 'warn'); });
    var main = files.slice().sort(function (x, y) { return y.size - x.size; })[0];
    var g = { id: gid, title: main.name.replace(/\.[^.]+$/, ''), created: now, imported: now, updated: now, platform: 'Unbekannt', kind: 'unknown', size: total, format: files.map(function (f) { return RRP.ext(f.name).toUpperCase(); }).filter(function (v, i, a) { return v && a.indexOf(v) === i; }).join(', '), install: 'Import läuft', compat: 'E', runtime: null, fav: false, notes: '', year: '', developer: '', publisher: '', genre: '', cover: null, lastPlayed: null, playCount: 0 };
    await RRP.saveGame(g);
    var done = 0, recs = [];
    try {
      for (var i = 0; i < files.length; i++) {
        var f = files[i];
        step('Kopiere Original ' + (i + 1) + '/' + files.length + ': ' + f.name, done / total);
        var base = done;
        var rec = await RRP.storeFile(gid, 'original', f.name, f, function (n) { step('Kopiere Original ' + (i + 1) + '/' + files.length + ': ' + f.name, (base + n) / total); });
        done += f.size;
        step('Prüfsumme ' + f.name, done / total);
        rec.hash = await RRP.hash(f); await idb.put('files', rec); recs.push(rec);
        L('Original gesichert (schreibgeschützt): ' + rec.name + ' · ' + RRP.fmtSize(rec.size) + ' · ' + rec.hash.algo + ' ' + rec.hash.value.slice(0, 16) + '… · Speicher: ' + (rec.storage === 'opfs' ? 'OPFS' : 'IndexedDB'), 'ok');
      }
    } catch (e) {
      e = e || new Error('Unbekannter Speicherfehler');
      L('Import abgebrochen: ' + e.message, 'error');
      await RRP.deleteGame(gid);
      throw new Error('Import abgebrochen: ' + e.message + (/quota/i.test(e.name + e.message) ? ' – Speicher voll.' : '') + (RRP.opfs.supported ? '' : ' Tipp: Die App über Safari → Teilen → Zum Home-Bildschirm installieren und nicht im privaten Modus nutzen.'));
    }
    g.install = 'Importiert (Original gesichert)';
    g.importLog = log; await RRP.saveGame(g);
    step('Kompatibilitäts-Agent analysiert …', 1);
    var rep = await RRP.Agent.run(gid, { log: L });
    g = RRP.game(gid); g.importLog = log; await RRP.saveGame(g);
    await RRP.log('Importiert: ' + g.title + ' (' + KIND[g.kind] + ', Status ' + g.compat + ')', 'ok', gid);
    return { game: g, report: rep, rejected: rejected };
  };

  /* ================= Kompatibilitäts-Agent ================= */
  var Agent = RRP.Agent = {};
  RRP.STATUS = {
    A: ['A', 'Vollständig lokal spielbar', 'ok', '✓ Spielbar'], B: ['B', 'Teilweise kompatibel', 'warn', 'Läuft mit Fehlern'], C: ['C', 'Kompatibel nach Konfiguration', 'info', 'Einrichtung nötig'],
    D: ['D', 'Technisch nicht unterstützt', 'bad', 'Läuft nicht auf dem iPad'], E: ['E', 'Noch nicht getestet', 'gray', 'Noch nicht ausprobiert']
  };
  // Nachweis-Stufen: getestet > analysiert (aus Bytes gelesen) > dokumentiert (Herstellerangaben/Quellen) > vermutet
  function S0(g) { return RRP.state.reports[g.id] || null; }
  Agent.run = async function (gid, opts) {
    opts = opts || {}; var L = opts.log || function () { };
    var g0 = RRP.game(gid); if (g0 && (g0.kind === 'vm' || g0.builtin)) return S0(g0);
    var g = g0, files = await RRP.files(gid), originals = files.filter(function (f) { return f.role === 'original'; });
    var R = { id: 'r_' + gid, gameId: gid, at: Date.now(), steps: [], evidence: [], tree: [], exes: [], questions: [], profile: null };
    var S = function (n, title, result, level) { R.steps.push({ n: n, title: title, result: result, level: level || 'analysiert' }); };
    var E = function (claim, level, src) { R.evidence.push({ claim: claim, level: level, src: src || null }); };
    var names = [], consoleHit = null, isos = [], zips = [], exeFiles = [], cue = null, an = null, analyzerInputs = [];

    // 1. Dateistruktur
    for (var i = 0; i < originals.length; i++) {
      var f = originals[i], file = await RRP.readFile(f), e = RRP.ext(f.name), head = await rb(file, 0, Math.min(file.size, 512));
      names.push(f.name);
      if (CONSOLE[e]) {
        var c = Object.assign({ ext: e, file: f.name }, CONSOLE[e]);
        if (e === 'nes' && !(head[0] === 0x4e && head[1] === 0x45 && head[2] === 0x53 && head[3] === 0x1a)) E(f.name + ': Endung .nes, aber kein iNES-Kopf – Datei evtl. beschädigt', 'analysiert');
        if (e === 'nes' && head[0] === 0x4e) E(f.name + ': iNES-Kopf (PRG ' + head[4] * 16 + ' KB, CHR ' + head[5] * 8 + ' KB, Mapper ' + ((head[6] >> 4) | (head[7] & 0xf0)) + ')', 'analysiert');
        consoleHit = consoleHit || c;
      } else if (head[0] === 0x50 && head[1] === 0x4b && head[2] === 3) zips.push({ rec: f, file: file });
      else if (['iso', 'img', 'bin', 'mdf'].indexOf(e) >= 0) isos.push({ rec: f, file: file });
      else if (e === 'cue') cue = new TextDecoder('latin1').decode(await rb(file, 0, Math.min(file.size, 65536)));
      else if (head[0] === 0x4d && head[1] === 0x5a) exeFiles.push({ name: f.name, size: f.size, src: 'direkt', file: file });
      else if (e === 'com') exeFiles.push({ name: f.name, size: f.size, src: 'direkt', file: file, com: true });
      else if (MODERN.test(f.name)) E(f.name + ': Format moderner Konsolen – nicht unterstützt', 'analysiert');
      if (['exe', 'dll', 'ini', 'cfg', 'txt', 'bat', 'cue', 'com'].indexOf(e) >= 0 && f.size < 64 * 1024 * 1024) analyzerInputs.push(new File([file], f.name));
    }
    for (var z = 0; z < zips.length; z++) {
      try {
        var ents = await Zip.list(zips[z].file), bad = ents.filter(function (x) { return !x.safe; });
        if (bad.length) E(zips[z].rec.name + ': ' + bad.length + ' unsichere Pfade im Archiv (absolut oder „..“) – werden ignoriert', 'analysiert');
        ents.forEach(function (x) { if (x.safe && !x.dir) R.tree.push({ path: zips[z].rec.name + '/' + x.safe, size: x.usz, zip: z }); });
        var romIn = ents.filter(function (x) { return CONSOLE[RRP.ext(x.name)]; });
        if (romIn.length && !consoleHit) consoleHit = Object.assign({ ext: RRP.ext(romIn[0].name), file: zips[z].rec.name + '/' + romIn[0].name, zipped: true }, CONSOLE[RRP.ext(romIn[0].name)]);
        ents.filter(function (x) { return x.safe && /\.(exe|com|bat)$/i.test(x.name); }).forEach(function (x) { exeFiles.push({ name: x.safe, size: x.usz, src: 'zip', zip: zips[z], entry: x, com: /\.com$/i.test(x.name), bat: /\.bat$/i.test(x.name) }); });
        var enc = ents.filter(function (x) { return x.enc; }).length; if (enc) E(zips[z].rec.name + ': ' + enc + ' verschlüsselte Einträge – nicht lesbar', 'analysiert');
        L('ZIP gelesen: ' + zips[z].rec.name + ' (' + ents.length + ' Einträge)');
      } catch (err) { E(zips[z].rec.name + ': ' + err.message, 'analysiert'); }
    }
    var isoInfo = null;
    for (var s = 0; s < isos.length; s++) {
      var iso = await Iso.open(isos[s].file);
      if (!iso) { E(isos[s].rec.name + ': kein ISO-9660-Dateisystem (Audio-CD, HFS, UDF oder unbekannt)', 'analysiert'); continue; }
      isoInfo = iso; var tree = await Iso.walk(iso, 6000);
      iso.entries = tree.length;
      tree.forEach(function (x) { if (!x.dir) R.tree.push({ path: x.path, size: x.size, iso: s }); });
      tree.filter(function (x) { return !x.dir && /\.(exe|com|bat)$/i.test(x.name); }).forEach(function (x) { exeFiles.push({ name: x.path, size: x.size, src: 'iso', iso: iso, entry: x, com: /\.com$/i.test(x.name), bat: /\.bat$/i.test(x.name) }); });
      E(isos[s].rec.name + ': ISO-9660-Volume „' + iso.volume + '“, ' + tree.length + ' Einträge, ' + RRP.fmtSize(iso.blocks * 2048) + ' Daten' + (iso.sec === 2352 ? ' (Raw-Sektoren 2352 B)' : ''), 'analysiert');
      L('CD-Image gelesen: ' + iso.volume + ' (' + tree.length + ' Einträge)');
    }
    if (cue) { var tracks = (cue.match(/TRACK\s+\d+\s+AUDIO/gi) || []).length; if (tracks) E('CUE-Sheet: ' + tracks + ' Audio-Spur(en) – CD-Audio vorhanden', 'analysiert'); R.cdAudio = tracks; }
    S(1, 'Dateistruktur analysieren', originals.length + ' Originaldatei(en), ' + R.tree.length + ' Einträge in Archiven/Images', 'analysiert');

    // 2.–6. Plattform & Abhängigkeiten über den Byte-Analyzer (führt nichts aus)
    var mainExe = exeFiles.filter(function (x) { return !x.bat && !/setup|install|uninst|unins|dxsetup|autorun|readme|regsvr|_isdel|isuninst/i.test(x.name.split('/').pop()) && x.size < 48 * 1024 * 1024; })
      .sort(function (x, y) { return y.size - x.size; });
    R.exes = exeFiles.map(function (x) { return { name: x.name, size: x.size, src: x.src }; }).slice(0, 80);
    for (var k = 0; k < Math.min(2, mainExe.length); k++) {
      var m = mainExe[k];
      try {
        var bytes = m.file ? null : m.src === 'zip' ? await Zip.extract(m.zip.file, m.entry) : await Iso.read(m.iso, m.entry.lba, m.entry.size);
        if (bytes) analyzerInputs.push(new File([bytes], m.name.split('/').pop()));
        L('Hauptprogramm-Kandidat untersucht (nur gelesen): ' + m.name);
      } catch (err) { E(m.name + ': konnte nicht gelesen werden (' + err.message + ')', 'analysiert'); }
    }
    if (global.RRAnalyzer && analyzerInputs.length) { try { an = await RRAnalyzer.analyze(analyzerInputs); } catch (err) { E('Byte-Analyzer: ' + err.message, 'analysiert'); } }
    if (an) (an.evidence || []).forEach(function (x) { E(x.claim, x.level); });

    var platform = 'Unbekannt', kind = 'unknown';
    if (consoleHit) { platform = consoleHit.label; kind = 'retro'; }
    else if (an && an.platform && an.platform !== 'Unbekannt') { platform = an.platform; kind = /^DOS/.test(an.platform) ? 'dos' : 'pc'; }
    else if (exeFiles.some(function (x) { return x.com; }) && !exeFiles.some(function (x) { return !x.com && !x.bat; })) { platform = 'DOS'; kind = 'dos'; }
    else if (isoInfo && R.tree.some(function (x) { return /AUTORUN\.INF$/i.test(x.path); })) { platform = 'Windows (Installations-CD)'; kind = 'pc'; }
    else if (originals.some(function (f) { return MODERN.test(f.name); }) && !isoInfo) { platform = 'Moderne Konsole'; kind = 'modern'; }
    S(2, 'Plattform identifizieren', platform + ' → ' + KIND[kind], consoleHit || an ? 'analysiert' : 'vermutet');

    // Titel & Familie
    var titleGuess = (an && (an.ident.ProductName || an.ident.FileDescription)) || (isoInfo && isoInfo.volume) || g.title;
    var fam = RRP.matchFamily(titleGuess) || RRP.matchFamily(g.title) || RRP.matchFamily(R.tree.map(function (x) { return x.path; }).join(' '));
    if (fam) { R.family = fam.id; R.questions.push({ id: 'title', text: 'Spielefamilie „' + fam.id + '“ erkannt. Welcher Titel genau?', options: fam.titles.map(function (t) { return t.t; }) }); }
    if (!g.titleConfirmed) g.title = String(titleGuess).replace(/_/g, ' ').trim().slice(0, 80) || g.title;

    // 3. Systemanforderungen, 4. Grafik, 5. Sound, 6. Eingabe
    var gfx = an ? an.graphics : [], aud = an ? an.audio : [], inp = an ? an.input : [];
    S(3, 'Systemanforderungen bestimmen', kind === 'retro' ? 'Konsole: ' + platform + (consoleHit.bios ? ' – BIOS nötig: ' + consoleHit.bios : ' – kein BIOS nötig') : (an && an.arch ? an.arch : 'aus Dateien nicht ablesbar') + (an && an.runtime.length ? ' · ' + an.runtime.join(', ') : ''), an || consoleHit ? 'analysiert' : 'vermutet');
    S(4, 'Grafikabhängigkeiten erkennen', kind === 'retro' ? 'Konsolen-Videochip (emuliert im Core)' : gfx.length ? gfx.join(', ') : kind === 'dos' ? 'DOS-Grafik (VGA/SVGA, emuliert durch DOSBox)' : 'keine Grafik-Importe gefunden', gfx.length ? 'analysiert' : 'vermutet');
    S(5, 'Soundabhängigkeiten erkennen', kind === 'retro' ? 'Konsolen-Soundchip (emuliert)' : aud.length ? aud.join(', ') : kind === 'dos' ? 'Sound Blaster/AdLib/PC-Speaker (DOSBox emuliert)' : 'nicht erkannt', aud.length ? 'analysiert' : 'vermutet');
    S(6, 'Eingabemöglichkeiten bestimmen', kind === 'retro' ? 'Gamepad → virtuelles Touch-Gamepad oder Bluetooth-Controller' : inp.length ? inp.join(', ') + ' → Touch-Layout nötig' : kind === 'dos' ? 'Tastatur/Maus → Touch-Layout aus dem Controller Studio' : 'Tastatur/Maus (vermutet)', inp.length ? 'analysiert' : 'vermutet');

    // 7. Laufzeit wählen
    var runtime = null, why = '';
    if (kind === 'retro') { runtime = 'emulatorjs:' + consoleHit.core; why = 'EmulatorJS 4.2.3, Core „' + consoleHit.core + '“ (lokal gebündelt)'; }
    else if (kind === 'dos') { runtime = 'jsdos:dosbox'; why = 'js-dos 8.5.4 mit DOSBox (WebAssembly, lokal gebündelt)'; }
    else if (kind === 'pc') why = 'Keine Windows-Laufzeit für iPad-Safari integriert (siehe Runtime Manager).';
    else why = 'Keine passende Laufzeit.';
    S(7, 'Geeignete Laufzeit auswählen', why, runtime ? 'dokumentiert' : 'analysiert');

    // 8. iPad-Kompatibilität
    var status = 'E', ipad = '';
    if (kind === 'retro') { ipad = 'Laufzeit unterstützt Safari/iPadOS laut Projekt (Safari 17+); auf diesem iPad noch nicht getestet.'; status = consoleHit.bios ? 'C' : 'E'; }
    else if (kind === 'dos') {
      ipad = 'DOSBox-WASM läuft in Safari; Spielgeschwindigkeit hängt vom Titel ab (A12Z: ältere DOS-Spiele meist flüssig, späte SVGA-Titel evtl. langsam).';
      var cands = exeFiles.filter(function (x) { return (x.com || /\.exe$/i.test(x.name) || x.bat) && !/setup|install|uninst/i.test(x.name); });
      if (isoInfo && !zips.length) { status = 'C'; ipad += ' CD-Image: Spiel muss zuerst installiert bzw. Startdatei gewählt werden.'; }
      else if (cands.length > 1) { status = 'C'; R.questions.push({ id: 'start', text: 'Mehrere Startdateien gefunden – welche startet das Spiel?', options: cands.map(function (x) { return x.name; }).slice(0, 20) }); }
      if (!zips.length && !isoInfo && exeFiles.length && originals.length > 1) { status = 'C'; ipad += ' Lose Dateien: werden beim Start zu einem Laufwerk C: zusammengestellt.'; }
    }
    else if (kind === 'pc') { status = 'D'; ipad = 'Windows-x86-Programme laufen nicht direkt in Safari. Es gibt keine integrierte, auf dem iPad getestete Windows-Laufzeit (Details: Runtime Manager).'; }
    else if (kind === 'modern') { status = 'D'; ipad = 'Moderne Konsolen werden nicht emuliert.'; }
    else ipad = 'Plattform unbekannt – bitte Titel/Plattform angeben.';
    if (an && an.protection && an.protection.length) { E('Kopierschutz erkannt: ' + an.protection.join(', ') + ' – wird nicht umgangen', 'analysiert'); if (status !== 'D') status = 'B'; }
    S(8, 'iPad-Kompatibilität prüfen', ipad, kind === 'pc' || kind === 'modern' ? 'dokumentiert' : 'vermutet');

    // 9. Komponenten
    var comps = [];
    if (runtime) comps.push(runtime.indexOf('emulatorjs') === 0 ? 'EmulatorJS + Core ' + consoleHit.core + ' (~1,1 MB)' : 'js-dos + DOSBox-WASM (~2 MB)');
    if (consoleHit && consoleHit.bios) comps.push('BIOS: ' + consoleHit.bios);
    S(9, 'Benötigte Komponenten ermitteln', comps.length ? comps.join(' · ') : '–', 'dokumentiert');

    // Spezialprofile
    if (fam && fam.id === 'mechwarrior' && (/mech\s*warrior\s*3|mech3|mw3/i.test(titleGuess + ' ' + g.title + ' ' + R.tree.map(function (x) { return x.path; }).join(' ')) || g.profile === 'mw3')) {
      R.profile = 'mw3'; R.mw3 = RRP.MW3.check(R, an, isoInfo); status = 'D'; kind = 'pc';
    }

    // Zugeordneter experimenteller Windows-PC (v86)
    var vmg = g.vmId && RRP.game(g.vmId);
    if (kind === 'pc' && vmg) {
      runtime = 'v86:pc'; status = 'E';
      S(7, 'Laufzeit (zugeordnet)', 'Experimenteller Windows-PC „' + vmg.title + '“ (v86, x86 in WebAssembly). CD wird beim Start eingelegt.', 'nicht getestet');
      if (R.mw3) R.mw3.rows.forEach(function (r) { if (r.k === 'Laufzeitumgebung geprüft') { r.ok = null; r.v = 'Experimenteller Windows-PC „' + vmg.title + '“ zugeordnet – spielbar erst nach Start- und Funktionstest auf dem iPad'; r.level = 'nicht getestet'; } });
      if (R.mw3) { R.mw3.result = 'E'; }
    }
    // 10. Test
    S(10, 'Test durchführen', runtime ? 'Starttest erfolgt beim ersten Spielstart (automatische Bildprüfung) + Funktionstest durch dich. Bis dahin: E/C.' : 'Kein Start möglich – keine Laufzeit.', 'nicht getestet');
    // 11. Bericht
    S(11, 'Bericht erstellen', 'Status ' + status + ' – ' + RRP.STATUS[status][1], 'analysiert');

    R.platform = platform; R.kind = kind; R.runtime = runtime; R.status = status; R.iso = isoInfo ? { volume: isoInfo.volume, publisher: isoInfo.publisher, blocks: isoInfo.blocks, entries: isoInfo.entries } : null;
    R.console = consoleHit; R.space = { originals: originals.reduce(function (a2, f2) { return a2 + f2.size; }, 0), isoData: isoInfo ? isoInfo.blocks * 2048 : null, install: 'Installationsgröße nicht ermittelbar, ohne den Installer auszuführen' };
    R.analyzer = an ? { platform: an.platform, arch: an.arch, graphics: an.graphics, audio: an.audio, input: an.input, protection: an.protection, ident: an.ident, runtime: an.runtime } : null;
    // Startdatei vorschlagen (DOS)
    if (kind === 'dos') { var best = exeFiles.filter(function (x) { return !x.bat && !/setup|install|uninst/i.test(x.name); }).sort(function (x, y) { return y.size - x.size; })[0]; if (best && !g.startFile) g.startFile = best.name; }
    await idb.put('reports', R); RRP.state.reports[gid] = R;
    // Status nicht verschlechtern, wenn bereits echte Tests vorliegen
    var tested = g.test && g.test.functionOk;
    g.platform = platform; g.kind = kind; g.runtime = runtime; g.compat = tested && runtime ? g.compat : status; g.profile = R.profile || g.profile || null;
    if (g.kind === 'retro' && !g.genre) g.genre = '';
    await RRP.saveGame(g);
    L('Kompatibilitätsbericht erstellt: ' + platform + ' · Status ' + g.compat, 'ok');
    return R;
  };

  /* ================= MechWarrior 3 ================= */
  RRP.MW3 = {
    facts: [
      { k: 'Erscheinung', v: 'Juni 1999, Zipper Interactive / MicroProse (Hasbro Interactive)', level: 'dokumentiert' },
      { k: 'Betriebssystem', v: 'Windows 95/98 (32-Bit, Win32)', level: 'dokumentiert' },
      { k: 'Prozessor/RAM', v: 'empfohlen Pentium II 233 MHz, 64 MB RAM, 4×-CD-ROM', level: 'dokumentiert' },
      { k: 'Grafik', v: 'Neue 3D-beschleunigte Engine (Direct3D). Laut Spielerbericht gibt es zusätzlich einen Software-Renderer, der ohne 3D-Karte läuft – damit ist eine reine CPU-Emulation grundsätzlich möglich.', level: 'dokumentiert (Forum)' },
      { k: 'Sound', v: 'Windows-Sound über DirectX (DirectSound vermutet – per Import-Analyse der EXE zu bestätigen)', level: 'vermutet' },
      { k: 'Eingabe', v: 'Tastatur, Maus, Joystick (DirectInput vermutet)', level: 'vermutet' }
    ],
    runtimes: [
      { n: 'Natives Windows / Wine (x86)', ipad: 'Nicht verfügbar', why: 'iPadOS erlaubt keine fremden x86-Binärprogramme; Wine braucht einen x86- oder ARM-Linux/macOS-Host.' },
      { n: 'v86 (x86-Emulator in WebAssembly) + Windows 98', ipad: 'Integriert (experimentell)', why: 'Kein 3D, aber MW3 hat einen Software-Renderer. Läuft lokal in dieser App (PC Gaming → Windows-PC). Eigene Windows-98-CD nötig. Ob die Rechenleistung des A12Z reicht, zeigt erst der Test (MIPS-Anzeige im Spiel).' },
      { n: 'js-dos / DOSBox-X (Win 9x)', ipad: 'Experimentell, nicht integriert', why: 'DOSBox-X kann Windows 9x mit 3dfx-Voodoo-Emulation; im Browser ohne JIT. Erreichbare CPU-Leistung auf dem A12Z liegt nach Einschätzung weit unter Pentium II 233 – nicht gemessen. Eigenes Windows-98-Image nötig.' },
      { n: 'Boxedwine (Wine in WebAssembly)', ipad: 'Experimentell, nicht integriert', why: 'Läuft im Browser, Direct3D experimentell; der Web-Build ist laut Projekt ohne JIT langsam. Nicht auf dem iPad getestet.' },
      { n: 'Cloud-/PC-Streaming', ipad: 'Ausgeschlossen', why: 'Laut Vorgabe nicht erlaubt.' }
    ],
    check: function (R, an, iso) {
      var tree = R.tree.map(function (x) { return x.path.toUpperCase(); });
      var has = function (rx) { return tree.some(function (p) { return rx.test(p); }); };
      var rows = [];
      rows.push({ k: 'Originaldateien erkannt', ok: tree.length > 0, v: iso ? 'CD-Image „' + iso.volume + '“ mit ' + tree.length + ' Dateien' : tree.length ? tree.length + ' Dateien in Archiv' : 'nur Einzeldateien', level: 'analysiert' });
      rows.push({ k: 'Installationsdateien erkannt', ok: has(/(^|\/)(SETUP|INSTALL)\.EXE$/) || has(/AUTORUN\.INF$/), v: [has(/(^|\/)SETUP\.EXE$/) ? 'SETUP.EXE' : '', has(/AUTORUN\.INF$/) ? 'AUTORUN.INF' : '', has(/\.CAB$/) ? 'CAB-Archive' : '', has(/DXSETUP|DIRECTX/) ? 'DirectX-Installer' : ''].filter(Boolean).join(', ') || 'keine gefunden', level: 'analysiert' });
      var gfx = an && an.graphics.length ? an.graphics.join(', ') : null;
      rows.push({ k: 'Grafiksystem erkannt', ok: !!gfx, v: gfx ? gfx + ' (aus Programm-Importen)' : 'Direct3D (dokumentiert); EXE liegt vermutlich komprimiert im Installer – nicht lesbar ohne Installation', level: gfx ? 'analysiert' : 'dokumentiert' });
      var aud = an && an.audio.length ? an.audio.join(', ') : null;
      rows.push({ k: 'Soundanforderungen erkannt', ok: !!aud, v: aud || 'nicht aus Dateien ablesbar (DirectSound vermutet)', level: aud ? 'analysiert' : 'vermutet' });
      rows.push({ k: 'Kopierschutz', ok: !(an && an.protection.length), v: an && an.protection.length ? an.protection.join(', ') + ' – wird nicht umgangen' : 'keine bekannten Signaturen gefunden', level: 'analysiert' });
      rows.push({ k: 'Laufzeitumgebung geprüft', ok: false, v: 'Noch kein Windows-PC zugeordnet. Möglich: experimenteller Windows-98-PC (v86) mit dem Software-Renderer von MW3 → PC Gaming', level: 'dokumentiert' });
      rows.push({ k: 'Touchsteuerung geprüft', ok: false, v: 'Cockpit-Layout entworfen (Controller Studio). Nicht funktionsfähig, solange keine Laufzeit Eingaben annimmt.', level: 'nicht getestet' });
      rows.push({ k: 'Offlinefähigkeit geprüft', ok: true, v: 'Bibliothek, Bericht und Originalkopie sind offline verfügbar; Spielstart nicht möglich.', level: 'getestet' });
      return { rows: rows, result: 'D', summary: 'MechWarrior 3 ist ein 32-Bit-Windows-Spiel. Eine Laufzeit mit 3D-Beschleunigung gibt es im iPad-Browser nicht, aber das Spiel hat einen Software-Renderer. Weg: experimenteller Windows-98-PC (v86) in dieser App, mit eigener Windows-98-CD. Ohne zugeordneten PC: D. Mit PC: E, bis Start- und Funktionstest auf dem iPad zeigen, ob es flüssig genug läuft.' };
    }
  };
})(window);
