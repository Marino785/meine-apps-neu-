/* RETRO REVIVAL AI – Windows-9x-PC (experimentell): vollständiger x86-PC in WebAssembly (v86), lokal auf dem iPad.
   - Festplatte als Datei im Tresor (OPFS), wird beim Spielen nur blockweise gelesen.
   - Geänderte Blöcke liegen im Arbeitsspeicher und werden beim Sichern in die Festplattendatei geschrieben.
   - Windows-Installations-CD und Spiele-CDs kommen aus der eigenen Bibliothek (eigene Lizenzen nötig).
   Status: experimentell. Ob ein Spiel spielbar ist, entscheidet erst der Test auf dem Gerät. */
(function (global) {
  'use strict';
  var RRP = global.RRP, VM = RRP.VM = {};
  VM.DIR = function (id) { return ['games', id, 'vm']; };
  VM.list = function () { return RRP.state.games.filter(function (g) { return g.kind === 'vm'; }); };

  // Leere Festplatte anlegen (Datei voller Nullen in OPFS, ohne große Speicherkopie)
  var TRUNC_SRC = "onmessage=async e=>{const m=e.data;try{let d=await navigator.storage.getDirectory();for(const p of m.dir)d=await d.getDirectoryHandle(p,{create:true});" +
    "const fh=await d.getFileHandle(m.name,{create:true});const h=await fh.createSyncAccessHandle();" +
    "if(m.size!=null){h.truncate(m.size)}if(m.blocks){for(const b of m.blocks)h.write(b[1],{at:b[0]})}h.flush();h.close();postMessage({done:1})}catch(err){postMessage({err:String(err&&err.message||err)})}}";
  function worker(msg) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(new Blob([TRUNC_SRC], { type: 'text/javascript' })), w = new Worker(url);
      w.onmessage = function (e) { w.terminate(); URL.revokeObjectURL(url); e.data.err ? rej(new Error(e.data.err)) : res(); };
      w.onerror = function (e) { w.terminate(); URL.revokeObjectURL(url); rej(new Error(e.message || 'Worker-Fehler')); };
      w.postMessage(msg);
    });
  }
  VM.createDisk = async function (id, sizeBytes) {
    var dir = await RRP.opfs.dir(VM.DIR(id), true), fh = await dir.getFileHandle('hdd.img', { create: true });
    if (typeof fh.createWritable === 'function') { var w = await fh.createWritable(); await w.truncate(sizeBytes); await w.close(); }
    else await worker({ dir: VM.DIR(id), name: 'hdd.img', size: sizeBytes });
  };
  VM.disk = function (id) { return RRP.opfs.read(VM.DIR(id), 'hdd.img'); };
  // Geänderte 256-Byte-Blöcke zusammenfassen und in die Festplattendatei schreiben
  VM.writeBlocks = async function (id, blocks) {
    if (!blocks.length) return 0;
    blocks.sort(function (a, b) { return a[0] - b[0]; });
    var runs = [], cur = null;
    blocks.forEach(function (b) {
      var off = b[0] * 256;
      if (cur && cur.end === off && cur.parts.length < 4096) { cur.parts.push(b[1]); cur.end += b[1].length; }
      else { cur = { start: off, end: off + b[1].length, parts: [b[1]] }; runs.push(cur); }
    });
    var merged = runs.map(function (r) { var u = new Uint8Array(r.end - r.start), o = 0; r.parts.forEach(function (p) { u.set(p, o); o += p.length; }); return [r.start, u]; });
    var dir = await RRP.opfs.dir(VM.DIR(id), true), fh = await dir.getFileHandle('hdd.img', { create: false });
    if (typeof fh.createWritable === 'function') {
      var w = await fh.createWritable({ keepExistingData: true });
      for (var i = 0; i < merged.length; i++) await w.write({ type: 'write', position: merged[i][0], data: merged[i][1] });
      await w.close();
    } else await worker({ dir: VM.DIR(id), name: 'hdd.img', blocks: merged });
    return merged.reduce(function (a, m) { return a + m[1].length; }, 0);
  };
  VM.saveState = async function (id, buf) { await RRP.opfs.write(VM.DIR(id), 'state.bin', new Blob([buf])); };
  VM.loadState = async function (id) { try { return await RRP.opfs.read(VM.DIR(id), 'state.bin'); } catch (e) { return null; } };
  VM.dropState = async function (id) { try { var d = await RRP.opfs.dir(VM.DIR(id), false); await d.removeEntry('state.bin'); } catch (e) { } };

  /* PC anlegen: name, sizeMB, installCdGameId (Spiel-/System-Eintrag mit Windows-CD) oder importiertes Festplatten-Image */
  VM.create = async function (o) {
    if (!RRP.opfs.supported) throw new Error('Dieser Browser bietet kein OPFS – große Festplatten sind nur damit möglich.');
    var size = Math.max(64, Math.min(4096, +o.sizeMB || 1024)) * 1024 * 1024;
    var chk = await RRP.storage.check(o.diskFile ? o.diskFile.size : size);
    if (!chk.ok) throw new Error('Nicht genug Speicher für die Festplatte (' + RRP.fmtSize(size) + ').');
    var id = RRP.uid('vm');
    var g = { id: id, kind: 'vm', title: o.name || 'Windows-98-PC', platform: 'x86-PC (v86, experimentell)', created: Date.now(), imported: Date.now(), updated: Date.now(), size: 0, format: 'HDD-Image', install: 'Festplatte leer – Windows installieren', compat: 'E', runtime: 'v86:pc', fav: false, notes: '', year: '', developer: '', publisher: '', genre: '', cover: null, lastPlayed: null, playCount: 0,
      vm: { memMB: +o.memMB || 128, vgaMB: 8, diskBytes: size, installCd: o.installCd || null, os: o.os || 'Windows 98 SE', installed: false } };
    if (o.diskFile) {
      await RRP.opfs.write(VM.DIR(id), 'hdd.img', o.diskFile, o.onProg); g.vm.diskBytes = o.diskFile.size; g.install = 'Festplatten-Image importiert'; g.vm.installed = true;
    } else await VM.createDisk(id, size);
    g.size = g.vm.diskBytes;
    await RRP.saveGame(g);
    await RRP.log('PC angelegt: ' + g.title + ' · Festplatte ' + RRP.fmtSize(g.vm.diskBytes) + ' · RAM ' + g.vm.memMB + ' MB', 'ok', id);
    return g;
  };
  VM.remove = async function (id) { await RRP.deleteGame(id); };

  /* Alle CD-Images der Bibliothek, die als virtuelle CD in Frage kommen */
  VM.cdChoices = async function () {
    var out = [];
    for (var i = 0; i < RRP.state.games.length; i++) {
      var g = RRP.state.games[i]; if (g.kind === 'vm') continue;
      var fs = await RRP.files(g.id);
      fs.filter(function (f) { return f.role === 'original' && /\.(iso|img|bin)$/i.test(f.name) && f.size > 1024 * 1024; }).forEach(function (f) { out.push({ gameId: g.id, fileId: f.id, label: g.title + ' – ' + f.name, size: f.size }); });
    }
    return out;
  };
  VM.cdFile = async function (ref) {
    if (!ref) return null; var fs = await RRP.files(ref.gameId), f = fs.filter(function (x) { return x.id === ref.fileId; })[0];
    if (!f) return null; var file = await RRP.readFile(f);
    if (/\.bin$/i.test(f.name) && file.size % 2352 === 0) throw new Error('Raw-BIN (2352 B/Sektor) wird vom PC-Emulator nicht direkt gelesen – bitte als ISO bereitstellen.');
    return file;
  };

  /* Tastatur: KeyboardEvent.code → PC-Scancode (Set 1); [prefixE0, code] */
  var SC = { Escape: 0x01, Minus: 0x0c, Equal: 0x0d, Backspace: 0x0e, Tab: 0x0f, BracketLeft: 0x1a, BracketRight: 0x1b, Enter: 0x1c, ControlLeft: 0x1d, Semicolon: 0x27, Quote: 0x28, Backquote: 0x29,
    ShiftLeft: 0x2a, Backslash: 0x2b, Comma: 0x33, Period: 0x34, Slash: 0x35, ShiftRight: 0x36, AltLeft: 0x38, Space: 0x39, F11: 0x57, F12: 0x58 };
  '1234567890'.split('').forEach(function (d, i) { SC['Digit' + d] = 0x02 + i; });
  'QWERTYUIOP'.split('').forEach(function (c, i) { SC['Key' + c] = 0x10 + i; });
  'ASDFGHJKL'.split('').forEach(function (c, i) { SC['Key' + c] = 0x1e + i; });
  'ZXCVBNM'.split('').forEach(function (c, i) { SC['Key' + c] = 0x2c + i; });
  for (var f = 1; f <= 10; f++) SC['F' + f] = 0x3a + f;
  var EXT = { ArrowUp: 0x48, ArrowDown: 0x50, ArrowLeft: 0x4b, ArrowRight: 0x4d, Home: 0x47, End: 0x4f, PageUp: 0x49, PageDown: 0x51, Insert: 0x52, Delete: 0x53, ControlRight: 0x1d, AltRight: 0x38, NumpadEnter: 0x1c };
  VM.scancodes = function (code, down) {
    if (EXT[code] != null) return [0xe0, EXT[code] | (down ? 0 : 0x80)];
    if (SC[code] != null) return [SC[code] | (down ? 0 : 0x80)];
    return null;
  };

  /* Zugriff auf den Festplattenpuffer des laufenden Emulators (AsyncFileBuffer mit block_cache) */
  VM.findDiskBuffer = function (emu, file) {
    try { var b = emu.v86.cpu.devices.ide.primary.master.buffer; if (b && b.block_cache instanceof Map) return b; } catch (e) { }
    var seen = new Set(), q = [[emu, 0]], n = 0;
    while (q.length) {
      var it = q.shift(), o = it[0];
      if (!o || typeof o !== 'object' || seen.has(o) || it[1] > 12 || ++n > 300000) continue; seen.add(o);
      if (o.block_cache instanceof Map && o.block_cache_is_write instanceof Set && o.file && (o.file === file || o.byteLength === file.size)) return o;
      if (ArrayBuffer.isView(o) || o instanceof ArrayBuffer || o instanceof Map || o instanceof Set) continue;
      var keys; try { keys = Object.keys(o); } catch (e) { continue; }
      for (var i = 0; i < keys.length && i < 5000; i++) { var v; try { v = o[keys[i]]; } catch (e) { continue; } if (v && typeof v === 'object' && !(v instanceof Node) && v !== global) q.push([v, it[1] + 1]); }
    }
    return null;
  };
  /* Geänderte Blöcke sichern und aus dem Arbeitsspeicher entfernen (Emulator muss dabei pausiert sein) */
  VM.flush = async function (id, buf) {
    if (!buf) throw new Error('Festplattenpuffer nicht gefunden');
    var blocks = [];
    buf.block_cache_is_write.forEach(function (idx) { var b = buf.block_cache.get(idx); if (b) blocks.push([idx, b.slice()]); });
    var bytes = await VM.writeBlocks(id, blocks);
    var fresh = await VM.disk(id);
    buf.file = fresh;
    blocks.forEach(function (b) { buf.block_cache.delete(b[0]); buf.block_cache_is_write.delete(b[0]); });
    return { blocks: blocks.length, bytes: bytes };
  };
})(window);
