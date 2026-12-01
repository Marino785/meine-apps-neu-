/* RETRO REVIVAL AI – Touch Controller Studio: Steuerungsprofile, Touch-Overlay, Bluetooth-Controller (Gamepad API).
   Eingaben werden als Tastencodes an die Laufzeit gegeben (js-dos: sendKeyEvent). */
(function (global) {
  'use strict';
  var RRP = global.RRP = global.RRP || {};
  var C = RRP.Controls = {};

  // KeyboardEvent.code → js-dos/DOSBox-Tastencode (GLFW-Schema, wie in js-dos verwendet)
  var JSDOS = { Space: 32, Quote: 39, Comma: 44, Minus: 45, Period: 46, Slash: 47, Semicolon: 59, Equal: 61, BracketLeft: 91, Backslash: 92, BracketRight: 93, Backquote: 96,
    Escape: 256, Enter: 257, Tab: 258, Backspace: 259, Insert: 260, Delete: 261, ArrowRight: 262, ArrowLeft: 263, ArrowDown: 264, ArrowUp: 265, PageUp: 266, PageDown: 267, Home: 268, End: 269,
    ShiftLeft: 340, ControlLeft: 341, AltLeft: 342, ShiftRight: 344, ControlRight: 345, AltRight: 346, NumpadEnter: 335 };
  for (var i = 0; i < 10; i++) { JSDOS['Digit' + i] = 48 + i; JSDOS['Numpad' + i] = 320 + i; }
  for (var c = 65; c <= 90; c++) JSDOS['Key' + String.fromCharCode(c)] = c;
  for (var f = 1; f <= 12; f++) JSDOS['F' + f] = 289 + f;
  C.JSDOS = JSDOS;
  C.KEYS = Object.keys(JSDOS).concat(['MouseLeft', 'MouseRight']);
  C.label = function (code) {
    var m = { ArrowUp: '▲', ArrowDown: '▼', ArrowLeft: '◀', ArrowRight: '▶', Space: 'Leer', Enter: 'Enter', Escape: 'Esc', ControlLeft: 'Strg', AltLeft: 'Alt', ShiftLeft: 'Shift', Tab: 'Tab', Backspace: '⌫', MouseLeft: 'Klick L', MouseRight: 'Klick R' };
    return m[code] || code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num');
  };

  // Standard-Gamepad (W3C "standard" mapping) → Taste
  var GP_DEFAULT = { 0: 'Space', 1: 'ControlLeft', 2: 'AltLeft', 3: 'Enter', 4: 'ShiftLeft', 5: 'Tab', 8: 'Escape', 9: 'Enter', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' };
  C.GP_NAMES = { 0: 'A / Kreuz', 1: 'B / Kreis', 2: 'X / Quadrat', 3: 'Y / Dreieck', 4: 'L1', 5: 'R1', 6: 'L2', 7: 'R2', 8: 'Select', 9: 'Start', 12: 'Steuerkreuz ▲', 13: 'Steuerkreuz ▼', 14: 'Steuerkreuz ◀', 15: 'Steuerkreuz ▶' };

  function btn(id, label, key, x, y, s, group) { return { id: id, label: label, key: key, x: x, y: y, s: s || 64, group: group || '' }; }
  C.DEFAULTS = [
    { id: 'p_dos', name: 'DOS Standard', scope: 'dos', builtin: true, gamepad: GP_DEFAULT, buttons: [
      btn('u', '▲', 'ArrowUp', 12, 62), btn('d', '▼', 'ArrowDown', 12, 88), btn('l', '◀', 'ArrowLeft', 4, 75), btn('r', '▶', 'ArrowRight', 20, 75),
      btn('ent', 'Enter', 'Enter', 90, 80, 72), btn('spc', 'Leer', 'Space', 80, 88), btn('ctl', 'Strg', 'ControlLeft', 80, 72), btn('alt', 'Alt', 'AltLeft', 90, 64, 56),
      btn('esc', 'Esc', 'Escape', 4, 8, 52), btn('y', 'Y', 'KeyY', 86, 8, 48), btn('n', 'N', 'KeyN', 93, 8, 48), btn('f1', 'F1', 'F1', 12, 8, 48)] },
    { id: 'p_pc', name: 'Windows-PC (Maus + Tastatur)', scope: 'pc', builtin: true, gamepad: GP_DEFAULT,
      note: 'Bildschirm = Trackpad: Finger ziehen bewegt die Maus, kurz tippen = Linksklick, mit zwei Fingern tippen = Rechtsklick.', buttons: [
      btn('ml', 'Klick L', 'MouseLeft', 6, 86, 70), btn('mr', 'Klick R', 'MouseRight', 15, 90, 56), btn('esc', 'Esc', 'Escape', 4, 8, 52), btn('ent', 'Enter', 'Enter', 94, 86, 64),
      btn('u', '▲', 'ArrowUp', 86, 62, 52), btn('d', '▼', 'ArrowDown', 86, 80, 52), btn('l', '◀', 'ArrowLeft', 79, 71, 52), btn('r', '▶', 'ArrowRight', 93, 71, 52),
      btn('alt', 'Alt', 'AltLeft', 12, 8, 48), btn('ctl', 'Strg', 'ControlLeft', 19, 8, 48), btn('tab', 'Tab', 'Tab', 26, 8, 48), btn('f1', 'F1', 'F1', 33, 8, 48)] },
    { id: 'p_mw3', name: 'MechWarrior 3 – Cockpit (Entwurf)', scope: 'mw3', builtin: true, draft: true, gamepad: GP_DEFAULT,
      note: 'Entwurf. Tastenbelegung sind Platzhalter und müssen nach einem erfolgreichen Laufzeitstart am Spiel geprüft werden. Nicht funktionsfähig, solange MW3 auf dem iPad nicht startet.',
      buttons: [
        btn('thr_up', 'Schub +', 'KeyW', 6, 52, 60, 'Bewegung'), btn('thr_dn', 'Schub −', 'KeyS', 6, 78, 60, 'Bewegung'), btn('turn_l', 'Drehen ◀', 'KeyA', 15, 65, 60, 'Drehung'), btn('turn_r', 'Drehen ▶', 'KeyD', 24, 65, 60, 'Drehung'),
        btn('tor_l', 'Torso ◀', 'ArrowLeft', 66, 70, 56, 'Zielsteuerung'), btn('tor_r', 'Torso ▶', 'ArrowRight', 80, 70, 56, 'Zielsteuerung'), btn('aim_u', 'Ziel ▲', 'ArrowUp', 73, 58, 56, 'Zielsteuerung'), btn('aim_d', 'Ziel ▼', 'ArrowDown', 73, 82, 56, 'Zielsteuerung'),
        btn('fire1', 'Feuer 1', 'Digit1', 90, 50, 64, 'Waffen'), btn('fire2', 'Feuer 2', 'Digit2', 90, 66, 64, 'Waffen'), btn('fire3', 'Feuer 3', 'Digit3', 90, 82, 64, 'Waffen'), btn('tgt', 'Ziel', 'KeyE', 58, 86, 52, 'Zielsteuerung'),
        btn('map', 'Karte', 'KeyM', 50, 8, 52, 'Karte'), btn('menu', 'Menü', 'Escape', 4, 8, 52, 'Menü'), btn('jump', 'Sprung', 'KeyJ', 24, 86, 56, 'Bewegung'), btn('view', 'Ansicht', 'KeyV', 60, 8, 52, 'Status')] }
  ];
  C.ensureDefaults = async function () {
    for (var i = 0; i < C.DEFAULTS.length; i++) {
      var d = C.DEFAULTS[i];
      if (!RRP.state.profiles.some(function (p) { return p.id === d.id; })) { var p = JSON.parse(JSON.stringify(d)); p.created = Date.now(); await RRP.idb.put('profiles', p); RRP.state.profiles.push(p); }
    }
  };
  C.get = function (id) { return RRP.state.profiles.filter(function (p) { return p.id === id; })[0] || null; };
  C.forGame = function (g) {
    if (g && g.controlProfile && C.get(g.controlProfile)) return C.get(g.controlProfile);
    if (g && g.profile === 'mw3') return C.get('p_mw3');
    return C.get('p_dos');
  };
  C.save = async function (p) { p.updated = Date.now(); await RRP.idb.put('profiles', p); var i = RRP.state.profiles.findIndex(function (x) { return x.id === p.id; }); if (i < 0) RRP.state.profiles.push(p); else RRP.state.profiles[i] = p; RRP.changed('profiles'); return p; };
  C.remove = async function (id) { await RRP.idb.del('profiles', id); RRP.state.profiles = RRP.state.profiles.filter(function (p) { return p.id !== id; }); RRP.changed('profiles'); };

  /* Overlay: im Studio verschiebbar (edit), im Spiel aktiv (onKey). Positionen in Prozent der Fläche. */
  C.render = function (host, profile, opts) {
    opts = opts || {}; host.innerHTML = ''; host.classList.add('tc-layer'); if (opts.edit) host.classList.add('edit');
    var held = {};
    (profile.buttons || []).forEach(function (b) {
      var el = document.createElement('button'); el.type = 'button'; el.className = 'tc-btn'; el.textContent = b.label; el.dataset.id = b.id;
      el.style.left = b.x + '%'; el.style.top = b.y + '%'; el.style.width = el.style.height = (b.s || 64) + 'px';
      if (opts.edit) {
        el.title = b.label + ' → ' + b.key;
        el.addEventListener('pointerdown', function (e) {
          e.preventDefault(); el.setPointerCapture(e.pointerId); var r = host.getBoundingClientRect(), moved = false, sx = e.clientX, sy = e.clientY;
          var mv = function (ev) {
            if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 4) moved = true;
            b.x = Math.max(0, Math.min(100, (ev.clientX - r.left) / r.width * 100)); b.y = Math.max(0, Math.min(100, (ev.clientY - r.top) / r.height * 100));
            el.style.left = b.x + '%'; el.style.top = b.y + '%';
          };
          var up = function () { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); b.x = Math.round(b.x * 10) / 10; b.y = Math.round(b.y * 10) / 10; opts.onChange && opts.onChange(b, moved); };
          el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up);
        });
      } else {
        var down = function (e) { e.preventDefault(); if (held[b.id]) return; held[b.id] = true; el.classList.add('on'); opts.onKey && opts.onKey(b.key, true); if (navigator.vibrate) try { navigator.vibrate(8); } catch (x) { } };
        var up2 = function (e) { e.preventDefault(); if (!held[b.id]) return; held[b.id] = false; el.classList.remove('on'); opts.onKey && opts.onKey(b.key, false); };
        el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up2); el.addEventListener('pointercancel', up2); el.addEventListener('pointerleave', up2);
      }
      host.appendChild(el);
    });
  };

  /* Bluetooth-/USB-Controller über die Gamepad API (Safari unterstützt sie). */
  C.gamepadLoop = function (profile, onKey) {
    var prev = {}, raf = 0, map = profile.gamepad || GP_DEFAULT, running = true;
    function tick() {
      if (!running) return;
      var pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (var i = 0; i < pads.length; i++) {
        var p = pads[i]; if (!p) continue;
        p.buttons.forEach(function (b, idx) {
          var k = map[idx]; if (!k) return; var on = b.pressed || b.value > 0.5, id = i + ':' + idx;
          if (on !== !!prev[id]) { prev[id] = on; onKey(k, on); }
        });
        // Linker Stick → Pfeiltasten
        var ax = p.axes || [], dirs = [['ArrowLeft', ax[0] < -0.5], ['ArrowRight', ax[0] > 0.5], ['ArrowUp', ax[1] < -0.5], ['ArrowDown', ax[1] > 0.5]];
        dirs.forEach(function (d) { var id = i + ':ax:' + d[0]; if (d[1] !== !!prev[id]) { prev[id] = d[1]; onKey(d[0], d[1]); } });
      }
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return function stop() { running = false; cancelAnimationFrame(raf); };
  };
})(window);
