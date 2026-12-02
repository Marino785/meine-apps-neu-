/* RETRO REVIVAL AI – Spielstart: lädt das Spiel aus dem lokalen Tresor und startet die passende lokale Laufzeit.
   Starttest: automatisch (erstes nicht-einfarbiges Bild). Funktionstest: Bestätigung durch den Nutzer. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var q = new URLSearchParams(location.search), gid = q.get('id');
  var G = null, R = null, ci = null, dosProps = null, frames = 0, startedAt = 0, stopPad = null, overlayOn = true, paused = false, startOk = false;
  var T = window.RRP_TEST = { events: [] };
  // Manche WebKit-Varianten haben kein MediaRecorder – EmulatorJS bricht sonst beim Start ab (nur Bildschirmaufnahme betroffen)
  if (typeof window.MediaRecorder === 'undefined') { window.MediaRecorder = function () { throw new Error('Bildschirmaufnahme nicht verfügbar'); }; window.MediaRecorder.isTypeSupported = function () { return false; }; }
  function ev(e) { T.events.push(e); }
  function msg(t, s, p) { $('msg').style.display = 'flex'; $('msgT').textContent = t; $('msgS').textContent = s || ''; if (p != null) $('prog').style.width = Math.round(p * 100) + '%'; }
  function fail(t, s) { msg('⚠ ' + t, s || ''); $('prog').style.background = '#ff4d5e'; ev('fail:' + t); record({ startOk: false, error: t + (s ? ' – ' + s : '') }); }
  function hideMsg() { $('msg').style.display = 'none'; }
  $('back').onclick = async function () { await saveDosOnExit(); location.href = './#games'; };
  $('fs').onclick = function () {
    var el = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    var r = el.requestFullscreen || el.webkitRequestFullscreen; if (r) try { r.call(el); } catch (e) { }
  };

  async function record(t) {
    if (!G) return;
    G.test = Object.assign({}, G.test || {}, t, { at: Date.now(), runtime: G.runtime, ua: navigator.userAgent.slice(0, 160) });
    if (t.functionOk === true && G.test.startOk) G.compat = 'A';
    if (t.functionOk === false) G.compat = 'B';
    await RRP.saveGame(G);
    await RRP.log('Test ' + G.title + ': ' + (t.functionOk === true ? 'Funktionstest bestanden → A' : t.functionOk === false ? 'Probleme gemeldet → B' : t.startOk ? 'Start erfolgreich (Bild erkannt)' : 'Start fehlgeschlagen'), t.startOk === false ? 'error' : 'ok', G.id);
  }
  function startDetected(how) {
    if (startOk) return; startOk = true; ev('start-ok'); hideMsg();
    record({ startOk: true, startHow: how, startMs: Date.now() - startedAt });
    if (!(G.test && G.test.functionOk)) setTimeout(function () { $('test').style.display = 'block'; }, 9000);
  }
  $('tOk').onclick = function () { record({ functionOk: true }); $('test').style.display = 'none'; };
  $('tBad').onclick = function () { var n = prompt('Was funktioniert nicht? (optional)') || ''; record({ functionOk: false, problem: n.slice(0, 300) }); $('test').style.display = 'none'; };
  $('tLater').onclick = function () { $('test').style.display = 'none'; };

  setInterval(function () {
    var n = null;
    if (window.EJS_emulator && EJS_emulator.gameManager && EJS_emulator.gameManager.getFrameNum) { try { n = EJS_emulator.gameManager.getFrameNum(); } catch (e) { } }
    else n = frames;
    if (n == null) return;
    var prev = T.lastFrames || 0; T.lastFrames = n; T.fps = Math.max(0, n - prev);
    if (T.fps > 0 && !paused) { T.fpsSum = (T.fpsSum || 0) + T.fps; T.fpsN = (T.fpsN || 0) + 1; }
    $('fps').textContent = (paused ? 'Pause' : T.fps + ' FPS');
    if (n > 30 && !startOk && window.EJS_emulator) startDetected('frames');
  }, 1000);

  /* ---------------- Konsolen: EmulatorJS ---------------- */
  async function startConsole() {
    var rom, sys;
    if (G.builtin) {
      sys = G.builtin.core; msg('Lade ' + G.title + ' …', 'Beim ersten Mal ca. 10 MB, danach offline aus dem Speicher', 0.3);
      try {
        var res = await fetch(G.builtin.url); if (!res.ok) throw new Error('HTTP ' + res.status);
        var zb = await res.blob(); msg('Entpacke ' + G.title + ' …', '', 0.5);
        var ents = await RRP.Zip.list(zb), wad = ents.filter(function (x) { return /\.wad$/i.test(x.name); })[0];
        if (!wad) throw new Error('Keine WAD-Datei im Paket');
        rom = new File([await RRP.Zip.extract(zb, wad)], wad.safe.split('/').pop().toLowerCase());
      }
      catch (e) { return fail('Spiel konnte nicht geladen werden', 'Beim ersten Start wird Internet gebraucht. (' + e.message + ')'); }
    }
    else {
      var files = await RRP.files(G.id), orig = files.filter(function (f) { return f.role === 'original'; }).sort(function (a, b) { return b.size - a.size; });
      var romRec = orig.filter(function (f) { return RRP.CONSOLE[RRP.ext(f.name)]; })[0] || orig[0];
      rom = await RRP.readFile(romRec);
      sys = (R && R.console && R.console.sys) || (RRP.CONSOLE[RRP.ext(rom.name)] || {}).sys;
    }
    if (!sys) return fail('Konsole nicht erkannt', rom && rom.name);
    $('rt').textContent = G.builtin ? 'PrBoom (Doom-Engine) · lokal' : 'EmulatorJS · ' + ((R && R.console && R.console.core) || '');
    window.EJS_player = '#game'; window.EJS_core = sys; window.EJS_pathtodata = 'vendor/emulatorjs/data/';
    window.EJS_gameUrl = G.builtin ? rom : new File([rom], RRP.safeName(rom.name)); window.EJS_gameName = G.title; window.EJS_gameID = G.id;
    window.EJS_language = 'de-GER'; window.EJS_color = '#2de2e6';
    var touchDev = navigator.maxTouchPoints > 0; T.touchDev = touchDev;
    // Touch-Geräte (iPad): Start per Fingertipp – entsperrt den Ton (iOS) und aktiviert das virtuelle Gamepad
    window.EJS_startOnLoaded = !touchDev; window.EJS_volume = 0.6; window.EJS_backgroundColor = '#000';
    window.EJS_defaultOptions = { 'save-state-location': 'browser' };
    window.EJS_onGameStart = function () { ev('ejs-start'); hideMsg(); setTimeout(function () { if (!startOk) startDetected('start'); }, 6000); if (touchDev) [300, 1200].forEach(function (ms) { setTimeout(function () { try { var E = EJS_emulator; E.touch = true; if (E.toggleVirtualGamepad) E.toggleVirtualGamepad(true); else if (E.virtualGamepad) E.virtualGamepad.style.display = ''; ev('vgamepad'); } catch (e) { } }, ms); }); };
    window.EJS_onSaveState = function (d) { storeSave('state', d.state, d.screenshot).then(function () { toast('Spielstand im Tresor gespeichert'); }); };
    window.EJS_onLoadState = function () { loadLatest(); };
    $('save').style.display = $('load').style.display = '';
    $('save').onclick = function () { try { storeSave('state', EJS_emulator.gameManager.getState()).then(function () { toast('Spielstand gespeichert'); }); } catch (e) { toast('Speichern fehlgeschlagen: ' + e.message); } };
    $('load').onclick = loadLatest;
    msg('Starte ' + G.title + ' …', 'Laufzeit wird lokal geladen (offline, sobald im Offline Center geladen)', 0.6);
    var s = document.createElement('script'); s.src = 'vendor/emulatorjs/data/loader.js'; s.onerror = function () { fail('Laufzeit konnte nicht geladen werden', 'Offline? Im Offline Center „Laufzeiten offline verfügbar machen“.'); };
    document.body.appendChild(s);
    setTimeout(function () { hideMsg(); }, touchDev ? 800 : 2500);
    setTimeout(function () { if (!startOk) ev('ejs-no-frames-yet'); }, 30000);
  }
  async function loadLatest() {
    var saves = (await RRP.idb.byGame('saves', G.id)).filter(function (s) { return s.kind === 'state'; }).sort(function (a, b) { return b.t - a.t; });
    if (!saves.length) return toast('Kein Spielstand im Tresor');
    try { EJS_emulator.gameManager.loadState(new Uint8Array(saves[0].data)); toast('Spielstand vom ' + new Date(saves[0].t).toLocaleString('de-DE') + ' geladen'); } catch (e) { toast('Laden fehlgeschlagen: ' + e.message); }
  }
  async function storeSave(kind, data, shot) {
    var u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
    var s = { id: RRP.uid('s'), gameId: G.id, kind: kind, t: Date.now(), size: u8.length, data: u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length), shot: typeof shot === 'string' && shot.length < 400000 ? shot : null, runtime: G.runtime };
    await RRP.idb.put('saves', s); ev('saved:' + kind); return s;
  }
  function toast(t) { var d = document.createElement('div'); d.textContent = t; d.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(24px + env(safe-area-inset-bottom,0px));background:#121622;border:1px solid #2a3142;padding:10px 16px;border-radius:12px;z-index:40'; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 2600); }

  /* ---------------- DOS: js-dos (DOSBox als WebAssembly) ---------------- */
  var DOS_MAX = 700 * 1024 * 1024;
  function is83(p) { return p.split('/').every(function (s) { return /^[A-Za-z0-9_\-~!#$%&'()@^{}]{1,8}(\.[A-Za-z0-9_\-~]{1,3})?$/.test(s); }); }
  async function buildBundle() {
    var files = await RRP.files(G.id), orig = files.filter(function (f) { return f.role === 'original'; }), entries = [], total = 0, cdLine = '';
    for (var i = 0; i < orig.length; i++) {
      var f = orig[i], b = await RRP.readFile(f), e = RRP.ext(f.name);
      msg('Stelle Laufwerk C: zusammen …', f.name, 0.1 + 0.5 * i / orig.length);
      var head = new Uint8Array(await b.slice(0, 4).arrayBuffer());
      if (head[0] === 0x50 && head[1] === 0x4b && head[2] === 3) {
        var list = await RRP.Zip.list(b);
        for (var k = 0; k < list.length; k++) {
          var x = list[k]; if (!x.safe || x.enc) continue;
          if (x.dir) { entries.push({ name: x.safe.replace(/\/?$/, '/'), data: new Uint8Array(0) }); continue; }
          total += x.usz; if (total > DOS_MAX) throw new Error('Spiel zu groß für den Arbeitsspeicher-Start (> 700 MB)');
          entries.push({ name: x.safe, data: await RRP.Zip.extract(b, x) });
        }
      } else {
        total += b.size; if (total > DOS_MAX) throw new Error('Spiel zu groß für den Arbeitsspeicher-Start (> 700 MB)');
        var nm = RRP.safeName(f.name).toUpperCase();
        entries.push({ name: nm, data: new Uint8Array(await b.arrayBuffer()) });
        if (e === 'cue') cdLine = 'imgmount d "' + nm + '" -t iso';
        else if ((e === 'iso' || e === 'img') && !cdLine) cdLine = 'imgmount d "' + nm + '" -t iso';
      }
    }
    var start = G.startFile || '', auto = ['echo off', 'mount c .'];
    if (cdLine) auto.push(cdLine);
    var onCd = R && R.exes && R.exes.some(function (x) { return x.name === start && x.src === 'iso'; });
    auto.push(onCd ? 'd:' : 'c:');
    if (start && is83(start)) {
      var parts = start.split('/'), exe = parts.pop();
      parts.forEach(function (p) { auto.push('cd ' + p); });
      auto.push(/\.bat$/i.test(exe) ? 'call ' + exe : exe);
    } else {
      auto.push('echo.'); auto.push('echo RETRO REVIVAL AI: Startdatei bitte waehlen (dir /w, dann Name eingeben).'); auto.push('dir /w');
    }
    var conf = ['[sdl]', 'autolock=false', 'fullscreen=false', '', '[dosbox]', 'machine=svga_s3', 'memsize=16', '', '[cpu]', 'core=auto', 'cputype=auto', 'cycles=' + (G.dosCycles || 'max'), '',
      '[mixer]', 'rate=44100', 'blocksize=2048', '', '[sblaster]', 'sbtype=sb16', '', '[autoexec]'].concat(auto).join('\n') + '\n';
    entries.push({ name: '.jsdos/', data: new Uint8Array(0) });
    entries.push({ name: '.jsdos/dosbox.conf', data: new TextEncoder().encode(conf) });
    entries.push({ name: '.jsdos/jsdos.json', data: new TextEncoder().encode(JSON.stringify({ version: 'js-dos-v8' })) });
    T.conf = conf;
    return RRP.Zip.build(entries);
  }
  function loadScript(src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('Nicht geladen: ' + src)); }; document.head.appendChild(s); }); }
  function loadCss(href) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); }
  async function startDos() {
    $('rt').textContent = 'js-dos · DOSBox (WASM)';
    var bundle;
    try { bundle = await buildBundle(); } catch (e) { return fail('Spiel konnte nicht vorbereitet werden', e.message); }
    var saves = (await RRP.idb.byGame('saves', G.id)).filter(function (s) { return s.kind === 'dos-fs'; }).sort(function (a, b) { return b.t - a.t; });
    msg('Starte DOSBox …', saves.length ? 'Mit letztem Spielstand vom ' + new Date(saves[0].t).toLocaleString('de-DE') : 'Erster Start', 0.75);
    try { loadCss('vendor/js-dos/js-dos.css'); await loadScript('vendor/js-dos/js-dos.js'); }
    catch (e) { return fail('Laufzeit konnte nicht geladen werden', 'Offline? Im Offline Center die DOS-Laufzeit laden.'); }
    var url = URL.createObjectURL(bundle);
    var opts = { url: url, pathPrefix: new URL('vendor/js-dos/emulators/', location.href).href, autoStart: true, kiosk: true, noCloud: true, backend: 'dosbox', backendLocked: true, workerThread: true,
      mouseCapture: false, theme: 'dark', imageRendering: 'pixelated', renderAspect: '4/3',
      onEvent: function (name, arg) {
        ev('dos:' + name);
        if (name === 'ci-ready') {
          ci = arg; T.ci = ci; hideMsg();
          try { ci.events().onFrame(function (rgb, rgba) { frames++; if (!startOk && frames > 5) { var px = rgb || rgba; if (px && px.length) { var a0 = px[0], same = true; for (var i = 0; i < px.length; i += 97) if (px[i] !== a0) { same = false; break; } if (!same) startDetected('bild'); } } }); } catch (e) { ev('no-onframe'); }
          setTimeout(function () { if (!startOk && frames > 20) startDetected('frames'); }, 6000);
        }
      } };
    if (saves.length) opts.initFs = new Uint8Array(saves[0].data);
    startedAt = Date.now();
    try { dosProps = window.Dos($('game'), opts); T.dos = dosProps; } catch (e) { return fail('DOSBox-Start fehlgeschlagen', e.message); }
    setTimeout(function () { if (!ci) fail('DOSBox reagiert nicht', 'Kein Start nach 45 s.'); }, 45000);
    // Steuerung
    var prof = RRP.Controls.forGame(G);
    var send = function (code, down) { var k = RRP.Controls.JSDOS[code]; if (ci && k) { try { ci.sendKeyEvent(k, down); ev('key:' + code + ':' + (down ? 1 : 0)); } catch (e) { ev('keyerr'); } } };
    T.send = send;
    RRP.Controls.render($('overlay'), prof, { onKey: send });
    stopPad = RRP.Controls.gamepadLoop(prof, send);
    $('tc').style.display = $('kb').style.display = $('pause').style.display = $('save').style.display = '';
    $('tc').onclick = function () { overlayOn = !overlayOn; $('overlay').style.display = overlayOn ? '' : 'none'; $('tc').classList.toggle('on', overlayOn); };
    $('pause').onclick = function () { if (!ci) return; paused = !paused; try { paused ? ci.pause() : ci.resume(); } catch (e) { } $('pause').textContent = paused ? '▶' : '⏸'; };
    $('save').onclick = async function () { var s = await persistDos(); toast(s ? 'Spielstand gespeichert (' + RRP.fmtSize(s.size) + ')' : 'Keine Änderungen zum Speichern'); };
    // Bildschirmtastatur (iPad): verstecktes Eingabefeld → Tastencodes
    var kbd = $('kbd');
    $('kb').onclick = function () { kbd.focus(); };
    kbd.addEventListener('keydown', function (e) { var code = e.code || (e.key === 'Enter' ? 'Enter' : e.key === 'Backspace' ? 'Backspace' : ''); if (!code && e.key && e.key.length === 1) { var ch = e.key.toUpperCase(); code = /[A-Z]/.test(ch) ? 'Key' + ch : /[0-9]/.test(ch) ? 'Digit' + ch : ch === ' ' ? 'Space' : ''; } if (code) { send(code, true); setTimeout(function () { send(code, false); }, 60); e.preventDefault(); } });
    kbd.addEventListener('input', function () { var v = kbd.value; kbd.value = ''; for (var i = 0; i < v.length; i++) { var ch = v[i].toUpperCase(), code = /[A-Z]/.test(ch) ? 'Key' + ch : /[0-9]/.test(ch) ? 'Digit' + ch : ch === ' ' ? 'Space' : ch === '.' ? 'Period' : ''; if (code) { send(code, true); (function (c) { setTimeout(function () { send(c, false); }, 60); })(code); } } });
  }
  async function persistDos() {
    if (!ci || !ci.persist) return null;
    var ch = await ci.persist(true); T.persisted = ch ? ch.length : 0;
    if (!ch || !ch.length) return null;
    var old = (await RRP.idb.byGame('saves', G.id)).filter(function (s) { return s.kind === 'dos-fs'; }).sort(function (a, b) { return b.t - a.t; });
    var s = await storeSave('dos-fs', ch);
    for (var i = 4; i < old.length; i++) await RRP.idb.del('saves', old[i].id); // max. 5 Stände
    return s;
  }

  /* ---------------- Windows-9x-PC: v86 (x86-Emulator in WebAssembly), experimentell ---------------- */
  var emu = null, VMG = null, diskBuf = null, hdd = null, busy = false;
  async function startPC() {
    VMG = G.kind === 'vm' ? G : RRP.game(G.vmId);
    if (!VMG) return fail('Kein PC zugeordnet', 'Im Spiel unter „Kompatibilität“ einen Windows-PC wählen.');
    $('rt').textContent = 'v86 · x86-PC (experimentell)';
    var cfg = VMG.vm, state = null, cd = null;
    try { hdd = await RRP.VM.disk(VMG.id); } catch (e) { return fail('Festplatte fehlt', e.message); }
    try {
      if (G.kind !== 'vm') { var fs = (await RRP.files(G.id)).filter(function (f) { return f.role === 'original' && /\.(iso|img)$/i.test(f.name); }).sort(function (a, b) { return b.size - a.size; }); if (fs[0]) cd = await RRP.readFile(fs[0]); T.cd = fs[0] && fs[0].name; }
      else if (!cfg.installed && cfg.installCd) cd = await RRP.VM.cdFile(cfg.installCd);
      else if (cfg.cd) cd = await RRP.VM.cdFile(cfg.cd);
    } catch (e) { return fail('CD konnte nicht eingelegt werden', e.message); }
    var st = q.get('kalt') ? null : await RRP.VM.loadState(VMG.id);
    msg('Starte PC …', (st ? 'Schnellstart aus gespeichertem Zustand' : cfg.installed ? 'Kaltstart von Festplatte' : 'Start von der Installations-CD') + (cd ? ' · CD: ' + cd.name : ''), 0.7);
    try { if (!window.V86) await loadScript('vendor/v86/libv86.js'); } catch (e) { return fail('PC-Laufzeit nicht geladen', 'Offline? Im Offline Center laden.'); }
    if (st) { try { state = { buffer: await st.arrayBuffer() }; } catch (e) { state = null; } }
    var box = document.createElement('div'); box.id = 'v86s'; box.innerHTML = '<div class="txt"></div><canvas></canvas>'; $('game').appendChild(box);
    var opts = { wasm_path: 'vendor/v86/v86.wasm', memory_size: cfg.memMB * 1024 * 1024, vga_memory_size: cfg.vgaMB * 1024 * 1024, screen_container: box,
      bios: { url: 'vendor/v86/seabios.bin' }, vga_bios: { url: 'vendor/v86/vgabios.bin' }, hda: { buffer: hdd, async: true },
      boot_order: !cfg.installed && cd ? 0x213 : 0x132, autostart: true, disable_mouse: true, acpi: false };
    if (cd) opts.cdrom = { buffer: cd, async: true };
    if (state) opts.initial_state = state;
    startedAt = Date.now();
    try { emu = new V86(opts); T.emu = emu; } catch (e) { return fail('PC-Start fehlgeschlagen', e.message); }
    emu.add_listener('emulator-ready', function () { ev('pc-ready'); hideMsg(); diskBuf = RRP.VM.findDiskBuffer(emu, hdd); T.diskBuf = !!diskBuf; });
    emu.add_listener('emulator-started', function () { ev('pc-started'); });
    // Start erkannt, sobald Bild/Text erscheint
    var cv = box.querySelector('canvas'), tx = box.querySelector('.txt');
    var chk = setInterval(function () {
      if (startOk) return clearInterval(chk);
      if (tx.textContent.replace(/\s/g, '').length > 10) startDetected('text');
      else if (cv.width > 0 && cv.style.display !== 'none') { try { var c2 = document.createElement('canvas'); c2.width = 32; c2.height = 24; var x = c2.getContext('2d'); x.drawImage(cv, 0, 0, 32, 24); var d = x.getImageData(0, 0, 32, 24).data, a = d[0], same = true; for (var i = 0; i < d.length; i += 4) if (Math.abs(d[i] - a) > 8) { same = false; break; } if (!same) startDetected('bild'); } catch (e) { } }
    }, 1000);
    // Leistung: Millionen Instruktionen pro Sekunde (vom Emulator gezählt)
    var lastI = 0, lastT = performance.now();
    setInterval(function () { if (!emu) return; try { var n = emu.get_instruction_counter(), t = performance.now(); if (lastI) { T.mips = Math.round((n - lastI) / (t - lastT) / 1000); $('fps').textContent = (paused ? 'Pause' : T.mips + ' MIPS'); if (T.mips > 0 && !paused) { T.mSum = (T.mSum || 0) + T.mips; T.mN = (T.mN || 0) + 1; } } lastI = n; lastT = t; } catch (e) { } }, 1000);
    // Tastatur & Maus
    var prof = (G.controlProfile && RRP.Controls.get(G.controlProfile)) || (G.profile === 'mw3' ? RRP.Controls.get('p_mw3') : RRP.Controls.get('p_pc')) || RRP.Controls.forGame(G);
    var send = function (code, down) {
      if (!emu) return;
      if (code === 'MouseLeft' || code === 'MouseRight') { mb[code === 'MouseLeft' ? 0 : 2] = down; emu.bus.send('mouse-click', mb.slice()); ev('mouse:' + code + ':' + (down ? 1 : 0)); return; }
      var sc = RRP.VM.scancodes(code, down); if (sc) { emu.keyboard_send_scancodes(sc); ev('sc:' + code + ':' + (down ? 1 : 0)); }
    };
    var mb = [false, false, false]; T.send = send;
    RRP.Controls.render($('overlay'), prof, { onKey: send });
    stopPad = RRP.Controls.gamepadLoop(prof, send);
    // Bildschirm als Trackpad: Finger ziehen = Maus bewegen, kurz tippen = Linksklick, zwei Finger = Rechtsklick
    var pts = {}, moved = false, tStart = 0, sens = 1.6;
    box.addEventListener('pointerdown', function (e) { e.preventDefault(); pts[e.pointerId] = [e.clientX, e.clientY]; moved = false; tStart = Date.now(); box.setPointerCapture(e.pointerId); });
    box.addEventListener('pointermove', function (e) { var p = pts[e.pointerId]; if (!p || !emu) return; var dx = e.clientX - p[0], dy = e.clientY - p[1]; if (Math.abs(dx) + Math.abs(dy) < 1) return; pts[e.pointerId] = [e.clientX, e.clientY]; if (Object.keys(pts).length === 1) { moved = moved || Math.abs(dx) + Math.abs(dy) > 3; emu.bus.send('mouse-delta', [dx * sens, -dy * sens]); } });
    var up = function (e) { var n = Object.keys(pts).length; delete pts[e.pointerId]; if (!emu) return; if (!moved && Date.now() - tStart < 280) { var b = n >= 2 ? 'MouseRight' : 'MouseLeft'; send(b, true); setTimeout(function () { send(b, false); }, 70); } };
    box.addEventListener('pointerup', up); box.addEventListener('pointercancel', function (e) { delete pts[e.pointerId]; });
    // Bedienleiste
    ['tc', 'kb', 'pause', 'save', 'cd'].forEach(function (id) { $(id).style.display = ''; });
    $('save').title = 'PC sichern (Festplatte + Schnellstart-Zustand)';
    $('tc').onclick = function () { overlayOn = !overlayOn; $('overlay').style.display = overlayOn ? '' : 'none'; $('tc').classList.toggle('on', overlayOn); };
    $('pause').onclick = function () { if (!emu) return; paused = !paused; paused ? emu.stop() : emu.run(); $('pause').textContent = paused ? '▶' : '⏸'; };
    $('save').onclick = async function () { var r = await savePC(); if (r) toast('Gesichert: ' + RRP.fmtSize(r.bytes) + ' Festplatte, Zustand ' + RRP.fmtSize(r.state)); };
    $('cd').onclick = async function () {
      var m = $('cdm'); if (m.style.display === 'block') { m.style.display = 'none'; return; }
      var ch = await RRP.VM.cdChoices();
      m.innerHTML = '<b>CD einlegen</b>' + ch.map(function (c, i) { return '<button class="pb" data-i="' + i + '">' + c.label.replace(/</g, '&lt;') + '</button>'; }).join('') + '<button class="pb" data-i="-1">⏏ Auswerfen</button>';
      m.style.display = 'block';
      m.onclick = async function (e) {
        var b = e.target.closest('[data-i]'); if (!b) return; m.style.display = 'none'; var i = +b.dataset.i;
        try { if (i < 0) { emu.eject_cdrom(); toast('CD ausgeworfen'); } else { var f = await RRP.VM.cdFile(ch[i]); await emu.set_cdrom({ buffer: f, async: true }); toast('Eingelegt: ' + f.name); if (G.kind === 'vm') { VMG.vm.cd = ch[i]; await RRP.saveGame(VMG); } } } catch (err) { toast('CD-Fehler: ' + err.message); }
      };
    };
    var kbd = $('kbd'); $('kb').onclick = function () { kbd.focus(); };
    kbd.addEventListener('keydown', function (e) { if (e.code && RRP.VM.scancodes(e.code, true)) { send(e.code, true); setTimeout(function () { send(e.code, false); }, 60); e.preventDefault(); } });
    kbd.addEventListener('input', function () { var v = kbd.value; kbd.value = ''; for (var i = 0; i < v.length; i++) { var ch = v[i].toUpperCase(), code = /[A-Z]/.test(ch) ? 'Key' + ch : /[0-9]/.test(ch) ? 'Digit' + ch : ch === ' ' ? 'Space' : ch === '.' ? 'Period' : ch === '-' ? 'Minus' : ''; if (code) { send(code, true); (function (c) { setTimeout(function () { send(c, false); }, 60); })(code); } } });
    // Automatisch sichern, wenn viele geänderte Blöcke im Speicher liegen (z. B. während der Windows-Installation)
    setInterval(function () { if (diskBuf && !busy && diskBuf.block_cache_is_write.size > 400000) savePC().then(function (r) { if (r) toast('Automatisch gesichert (' + RRP.fmtSize(r.bytes) + ')'); }); }, 15000);
  }
  async function savePC() {
    if (!emu || busy) return null; busy = true; var wasPaused = paused;
    try {
      if (!diskBuf) diskBuf = RRP.VM.findDiskBuffer(emu, hdd);
      if (!wasPaused) emu.stop();
      await new Promise(function (r) { setTimeout(r, 50); });
      var f = await RRP.VM.flush(VMG.id, diskBuf); hdd = diskBuf.file;
      var st = await emu.save_state(); await RRP.VM.saveState(VMG.id, st);
      if (!VMG.vm.installed && f.bytes > 50 * 1024 * 1024) { VMG.vm.installed = true; VMG.install = 'Windows (vermutlich) installiert – Start von Festplatte'; }
      VMG.vm.savedAt = Date.now(); await RRP.saveGame(VMG);
      T.saved = { bytes: f.bytes, blocks: f.blocks, state: st.byteLength };
      return T.saved;
    } catch (e) { toast('Sichern fehlgeschlagen: ' + e.message); ev('savefail:' + e.message); return null; }
    finally { if (!wasPaused && emu) emu.run(); busy = false; }
  }
  async function savePerf() { if (G && (T.fpsN || T.mN)) { G.perf = T.mN ? { mips: Math.round(T.mSum / T.mN), samples: T.mN, at: Date.now() } : { fps: Math.round(T.fpsSum / T.fpsN), samples: T.fpsN, at: Date.now() }; try { await RRP.saveGame(G); } catch (e) { } } }
  async function saveDosOnExit() { await savePerf(); try { if (ci) await persistDos(); if (emu) { msg('Sichere PC …', 'Festplatte und Zustand werden gespeichert', 0.9); await savePC(); } } catch (e) { } if (stopPad) stopPad(); }
  window.addEventListener('pagehide', function () { savePerf(); if (ci) persistDos(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && ci) persistDos(); });

  /* ---------------- Start ---------------- */
  (async function main() {
    if (!gid) return fail('Kein Spiel gewählt');
    msg('Öffne lokalen Spiele-Tresor …', '', 0.05);
    await RRP.init();
    G = RRP.game(gid); R = RRP.state.reports[gid];
    if (!G) return fail('Spiel nicht in der Bibliothek', gid);
    document.title = G.title + ' – RETRO REVIVAL AI'; $('title').textContent = G.title;
    if (!G.runtime) return fail('Keine lokale Laufzeit für dieses Spiel', (R && R.steps && R.steps[7] ? R.steps[7].result : 'Siehe Kompatibilitätsbericht'));
    G.lastPlayed = Date.now(); G.playCount = (G.playCount || 0) + 1; await RRP.saveGame(G);
    startedAt = Date.now();
    if (G.runtime.indexOf('emulatorjs') === 0) startConsole().catch(function (e) { fail('Start fehlgeschlagen', e.message); });
    else if (G.runtime.indexOf('v86') === 0) startPC().catch(function (e) { fail('Start fehlgeschlagen', e.message); });
    else if (G.runtime.indexOf('jsdos') === 0) startDos().catch(function (e) { fail('Start fehlgeschlagen', e.message); });
    else fail('Unbekannte Laufzeit', G.runtime);
  })();
})();
