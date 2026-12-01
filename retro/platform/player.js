/* RETRO REVIVAL AI – Spielstart: lädt das Spiel aus dem lokalen Tresor und startet die passende lokale Laufzeit.
   Starttest: automatisch (erstes nicht-einfarbiges Bild). Funktionstest: Bestätigung durch den Nutzer. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var q = new URLSearchParams(location.search), gid = q.get('id');
  var G = null, R = null, ci = null, dosProps = null, frames = 0, startedAt = 0, stopPad = null, overlayOn = true, paused = false, startOk = false;
  var T = window.RRP_TEST = { events: [] };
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
    var files = await RRP.files(G.id), orig = files.filter(function (f) { return f.role === 'original'; }).sort(function (a, b) { return b.size - a.size; });
    var romRec = orig.filter(function (f) { return RRP.CONSOLE[RRP.ext(f.name)]; })[0] || orig[0];
    var rom = await RRP.readFile(romRec);
    var sys = (R && R.console && R.console.sys) || (RRP.CONSOLE[RRP.ext(rom.name)] || {}).sys;
    if (!sys) return fail('Konsole nicht erkannt', rom.name);
    $('rt').textContent = 'EmulatorJS · ' + ((R && R.console && R.console.core) || '');
    window.EJS_player = '#game'; window.EJS_core = sys; window.EJS_pathtodata = 'vendor/emulatorjs/data/';
    window.EJS_gameUrl = new File([rom], RRP.safeName(rom.name)); window.EJS_gameName = G.title; window.EJS_gameID = G.id;
    window.EJS_language = 'de-GER'; window.EJS_color = '#2de2e6';
    var touchDev = navigator.maxTouchPoints > 0; T.touchDev = touchDev;
    // Touch-Geräte (iPad): Start per Fingertipp – entsperrt den Ton (iOS) und aktiviert das virtuelle Gamepad
    window.EJS_startOnLoaded = !touchDev; window.EJS_volume = 0.6; window.EJS_backgroundColor = '#000';
    window.EJS_defaultOptions = { 'save-state-location': 'browser' };
    window.EJS_onGameStart = function () { ev('ejs-start'); hideMsg(); if (touchDev) [300, 1200].forEach(function (ms) { setTimeout(function () { try { var E = EJS_emulator; E.touch = true; if (E.toggleVirtualGamepad) E.toggleVirtualGamepad(true); else if (E.virtualGamepad) E.virtualGamepad.style.display = ''; ev('vgamepad'); } catch (e) { } }, ms); }); };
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
  async function savePerf() { if (G && T.fpsN) { G.perf = { fps: Math.round(T.fpsSum / T.fpsN), samples: T.fpsN, at: Date.now() }; try { await RRP.saveGame(G); } catch (e) { } } }
  async function saveDosOnExit() { await savePerf(); try { if (ci) await persistDos(); } catch (e) { } if (stopPad) stopPad(); }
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
    else if (G.runtime.indexOf('jsdos') === 0) startDos().catch(function (e) { fail('Start fehlgeschlagen', e.message); });
    else fail('Unbekannte Laufzeit', G.runtime);
  })();
})();
