/* RETRO REVIVAL AI – Plattform-Ansichten: Dashboard-Erweiterung, My Games, Retro Gaming, PC Gaming, CD Import,
   Compatibility Center, Local Runtime Manager, Save Games, Touch Controller Studio, Storage Manager, Offline Center. */
(function (global) {
  'use strict';
  var App = global.App, RRP = global.RRP, esc = App.esc;
  var S = RRP.state, ST = RRP.STATUS;
  var VERSION = '2026-12-02-5';
  RRP.APP_VERSION = VERSION;

  /* ---------- Funktionsstatus (ehrlich, nach Tests gepflegt) ---------- */
  // Spalten: Entwickelt, Implementiert, Automatisch getestet (Chromium, Playwright), Auf iPad getestet, Offline getestet, Nicht unterstützt
  RRP.FEATURES = [
    ['Spiele-Tresor (IndexedDB + OPFS, Original schreibgeschützt)', 1, 1, 1, 0, 1, 0],
    ['Dateiimport (Mehrfachauswahl, ZIP, ISO, BIN/CUE, EXE, ROMs)', 1, 1, 1, 0, 1, 0],
    ['ISO-9660-Verzeichnisbaum (2048 & 2352 B/Sektor)', 1, 1, 1, 0, 1, 0],
    ['7Z/RAR entpacken', 0, 0, 0, 0, 0, 1],
    ['Kompatibilitäts-Agent (11 Schritte, Nachweisstufen)', 1, 1, 1, 0, 1, 0],
    ['MechWarrior-3-Kompatibilitätstest (Bericht)', 1, 1, 1, 0, 1, 0],
    ['DOS-Laufzeit (js-dos 8.5.4 / DOSBox WASM)', 1, 1, 1, 0, 1, 0],
    ['DOS-Spielstände (Dateisystem-Änderungen)', 1, 1, 1, 0, 0, 0],
    ['Freie PC-Spiele sofort spielbar (Freedoom 1 + 2, PrBoom)', 1, 1, 1, 0, 1, 0],
    ['Konsolen (EmulatorJS 4.2.3: NES, SNES, GB/GBC, GBA, Mega Drive, Master System, Game Gear)', 1, 1, 1, 0, 1, 0],
    ['Konsolen-Save-States im Tresor', 1, 1, 1, 0, 0, 0],
    ['Touch-Overlay → Tasteneingabe ins DOS-Spiel', 1, 1, 1, 0, 1, 0],
    ['Bluetooth-Controller (Gamepad API) für DOS', 1, 1, 0, 0, 0, 0],
    ['Windows-95/98-PC (v86, experimentell): Booten, Tastatur, Festplatte sichern, Schnellstart, CD einlegen', 1, 1, 1, 0, 0, 0],
    ['Windows 98 installieren / MechWarrior 3 spielen', 0, 0, 0, 0, 0, 0],
    ['Windows XP / Direct3D-Übersetzung', 0, 0, 0, 0, 0, 1],
    ['Storage Manager (Quote, Persistenz, Integrität, Bereinigung)', 1, 1, 1, 0, 1, 0],
    ['Backup & Wiederherstellung (Metadaten, Spielstände, Profile)', 1, 1, 1, 0, 1, 0],
    ['Offline-Start der App (Service Worker)', 1, 1, 1, 0, 1, 0],
    ['Laufzeiten offline (Cache)', 1, 1, 1, 0, 1, 0]
  ];

  /* ---------- Navigation ---------- */
  var GROUPS = [
    ['Spielen', [['dashboard', '🏠', 'Start'], ['games', '🎮', 'Meine Spiele'], ['import', '＋', 'Spiel hinzufügen']], true],
    ['Mehr', [['pc', '🖥', 'PC-Spiele'], ['emu', '👾', 'Retro-Konsolen'], ['saves', '💾', 'Spielstände'], ['controls', '🕹', 'Touch-Steuerung'], ['compat', '✅', 'Was läuft? (Kompatibilität)'],
      ['runtimes', '⚙', 'Emulatoren'], ['storage', '🗄', 'Speicher & Backup'], ['offline', '📴', 'Offline'], ['einstellungen', '⚙︎', 'Einstellungen']], true],
    ['Spiele selbst bauen', [['devdash', '◈', 'Übersicht'], ['studio', '✦', 'KI-Spielestudio'], ['play', '▶', 'Eigene Spiele spielen'], ['create', '✚', 'Neues Projekt'], ['engine', '🛠', 'Game Engine'], ['asset-studio', '🎨', 'Grafik & Sound'],
      ['library', '▤', 'Vorlagen'], ['projects', '◧', 'Meine Projekte'], ['retro', '🔬', 'Datei-Analyse'], ['assistant', '💬', 'KI-Assistent'], ['agents', '🤖', 'KI-Agenten'], ['legal', '⚖', 'Rechtliches']], false]
  ];
  function patchNav() {
    var nav = App.$('#nav'); if (!nav) return;
    var openDev = GROUPS[2][1].some(function (n) { return n[0] === App.state.view; });
    nav.innerHTML = GROUPS.map(function (g, gi) {
      var items = g[1].map(function (n) { return '<a href="#' + n[0] + '" data-nav="' + n[0] + '"><span class="i">' + n[1] + '</span>' + esc(n[2]) + '</a>'; }).join('');
      return g[2] ? '<div class="grp">' + esc(g[0]) + '</div>' + items : '<details class="navdev"' + (openDev ? ' open' : '') + '><summary class="grp" style="cursor:pointer">' + esc(g[0]) + ' ▾</summary>' + items + '</details>';
    }).join('');
    var tabs = App.$('#tabs');
    if (tabs) tabs.innerHTML = [['dashboard', '🏠', 'Start'], ['games', '🎮', 'Spiele'], ['import', '＋', 'Hinzufügen'], ['__more', '☰', 'Mehr']].map(function (t) {
      return '<a href="' + (t[0] === '__more' ? '#" data-more="1' : '#' + t[0]) + '" data-nav="' + t[0] + '"><span class="i">' + t[1] + '</span>' + t[2] + '</a>';
    }).join('');
    App.refreshChrome && App.refreshChrome();
  }
  // Technische Status-Chips (KI-Schlüssel, Speicherort) nur im Bereich „Spiele selbst bauen“ zeigen
  var origChrome = App.refreshChrome;
  App.refreshChrome = function () {
    origChrome.apply(App, arguments);
    var dev = GROUPS[2][1].some(function (n) { return n[0] === App.state.view; });
    ['#topStatus', '#deskStatus'].forEach(function (id) { var el = App.$(id); if (el) el.style.display = dev ? '' : 'none'; });
  };
  var origBoot = App.boot;
  ['games','emu','pc','import','compat','runtimes','saves','controls','storage','offline'].forEach(function (v) { App.live[v] = true; });
  App.boot = async function () {
    var p = origBoot.call(App); patchNav();
    RRP.on(function (w) { if (w !== 'log' || App.state.view === 'storage') App.soft(); });
    RRP.init();
    await p; patchNav();
  };

  /* ---------- Helfer ---------- */
  function badge(s, tech) { var x = ST[s] || ST.E; return '<span class="st-badge st-' + x[0] + '" title="Status ' + x[0] + ': ' + esc(x[1]) + '">' + (tech ? x[0] + ' · ' + esc(x[1]) : esc(x[3] || x[1])) + '</span>'; }
  RRP.badge = badge;
  function lv(l) { return '<span class="lv ' + esc(String(l || '').replace(/\s+/g, '-')) + '">' + esc(l || '–') + '</span>'; }
  function hdr(t, p, right) { return '<div class="hdr"><div><h1>' + t + '</h1><p>' + p + '</p></div><span class="sp"></span>' + (right || '') + '</div>'; }
  function notReady() { return S.ready ? (S.error ? '<div class="card" style="border-color:rgba(255,77,94,.5)"><b>Lokaler Speicher nicht verfügbar:</b> ' + esc(S.error) + '</div>' : '') : '<div class="empty"><span class="spin"></span> Öffne lokalen Spiele-Tresor …</div>'; }
  function kindIcon(g) { return g.cover ? '' : ({ retro: '👾', dos: '💾', pc: '🖥', vm: '💻', modern: '🎮', ipad: '📱' }[g.kind] || '❔'); }
  function gameCard(g) {
    return '<div class="gcard" tabindex="0" data-act="openGame" data-id="' + g.id + '">' +
      (g.runtime ? '<button class="play" data-act="playGame" data-id="' + g.id + '">▶ ' + (g.kind === 'vm' ? 'Starten' : 'Spielen') + '</button>' : '') +
      '<button class="fav" data-act="favGame" data-id="' + g.id + '" title="Favorit">' + (g.fav ? '★' : '☆') + '</button>' +
      '<div class="art">' + (g.cover ? '<img src="' + esc(g.cover) + '" alt="">' : kindIcon(g)) + '<div class="ttl">' + esc(g.title) + '</div></div>' +
      '<div class="meta">' + badge(g.compat) + '<span class="xs mut">' + esc(g.builtin ? 'PC-Spiel · gratis' : ({ retro: 'Konsole', dos: 'DOS-PC-Spiel', pc: 'Windows-PC-Spiel', vm: 'Windows-PC', modern: 'Konsole' }[g.kind] || g.platform)) + '</span></div></div>';
  }
  function gamesOf(kinds) { return S.games.filter(function (g) { return kinds.indexOf(g.kind) >= 0; }); }
  function download(name, blob) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000); }
  RRP.download = download;

function freeHTML() {
    var fr = S.games.filter(function (g) { return g.builtin; });
    if (!fr.length) return '';
    return '<h2 class="sec">⚡ Sofort spielbar <span class="chip ok" style="vertical-align:middle">gratis</span></h2><p class="sm mut" style="margin:-4px 0 12px">Komplette PC-Spiele, schon in der App. Antippen → „Start“. Beim ersten Mal ca. 10 MB laden, danach auch offline.</p>' +
      '<div class="gcards mb">' + fr.map(gameCard).join('') + '</div>';
  }
  RRP.freeHTML = freeHTML;
  /* ======================= Dashboard (Plattform-Teil vor dem bestehenden Dashboard) ======================= */
  var oldDash = App.views.dashboard;
  App.views.devdash = oldDash; App.live.devdash = true;
  App.views.dashboard = function () {
    var h = '<div class="hero"><h1>Was möchtest du spielen?</h1><p class="mut" style="margin:0">Alles läuft direkt auf deinem iPad – ohne Streaming, auch ohne Internet.</p></div>';
    if (!S.ready) return h + notReady();
    var recent = S.games.filter(function (x) { return x.lastPlayed; }).sort(function (a, b) { return b.lastPlayed - a.lastPlayed; }).slice(0, 6);
    if (recent.length) h += '<h2 class="sec">Weiterspielen</h2><div class="gcards mb">' + recent.map(gameCard).join('') + '</div>';
    h += freeHTML();
    var own = S.games.filter(function (x) { return !x.builtin && x.kind !== 'vm'; }).sort(function (a, b) { return b.imported - a.imported; });
    h += '<h2 class="sec">Deine eigenen Spiele</h2>' + (own.length ? '<div class="gcards mb">' + own.slice(0, 6).map(gameCard).join('') + '</div>' + (own.length > 6 ? '<button class="btn" data-act="go" data-v="games">Alle ' + own.length + ' Spiele</button>' : '') :
      '<div class="card mb"><p style="margin-top:0">Du kannst eigene Spiele hinzufügen: DOS-Spiele, Konsolen-Spiele (ROMs) oder CD-Abbilder (ISO) – aus der Dateien-App.</p><button class="btn pri" data-act="go" data-v="import">＋ Spiel hinzufügen</button></div>');
    return h;
  };
  App.views.dashboardOld = function () {
    var h = '<div class="hero"><div class="row" style="align-items:flex-start;gap:16px;flex-wrap:wrap"><div style="flex:1;min-width:260px"><div class="logo" style="font-size:10px">RETRO REVIVAL AI</div>' +
      '<h1 style="margin-top:8px">Ein iPad. Eine App. Deine Spielebibliothek.</h1><p class="mut">Lokal, offline, ohne Streaming. Spiele laufen nur, wenn eine echte lokale Laufzeit sie startet – alles andere wird ehrlich als nicht unterstützt markiert.</p></div>' +
      '<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn pri" data-act="go" data-v="import">💿 Spiel importieren</button><button class="btn" data-act="go" data-v="games">🎮 Bibliothek</button></div></div></div>';
    if (!S.ready) return h + notReady() + oldDash();
    var g = S.games, recent = g.filter(function (x) { return x.lastPlayed; }).sort(function (a, b) { return b.lastPlayed - a.lastPlayed; }).slice(0, 6);
    var cnt = function (st) { return g.filter(function (x) { return x.compat === st; }).length; };
    h += '<div class="grid g4 mb">' + [['Spiele', g.length, 'games'], ['Lokal spielbar (A)', cnt('A'), 'games'], ['Noch zu testen (C/E)', cnt('C') + cnt('E'), 'compat'], ['Nicht unterstützt (D)', cnt('D'), 'compat']].map(function (s) {
      return '<div class="card li click" data-act="go" data-v="' + s[2] + '"><div><div class="stat">' + s[1] + '</div><div class="mut sm">' + s[0] + '</div></div></div>';
    }).join('') + '</div>';
    h += freeHTML();
    h += '<div class="card mb"><div class="row mb"><h3>Weiterspielen</h3><span class="sp"></span><span class="mut xs" id="dashStore"></span></div>' + (recent.length ? '<div class="gcards">' + recent.map(gameCard).join('') + '</div>' : '<div class="empty">Noch nichts gespielt. <a href="#import">Erstes Spiel importieren</a></div>') + '</div>';
    return h + '<h2 style="margin:22px 0 10px">Spieleentwicklung</h2>' + oldDash();
  };
  var oldDashMount = App.mounts.dashboard;
  App.mounts.devdash = oldDashMount;
  App.mounts.dashboardOld = function (el) {
    oldDashMount && oldDashMount(el);
    RRP.storage.estimate().then(function (e) { var d = App.$('#dashStore'); if (d && e && e.quota) d.textContent = 'Speicher: ' + RRP.fmtSize(e.usage) + ' von ' + RRP.fmtSize(e.quota) + ' belegt'; });
  };

  /* ======================= My Games ======================= */
  var F = { q: '', kind: 'all', st: 'all', sort: 'recent', fav: false };
  App.live.games = true;
  App.views.games = function () {
    var h = hdr('Meine Spiele', 'Alle Spiele auf deinem iPad', '<button class="btn pri" data-act="go" data-v="import">＋ Spiel hinzufügen</button>');
    if (!S.ready || S.error) return h + notReady();
    var list = S.games.filter(function (g) {
      if (F.fav && !g.fav) return false; if (F.kind !== 'all' && g.kind !== F.kind) return false; if (F.st !== 'all' && g.compat !== F.st) return false;
      if (F.q) { var s = (g.title + ' ' + g.platform + ' ' + g.developer + ' ' + g.publisher + ' ' + g.genre + ' ' + g.notes).toLowerCase(); if (s.indexOf(F.q.toLowerCase()) < 0) return false; }
      return true;
    });
    var sorters = { recent: function (a, b) { return (b.lastPlayed || 0) - (a.lastPlayed || 0) || b.imported - a.imported; }, imported: function (a, b) { return b.imported - a.imported; }, title: function (a, b) { return a.title.localeCompare(b.title, 'de'); }, size: function (a, b) { return b.size - a.size; }, status: function (a, b) { return a.compat.localeCompare(b.compat); } };
    list.sort(sorters[F.sort] || sorters.recent);
    h += '<div class="filter-row"><input id="gq" placeholder="Suche (Titel, Plattform, Entwickler, Notizen …)" value="' + esc(F.q) + '" style="flex:1;min-width:220px">' +
      '<select id="gk"><option value="all">Alle Kategorien</option>' + Object.keys(RRP.KIND).map(function (k) { return '<option value="' + k + '"' + (F.kind === k ? ' selected' : '') + '>' + esc(RRP.KIND[k]) + '</option>'; }).join('') + '</select>' +
      '<select id="gs"><option value="all">Alle Status</option>' + Object.keys(ST).map(function (k) { return '<option value="' + k + '"' + (F.st === k ? ' selected' : '') + '>' + k + ' – ' + esc(ST[k][1]) + '</option>'; }).join('') + '</select>' +
      '<select id="gso">' + [['recent', 'Zuletzt gespielt'], ['imported', 'Zuletzt importiert'], ['title', 'Titel A–Z'], ['size', 'Größe'], ['status', 'Status']].map(function (o) { return '<option value="' + o[0] + '"' + (F.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
      '<button class="pill' + (F.fav ? ' on' : '') + '" data-act="favFilter">★ Favoriten</button></div>';
    h += list.length ? '<div class="gcards">' + list.map(gameCard).join('') + '</div>' : '<div class="empty">' + (S.games.length ? 'Keine Treffer für diesen Filter.' : 'Noch keine Spiele. <a href="#import">Jetzt importieren</a>') + '</div>';
    return h;
  };
  App.mounts.games = function (el) {
    var q = App.$('#gq', el); if (q) { q.oninput = function () { F.q = q.value; clearTimeout(q._t); q._t = setTimeout(function () { App.render(); var n = App.$('#gq'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); }; }
    [['#gk', 'kind'], ['#gs', 'st'], ['#gso', 'sort']].forEach(function (p) { var s = App.$(p[0], el); if (s) s.onchange = function () { F[p[1]] = s.value; App.render(); }; });
  };
  App.actions.favFilter = function () { F.fav = !F.fav; App.render(); };
  App.actions.favGame = function (el, e) { e.stopPropagation(); var g = RRP.game(el.dataset.id); if (g) { g.fav = !g.fav; RRP.saveGame(g); } };
  App.actions.playGame = function (el, e) { e && e.stopPropagation(); location.href = 'player.html?id=' + encodeURIComponent(el.dataset.id); };

  /* ---------- Spiel-Detail ---------- */
  App.actions.openGame = function (el, e) { if (e && e.target.closest('.fav,.play')) return; openGame(el.dataset.id, 'info'); };
  function openGame(id, tab) {
    var g = RRP.game(id); if (!g) return;
    var R = S.reports[id];
    var tabs = [['info', 'Übersicht'], ['report', 'Kompatibilität'], ['files', 'Dateien'], ['saves', 'Spielstände'], ['log', 'Importprotokoll']];
    var h = '<div class="row mb" style="align-items:flex-start;gap:14px"><div class="gcard" style="width:120px;flex:none;cursor:default"><div class="art" style="font-size:36px">' + (g.cover ? '<img src="' + esc(g.cover) + '">' : kindIcon(g)) + '</div></div>' +
      '<div class="sp"><h2>' + esc(g.title) + '</h2><div class="mut sm">' + esc(g.platform) + ' · ' + esc(RRP.KIND[g.kind]) + ' · ' + RRP.fmtSize(g.size) + '</div><div style="margin-top:8px">' + badge(g.compat) + '</div>' +
      '<div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap">' + (g.runtime ? '<button class="btn pri" data-act="playGame" data-id="' + g.id + '">▶ Spielen</button>' : '<span class="chip bad">Keine lokale Laufzeit</span>') +
      '<button class="btn sm" data-act="rerunAgent" data-id="' + g.id + '">↻ Erneut prüfen</button><button class="btn sm dng" data-act="delGame" data-id="' + g.id + '">Löschen</button><button class="btn sm gh" data-act="closeModal">Schließen</button></div></div></div>' +
      '<div class="tabs2 mb">' + tabs.map(function (t) { return '<button class="btn sm ' + (t[0] === tab ? 'on' : '') + '" data-act="gameTab" data-id="' + g.id + '" data-t="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div><div id="gtab"></div>';
    App.modal('<div style="max-width:880px">' + h + '</div>', function (box) { renderGameTab(box, g, R, tab); });
  }
  App.actions.gameTab = function (el) { openGame(el.dataset.id, el.dataset.t); };
  App.actions.closeModal = function () { App.closeModal(); };
  function questionsHTML(g, R) {
    if (!R || !R.questions || !R.questions.length) return '';
    return R.questions.map(function (q) {
      var cur = q.id === 'title' ? (g.titleConfirmed ? g.title : '') : g.startFile;
      return '<div class="card mb" style="border-color:rgba(45,226,230,.4)"><b>❓ ' + esc(q.text) + '</b><div class="row mt" style="gap:8px;flex-wrap:wrap"><select data-q="' + q.id + '" style="flex:1;min-width:220px"><option value="">– bitte wählen –</option>' +
        q.options.map(function (o) { return '<option' + (o === cur ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select><button class="btn sm pri" data-act="answerQ" data-id="' + g.id + '" data-q="' + q.id + '">Übernehmen</button></div></div>';
    }).join('');
  }
  function renderGameTab(box, g, R, tab) {
    var t = App.$('#gtab', box), h = '';
    if (tab === 'info') {
      h += questionsHTML(g, R);
      if (g.kind === 'pc') h += '<div class="card mb" style="border-color:rgba(157,78,221,.45)"><b>💻 Im Windows-PC starten (experimentell)</b><div class="row mt" style="gap:8px;flex-wrap:wrap"><select id="vmSel" style="flex:1;min-width:220px"><option value="">– kein PC (Status D) –</option>' + RRP.VM.list().map(function (v) { return '<option value="' + v.id + '"' + (g.vmId === v.id ? ' selected' : '') + '>' + esc(v.title) + '</option>'; }).join('') + '</select><button class="btn sm pri" data-act="assignVm" data-id="' + g.id + '">Zuordnen</button></div><p class="xs mut">' + (RRP.VM.list().length ? 'Die CD dieses Spiels wird beim Start ins virtuelle Laufwerk gelegt.' : 'Zuerst unter PC Gaming einen PC anlegen und Windows installieren.') + '</p></div>';
      h += '<div class="grid g2">' + [['title', 'Titel'], ['year', 'Erscheinungsjahr'], ['developer', 'Entwickler'], ['publisher', 'Publisher'], ['genre', 'Genre']].map(function (f) {
        return '<label class="f">' + f[1] + '<input data-f="' + f[0] + '" value="' + esc(g[f[0]] || '') + '"></label>';
      }).join('') + '<label class="f">Plattform manuell zuordnen<select data-f="manual"><option value="">Automatisch (' + esc(g.platform) + ')</option>' +
        Object.keys(RRP.CONSOLE).filter(function (k, i, a) { return a.map(function (x) { return RRP.CONSOLE[x].sys; }).indexOf(RRP.CONSOLE[k].sys) === i; }).map(function (k) { return '<option value="c:' + k + '"' + (g.manual === 'c:' + k ? ' selected' : '') + '>' + esc(RRP.CONSOLE[k].label) + '</option>'; }).join('') +
        '<option value="dos"' + (g.manual === 'dos' ? ' selected' : '') + '>DOS</option><option value="pc"' + (g.manual === 'pc' ? ' selected' : '') + '>Windows-PC</option></select></label></div>' +
        '<label class="f">Eigene Notizen<textarea data-f="notes" rows="3">' + esc(g.notes || '') + '</textarea></label>' +
        (g.kind === 'dos' ? '<label class="f">DOS-Startdatei (Pfad im Spiel)<input data-f="startFile" value="' + esc(g.startFile || '') + '"></label><label class="f">DOSBox-Zyklen<select data-f="dosCycles">' + ['max', 'auto', '3000', '10000', '25000', '50000'].map(function (c) { return '<option' + ((g.dosCycles || 'max') === c ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></label>' : '') +
        '<label class="f">Steuerungsprofile<select data-f="controlProfile"><option value="">Automatisch</option>' + S.profiles.map(function (p) { return '<option value="' + p.id + '"' + (g.controlProfile === p.id ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</select></label>' +
        '<div class="row mt" style="gap:8px;flex-wrap:wrap"><button class="btn pri" data-act="saveMeta" data-id="' + g.id + '">Speichern</button><label class="btn">🖼 Cover wählen<input type="file" accept="image/*" id="coverIn" hidden></label>' +
        (global.AI && AI.available() ? '<button class="btn" data-act="aiMeta" data-id="' + g.id + '">✦ Metadaten per KI vorschlagen (online)</button>' : '<span class="mut xs">Metadaten-Vorschläge per KI: optional, online, eigener Schlüssel nötig.</span>') + '</div>' +
        '<div class="kv mt"><div>Importiert</div><div>' + App.dt(g.imported) + '</div><div>Zuletzt gespielt</div><div>' + (g.lastPlayed ? App.dt(g.lastPlayed) + ' (' + g.playCount + '×)' : '–') + '</div><div>Format</div><div>' + esc(g.format) + '</div><div>Installationsstatus</div><div>' + esc(g.install) + '</div><div>Laufzeit</div><div>' + esc(g.runtime || '–') + '</div>' +
        '<div>Letzter Test</div><div>' + (g.test ? (g.test.startOk ? '✓ Start (' + esc(g.test.startHow || '') + ')' : '✗ Start: ' + esc(g.test.error || '')) + (g.test.functionOk === true ? ' · ✓ Funktionstest bestanden' : g.test.functionOk === false ? ' · ✗ Probleme: ' + esc(g.test.problem || '') : ' · Funktionstest offen') + ' · ' + App.dt(g.test.at) : 'noch kein Test') + '</div>' +
        '<div>Metadaten-Quelle</div><div>' + esc(g.metaSource || 'manuell / aus Dateien') + '</div>' + (g.vm ? '<div>PC</div><div>' + esc(g.vm.os) + ' · RAM ' + g.vm.memMB + ' MB · Festplatte ' + RRP.fmtSize(g.vm.diskBytes) + ' · ' + (g.vm.savedAt ? 'zuletzt gesichert ' + App.dt(g.vm.savedAt) : 'noch nie gesichert') + (g.perf && g.perf.mips ? ' · Ø ' + g.perf.mips + ' MIPS' : '') + '</div>' : '') + '</div>' + (g.vm ? '<div class="row mt" style="gap:8px;flex-wrap:wrap"><a class="btn" href="player.html?id=' + g.id + '&kalt=1">Kaltstart (ohne Schnellstart)</a><button class="btn" data-act="exportDisk" data-id="' + g.id + '">⬇ Festplatten-Image exportieren</button></div>' : '');
    } else if (tab === 'report') {
      if (!R) h = '<div class="empty">Kein Bericht vorhanden. „Erneut prüfen“ tippen.</div>';
      else {
        h += '<p class="mut sm">Bericht vom ' + App.dt(R.at) + '. Nachweisstufen: ' + lv('getestet') + ' echter Test · ' + lv('analysiert') + ' aus den Bytes gelesen · ' + lv('dokumentiert') + ' Quellen/Herstellerangaben · ' + lv('vermutet') + ' Annahme</p>';
        if (R.mw3) h += mw3HTML(R);
        h += '<div class="tw"><table><tr><th>#</th><th>Schritt</th><th>Ergebnis</th><th>Nachweis</th></tr>' + R.steps.map(function (s) { return '<tr><td>' + s.n + '</td><td>' + esc(s.title) + '</td><td>' + esc(s.result) + '</td><td>' + lv(s.level) + '</td></tr>'; }).join('') + '</table></div>';
        h += '<h3 class="mt">Belege</h3><div class="list">' + (R.evidence.length ? R.evidence.map(function (e) { return '<div class="li"><span class="sm sp">' + esc(e.claim) + '</span>' + lv(e.level) + '</div>'; }).join('') : '<div class="empty">Keine.</div>') + '</div>';
        h += '<h3 class="mt">Speicherbedarf</h3><div class="kv"><div>Originale</div><div>' + RRP.fmtSize(R.space.originals) + '</div><div>CD-Daten (ISO)</div><div>' + (R.space.isoData ? RRP.fmtSize(R.space.isoData) : '–') + '</div><div>Installation</div><div>' + esc(R.space.install) + '</div></div>';
        if (R.exes && R.exes.length) h += '<h3 class="mt">Programme (nur gelesen, nie ausgeführt)</h3><div class="tree">' + R.exes.map(function (x) { return esc(x.name) + '  ' + RRP.fmtSize(x.size) + '  [' + x.src + ']'; }).join('<br>') + '</div>';
        if (R.tree && R.tree.length) h += '<h3 class="mt">Dateistruktur (' + R.tree.length + ')</h3><div class="tree">' + R.tree.slice(0, 600).map(function (x) { return esc(x.path) + '  ' + RRP.fmtSize(x.size); }).join('<br>') + (R.tree.length > 600 ? '<br>…' : '') + '</div>';
      }
    } else if (tab === 'files') {
      h = '<div class="empty"><span class="spin"></span></div>';
      RRP.files(g.id).then(function (fs) {
        var rows = fs.map(function (f) { return '<tr><td>' + esc(f.name) + '</td><td>' + esc({ original: 'Original (schreibgeschützt)', work: 'Arbeitskopie', config: 'Konfiguration', backup: 'Backup' }[f.role] || f.role) + '</td><td>' + RRP.fmtSize(f.size) + '</td><td class="xs mono">' + esc(f.hash ? f.hash.algo + ' ' + f.hash.value.slice(0, 12) + '…' : '–') + '</td><td>' + esc(f.storage === 'opfs' ? 'OPFS' : 'IndexedDB') + '</td><td><button class="btn sm" data-act="exportFile" data-id="' + f.id + '" data-g="' + g.id + '">⬇</button></td></tr>'; }).join('');
        t.innerHTML = '<p class="mut sm">Originale werden beim Import einmal geschrieben und danach nur gelesen. Spielstände liegen getrennt (Tab „Spielstände“), Konfiguration im Spieleintrag.</p><div class="tw"><table><tr><th>Datei</th><th>Rolle</th><th>Größe</th><th>Prüfsumme</th><th>Speicher</th><th></th></tr>' + rows + '</table></div>' +
          '<div class="row mt"><button class="btn" data-act="verifyGame" data-id="' + g.id + '">🔍 Integrität prüfen</button>' + (g.integrity ? '<span class="chip ' + (g.integrity.ok ? 'ok' : 'bad') + '">' + (g.integrity.ok ? 'OK' : 'Abweichung') + ' · ' + App.ago(g.integrity.at) + '</span>' : '') + '</div>';
      });
    } else if (tab === 'saves') {
      h = '<div class="empty"><span class="spin"></span></div>';
      RRP.idb.byGame('saves', g.id).then(function (sv) { t.innerHTML = savesTable(sv.sort(function (a, b) { return b.t - a.t; }), false); });
    } else if (tab === 'log') {
      h = '<div class="list timeline">' + (g.importLog || []).map(function (l) { return '<div class="li"><span class="chip ' + (l.level === 'error' ? 'bad' : l.level === 'warn' ? 'warn' : l.level === 'ok' ? 'ok' : 'gray') + '">' + new Date(l.t).toLocaleTimeString('de-DE') + '</span><span class="sm">' + esc(l.msg) + '</span></div>'; }).join('') + '</div>';
    }
    t.innerHTML = h;
    var ci = App.$('#coverIn', box); if (ci) ci.onchange = function () { setCover(g, ci.files[0]); };
  }
  async function setCover(g, file) {
    if (!file) return; var img = new Image(); img.src = URL.createObjectURL(file); await img.decode();
    var c = document.createElement('canvas'); c.width = 360; c.height = 480; var x = c.getContext('2d'), r = Math.max(360 / img.width, 480 / img.height);
    x.drawImage(img, (360 - img.width * r) / 2, (480 - img.height * r) / 2, img.width * r, img.height * r);
    g.cover = c.toDataURL('image/jpeg', 0.82); URL.revokeObjectURL(img.src); await RRP.saveGame(g); openGame(g.id, 'info'); App.toast('Cover gespeichert');
  }
  App.actions.saveMeta = async function () {
    var box = App.$('#modalBox'), g = RRP.game(App.$('[data-act=saveMeta]', box).dataset.id);
    App.$$('[data-f]', box).forEach(function (i) { var k = i.dataset.f, v = i.value.trim(); if (k === 'manual') return; g[k] = k === 'title' ? (v || g.title) : v; });
    var man = App.$('[data-f=manual]', box).value; if (App.$('[data-f=title]', box).value.trim() !== g.title) g.titleConfirmed = true;
    if (man !== (g.manual || '')) { g.manual = man; applyManual(g); }
    g.titleConfirmed = true; await RRP.saveGame(g); App.toast('Gespeichert'); openGame(g.id, 'info');
  };
  function applyManual(g) {
    if (!g.manual) return RRP.Agent.run(g.id);
    if (g.manual.indexOf('c:') === 0) { var c = RRP.CONSOLE[g.manual.slice(2)]; g.kind = 'retro'; g.platform = c.label; g.runtime = 'emulatorjs:' + c.core; g.compat = 'E'; var R = S.reports[g.id]; if (R) { R.console = Object.assign({ ext: g.manual.slice(2) }, c); RRP.idb.put('reports', R); } }
    else if (g.manual === 'dos') { g.kind = 'dos'; g.platform = 'DOS (manuell)'; g.runtime = 'jsdos:dosbox'; g.compat = 'C'; }
    else { g.kind = 'pc'; g.platform = 'Windows (manuell)'; g.runtime = null; g.compat = 'D'; }
    RRP.log('Plattform manuell gesetzt: ' + g.platform, 'info', g.id);
  }
  App.actions.answerQ = async function (el) {
    var g = RRP.game(el.dataset.id), sel = App.$('select[data-q=' + el.dataset.q + ']', App.$('#modalBox')), v = sel && sel.value; if (!v) return App.toast('Bitte eine Option wählen', 'err');
    if (el.dataset.q === 'title') {
      g.title = v.replace(/\s*\(.*\)\s*$/, ''); g.titleConfirmed = true;
      var fam = RRP.FAMILIES.filter(function (f) { return f.titles.some(function (t) { return t.t === v; }); })[0], tt = fam && fam.titles.filter(function (t) { return t.t === v; })[0];
      if (tt) { g.profile = tt.profile || null; g.familyNote = tt.note || ''; if (tt.note) g.notes = (g.notes ? g.notes + '\n' : '') + tt.note; }
      var m = /\((\d{4})|, (\d{4})\)/.exec(v); if (m && !g.year) g.year = m[1] || m[2];
      await RRP.saveGame(g); await RRP.Agent.run(g.id);
    } else { g.startFile = v; if (g.compat === 'C') g.compat = 'E'; await RRP.saveGame(g); }
    App.toast('Übernommen'); openGame(g.id, 'info');
  };
  App.actions.aiMeta = async function (el) {
    var g = RRP.game(el.dataset.id); el.disabled = true; el.textContent = 'Frage KI …';
    try {
      var j = await AI.json('Gib Metadaten zum PC/Konsolen-Spiel "' + g.title + '" (Plattform: ' + g.platform + ') als JSON {"year":"","developer":"","publisher":"","genre":""}. Nur sicher bekannte Fakten, sonst leere Strings.', { maxTokens: 300 });
      ['year', 'developer', 'publisher', 'genre'].forEach(function (k) { if (j && j[k] && !g[k]) g[k] = String(j[k]).slice(0, 80); });
      g.metaSource = 'KI-Vorschlag (online, ' + new Date().toLocaleDateString('de-DE') + ') – bitte prüfen'; await RRP.saveGame(g); App.toast('Vorschlag lokal gespeichert – bitte prüfen'); openGame(g.id, 'info');
    } catch (e) { App.toast(e.message, 'err'); el.disabled = false; }
  };
  App.actions.assignVm = async function (el) {
    var g = RRP.game(el.dataset.id), v = App.$('#vmSel').value;
    g.vmId = v || null; if (!v) { g.runtime = null; } await RRP.saveGame(g); await RRP.Agent.run(g.id);
    App.toast(v ? 'PC zugeordnet – Status E bis zum Test' : 'Zuordnung entfernt'); openGame(g.id, 'info');
  };
  App.actions.newVm = async function () {
    var cds = await RRP.VM.cdChoices();
    App.modal('<h2>Windows-PC anlegen</h2><p class="sm mut">Experimentell. Du brauchst eine eigene Windows-95/98-Installations-CD als ISO (unter CD Import importieren) oder ein fertiges Festplatten-Image.</p>' +
      '<label class="f">Name<input id="vmN" value="Windows-98-PC"></label><div class="grid g2"><label class="f">System<select id="vmO"><option>Windows 98 SE</option><option>Windows 98</option><option>Windows 95</option><option>Windows ME</option></select></label>' +
      '<label class="f">Arbeitsspeicher<select id="vmM"><option value="64">64 MB</option><option value="128" selected>128 MB (empfohlen)</option><option value="256">256 MB</option></select></label>' +
      '<label class="f">Festplatte<select id="vmS"><option value="1024">1 GB</option><option value="2000" selected>2 GB (empfohlen)</option><option value="4000">4 GB</option></select></label>' +
      '<label class="f">Installations-CD<select id="vmC"><option value="">– keine –</option>' + cds.map(function (c, i) { return '<option value="' + i + '">' + esc(c.label) + ' (' + RRP.fmtSize(c.size) + ')</option>'; }).join('') + '</select></label></div>' +
      '<label class="f">… oder fertiges Festplatten-Image (.img, roh) importieren<input type="file" id="vmF" accept=".img,.ima,.raw,.hdd,*/*"></label>' +
      '<div class="row mt"><span class="sp"></span><button class="btn" data-act="closeModal">Abbrechen</button><button class="btn pri" id="vmOk">Anlegen</button></div><div id="vmP" class="xs mut mt"></div>', function (b) {
      App.$('#vmOk', b).onclick = async function () {
        var btn = this; btn.disabled = true; App.$('#vmP', b).textContent = 'Lege Festplatte an …';
        try {
          var ci = App.$('#vmC', b).value, df = App.$('#vmF', b).files[0];
          var g = await RRP.VM.create({ name: App.$('#vmN', b).value.trim(), os: App.$('#vmO', b).value, memMB: +App.$('#vmM', b).value, sizeMB: +App.$('#vmS', b).value, installCd: ci !== '' ? cds[+ci] : null, diskFile: df || null, onProg: function (n) { App.$('#vmP', b).textContent = 'Kopiere Image … ' + RRP.fmtSize(n); } });
          App.closeModal(); App.toast('PC angelegt'); openGame(g.id, 'info');
        } catch (e) { App.$('#vmP', b).textContent = '⚠ ' + e.message; btn.disabled = false; }
      };
    });
  };
  App.actions.rerunAgent = async function (el) { await RRP.Agent.run(el.dataset.id); App.toast('Kompatibilität neu geprüft'); openGame(el.dataset.id, 'report'); };
  App.actions.delGame = async function (el) {
    var g = RRP.game(el.dataset.id);
    if (!await App.confirm('Spiel löschen?', 'Löscht „' + esc(g.title) + '“ samt gesicherter Originalkopie, Spielständen und Bericht <b>unwiderruflich</b> aus dem App-Speicher. Deine Dateien in der Dateien-App bleiben unberührt.', 'Endgültig löschen', true)) return;
    await RRP.deleteGame(g.id); App.closeModal(); App.toast('Gelöscht');
  };
  App.actions.exportDisk = async function (el) { var g = RRP.game(el.dataset.id); download(RRP.safeName(g.title) + '.img', await RRP.VM.disk(g.id)); };
  App.actions.verifyGame = async function (el) { el.disabled = true; el.textContent = 'Prüfe …'; var r = await RRP.verify(el.dataset.id); App.toast(r.every(function (x) { return /^OK/.test(x.status); }) ? 'Alle Dateien unverändert' : 'Abweichungen gefunden', r.every(function (x) { return /^OK/.test(x.status); }) ? '' : 'err'); openGame(el.dataset.id, 'files'); };
  App.actions.exportFile = async function (el) { var fs = await RRP.files(el.dataset.g), f = fs.filter(function (x) { return x.id === el.dataset.id; })[0]; download(f.name, await RRP.readFile(f)); };
  function mw3HTML(R) {
    var m = R.mw3;
    return '<div class="card mb" style="border-color:rgba(255,77,94,.45)"><h3>MECHWARRIOR 3 – Kompatibilitätstest</h3><div class="list">' + m.rows.map(function (r) { return '<div class="li"><span style="width:22px">' + (r.ok ? '✅' : r.ok === null ? '⏳' : '⛔') + '</span><div class="sp"><b class="sm">' + esc(r.k) + '</b><div class="xs mut">' + esc(r.v) + '</div></div>' + lv(r.level) + '</div>'; }).join('') +
      '</div><p class="mt">' + badge(m.result || 'D') + '</p><p class="sm">' + esc(m.summary) + '</p></div>';
  }

  /* ======================= CD Import ======================= */
  App.views.import = function () {
    var h = hdr('Spiel hinzufügen', 'Spieldateien aus der Dateien-App holen – deine Originale bleiben unverändert');
    if (!S.ready || S.error) return h + notReady();
    h += '<div class="grid g2"><div class="card hi"><h3>Dateien wählen</h3><p class="mut sm">Mehrere Dateien eines Spiels zusammen wählen (z. B. BIN + CUE, oder alle Dateien eines DOS-Spiels). Am einfachsten: das Spiel als ZIP packen.</p>' +
      '<label class="drop" id="drop" style="display:block;cursor:pointer;padding:34px;text-align:center;border:2px dashed #2a3142;border-radius:16px"><div style="font-size:42px">💿</div><b>Tippen zum Auswählen</b><div class="xs mut">ISO · BIN/CUE · IMG · ZIP · EXE · COM · DLL · CAB · INI · ROMs (NES, SNES, GB, GBC, GBA, MD, SMS, GG)</div>' +
      '<input type="file" id="impIn" multiple accept="' + esc(RRP.ACCEPT) + ',*/*" hidden></label>' +
      '<div id="impProg" style="display:none" class="mt"><div class="prog"><i id="impBar" style="width:0"></i></div><div class="xs mut mt" id="impTxt"></div></div><div id="impRes" class="mt">' + (RRP._lastImport || '') + '</div></div>' +
      '<div class="card"><h3>So läuft der Import</h3><ol class="sm" style="padding-left:18px;margin:0">' +
      ['Dateien über die iPad-Dateien-App wählen', 'Speicherplatz prüfen (Quote, 200 MB Reserve)', 'Originale schreibgeschützt in den Tresor kopieren (OPFS) + Prüfsumme', 'Archive & CD-Images lesen (ZIP-Verzeichnis, ISO-9660-Baum)', 'Programme nur als Bytes analysieren – nichts wird ausgeführt', 'Plattform, Grafik, Sound, Eingabe bestimmen', 'Laufzeit wählen und iPad-Kompatibilität bewerten', 'Bericht + Importprotokoll speichern, Spiel in die Bibliothek'].map(function (s) { return '<li>' + s + '</li>'; }).join('') + '</ol>' +
      '<p class="xs mut mt">Kein Umgehen von Kopierschutz/DRM. 7Z/RAR werden erkannt, aber noch nicht entpackt – bitte als ZIP bereitstellen. Max. 4 GB pro Datei.</p></div></div>';
    h += '<div class="card mt"><h3>Zuletzt importiert</h3>' + (S.games.length ? '<div class="gcards">' + S.games.slice().sort(function (a, b) { return b.imported - a.imported; }).slice(0, 6).map(gameCard).join('') + '</div>' : '<div class="empty">Noch nichts importiert.</div>') + '</div>';
    return h;
  };
  App.mounts.import = function (el) {
    var inp = App.$('#impIn', el); if (!inp) return;
    inp.onchange = async function () {
      var files = Array.prototype.slice.call(inp.files); inp.value = ''; if (!files.length) return;
      App.busy = true; RRP._lastImport = ''; App.$('#impProg').style.display = ''; App.$('#impRes').innerHTML = '';
      try {
        var r = await RRP.importFiles(files, { onStep: function (t, p) { var b = App.$('#impBar'), x = App.$('#impTxt'); if (b) b.style.width = Math.round(Math.min(1, p) * 100) + '%'; if (x) x.textContent = t; } });
        RRP._lastImport = '<div class="card" style="border-color:rgba(61,220,132,.4)"><b>✓ ' + esc(r.game.title) + '</b> importiert · ' + esc(r.game.platform) + '<div class="mt">' + badge(r.game.compat) + '</div>' +
          (r.report.questions.length ? '<p class="sm mt">❓ Die App braucht noch eine Angabe von dir.</p>' : '') + (r.rejected.length ? '<p class="xs mut">Abgelehnt: ' + esc(r.rejected.join(', ')) + '</p>' : '') +
          '<div class="row mt" style="gap:8px"><button class="btn pri" data-act="openGame" data-id="' + r.game.id + '">Bericht öffnen</button>' + (r.game.runtime ? '<button class="btn" data-act="playGame" data-id="' + r.game.id + '">▶ Spielen</button>' : '') + '</div></div>';
        App.$('#impRes').innerHTML = RRP._lastImport;
        App.toast('Import abgeschlossen');
      } catch (e) { RRP._lastImport = '<div class="card" style="border-color:rgba(255,77,94,.5)"><b>Import fehlgeschlagen</b><p class="sm">' + esc((e && e.message) || String(e)) + '</p></div>'; App.$('#impRes').innerHTML = RRP._lastImport; }
      finally { App.busy = false; var pr = App.$('#impProg'); if (pr) pr.style.display = 'none'; }
    };
  };

  /* ======================= Retro Gaming ======================= */
  App.live.emu = true;
  App.views.emu = function () {
    var h = hdr('Retro-Konsolen', 'NES, SNES, Game Boy, Mega Drive und DOS – direkt auf dem iPad', '<button class="btn pri" data-act="go" data-v="import">＋ ROM / DOS-Spiel importieren</button>');
    if (!S.ready || S.error) return h + notReady();
    var list = gamesOf(['retro', 'dos']);
    h += list.length ? '<div class="gcards mb">' + list.map(gameCard).join('') + '</div>' : '<div class="empty mb">Noch keine Konsolen- oder DOS-Spiele. Eigene ROM-Sicherungen oder DOS-Spiele importieren.</div>';
    var sys = {}; Object.keys(RRP.CONSOLE).forEach(function (k) { var c = RRP.CONSOLE[k]; (sys[c.label] = sys[c.label] || { core: c.core, ext: [] }).ext.push('.' + k); });
    h += '<div class="card"><h3>Unterstützte Systeme (lokal gebündelt)</h3><div class="tw"><table><tr><th>System</th><th>Dateien</th><th>Laufzeit</th><th>BIOS</th></tr>' +
      Object.keys(sys).map(function (l) { return '<tr><td>' + esc(l) + '</td><td class="mono xs">' + sys[l].ext.join(' ') + '</td><td>EmulatorJS · ' + sys[l].core + '</td><td>' + (/Disk System/.test(l) ? 'eigene disksys.rom' : 'nicht nötig') + '</td></tr>'; }).join('') +
      '<tr><td>DOS (PC)</td><td class="mono xs">.zip .exe .com .bat .iso .cue</td><td>js-dos · DOSBox (WASM)</td><td>nicht nötig</td></tr></table></div>' +
      '<p class="xs mut mt">Die App liefert keine ROMs oder BIOS-Dateien mit. Nur eigene, rechtmäßige Sicherungen verwenden. Funktionen im Spiel: Start, Pause/Fortsetzen, Spielstände/Save States, Vollbild, Touch-Gamepad, Bluetooth-Controller, Lautstärke, Bildfilter (EmulatorJS-Menü).</p></div>';
    return h;
  };

  /* ======================= PC Gaming ======================= */
  App.live.pc = true;
  App.views.pc = function () {
    var h = hdr('PC-Spiele', 'Was auf dem iPad wirklich läuft');
    if (!S.ready || S.error) return h + notReady();
    var list = gamesOf(['pc', 'dos']).filter(function (g) { return !g.builtin; });
    h += freeHTML();
    h += '<div class="card mb" style="border-color:rgba(249,200,14,.35)"><b>Ehrlicher Stand:</b> DOS-Spiele laufen lokal über DOSBox (WebAssembly). Für Windows-Spiele gibt es auf iPadOS-Safari derzeit <b>keine</b> integrierte Laufzeit – sie werden importiert, analysiert und als <b>D</b> markiert, bis eine getestete Laufzeit existiert. Kein Streaming, kein Remote-PC.</div>';
    h += list.length ? '<div class="gcards mb">' + list.map(gameCard).join('') + '</div>' : '<div class="empty mb">Noch keine PC-Spiele importiert.</div>';
    var vms = RRP.VM.list();
    h += '<div class="card mb" style="border-color:rgba(157,78,221,.45)"><div class="row mb"><h3>💻 Windows-PC im iPad (experimentell)</h3><span class="sp"></span><button class="btn sm pri" data-act="newVm">＋ PC anlegen</button></div>' +
      '<p class="sm">Ein kompletter x86-PC läuft lokal in der App (v86, WebAssembly) – ohne Streaming. Darauf installierst du deine eigene Windows-98-CD und startest Spiele von ihren CD-Images. Kein 3D-Beschleuniger: Es laufen nur Spiele mit Software-Renderer, etwa MechWarrior 3. Ob es flüssig genug ist, zeigt die MIPS-Anzeige im Spiel.</p>' +
      (vms.length ? '<div class="gcards">' + vms.map(gameCard).join('') + '</div>' : '<div class="empty">Noch kein PC.</div>') +
      '<details class="mt"><summary class="sm"><b>So geht’s (Schritt für Schritt)</b></summary><ol class="sm" style="padding-left:18px">' +
      ['Windows-98-CD als ISO in der Dateien-App bereitlegen und unter <b>CD Import</b> importieren (eigene Lizenz).', 'Hier <b>＋ PC anlegen</b>: Festplatte 1–2 GB, 128 MB RAM, Windows-CD wählen.', 'PC starten → von CD booten → Windows installieren (FDISK/FORMAT werden vom Setup angeboten). Dauert auf dem iPad lange; zwischendurch 💾 sichern.', 'MechWarrior-3-CD importieren, im Bericht den PC zuordnen und ▶ starten. Im Spiel den Software-Renderer wählen.', 'Nach dem Test ✓ oder ✗ tippen – erst dann steht fest, ob es spielbar ist.'].map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol></details></div>';
    var mw = S.games.filter(function (g) { return g.profile === 'mw3'; });
    h += '<div class="card mb"><div class="row mb"><h3>Testspiel: MECHWARRIOR 3 (Original-PC-CD)</h3><span class="sp"></span>' + (mw.length ? '<button class="btn sm pri" data-act="openGame" data-id="' + mw[0].id + '">Bericht öffnen</button>' : '<button class="btn sm pri" data-act="go" data-v="import">CD-Image importieren</button>') + '</div>' +
      '<div class="grid g2"><div><h3 class="sm">Dokumentierte Eigenschaften</h3><div class="list">' + RRP.MW3.facts.map(function (f) { return '<div class="li"><div class="sp"><b class="sm">' + esc(f.k) + '</b><div class="xs mut">' + esc(f.v) + '</div></div>' + lv(f.level) + '</div>'; }).join('') + '</div></div>' +
      '<div><h3 class="sm">Mögliche lokale Laufzeiten auf dem iPad</h3><div class="list">' + RRP.MW3.runtimes.map(function (r) { return '<div class="li"><div class="sp"><b class="sm">' + esc(r.n) + '</b><div class="xs mut">' + esc(r.why) + '</div></div><span class="chip ' + (/Ausgeschlossen|Nicht|Kein/.test(r.ipad) ? 'bad' : 'warn') + '">' + esc(r.ipad) + '</span></div>'; }).join('') + '</div></div></div>' +
      '<p class="sm mt">Ergebnis bis zum Nachweis einer laufenden Laufzeit: ' + badge('D') + ' Das Cockpit-Layout ist im <a href="#controls">Touch Controller Studio</a> als Entwurf angelegt und gilt erst als funktionsfähig, wenn Eingaben tatsächlich im Spiel ankommen.</p></div>';
    h += '<div class="card"><h3>Windows-Laufzeitmodule</h3>' + runtimeTreeHTML() + '</div>';
    return h;
  };

  /* ======================= Compatibility Center ======================= */
  App.live.compat = true;
  var MATRIX = [
    // Plattform, Architektur, Grafik, Sound, Eingabe, Speicherzugriff, Offline, iPad (y/p/n), Lizenz, Aufwand
    ['DOS – js-dos 8 (DOSBox WASM)', 'x86 16/32-Bit (emuliert)', 'CGA/EGA/VGA/SVGA → Canvas/WebGL', 'SB16, AdLib, PC-Speaker → Web Audio', 'Tastatur, Maus, Touch-Overlay, Gamepad→Tasten', 'Bundle im Speicher, Spielstände als FS-Diff', 'Ja (gecacht)', 'y', 'GPL-2.0', 'integriert'],
    ['Konsolen – EmulatorJS 4.2 (libretro-Cores)', 'NES/SNES/GB/GBA/MD/SMS/GG (emuliert)', 'WebGL2 (WebGL1-Fallback)', 'Web Audio', 'Touch-Gamepad, Gamepad API', 'ROM aus Tresor, Save States', 'Ja (gecacht)', 'y', 'GPL-3.0 + Core-Lizenzen', 'integriert'],
    ['Windows 3.x – DOSBox-X in js-dos', 'x86 (emuliert)', 'VGA/SVGA', 'SB16', 'Maus/Tastatur', 'Windows-3.1-Installation des Nutzers nötig', 'möglich', 'p', 'GPL-2.0 + Windows-Lizenz', 'mittel, nicht integriert'],
    ['Windows 95/98 – DOSBox-X in js-dos', 'x86 Pentium-Klasse (emuliert, ohne JIT)', '2D; 3dfx-Voodoo-Emulation, D3D über Voodoo-Treiber', 'SB16', 'Maus/Tastatur', 'Eigenes Win9x-Image (Hunderte MB)', 'möglich', 'p', 'GPL-2.0 + Windows-Lizenz', 'hoch; Leistung auf A12Z ungetestet'],
    ['Windows 95/98 – v86 (in dieser App)', 'x86 Pentium 4 (WASM-JIT im Emulator)', 'VGA/VBE ohne 3D (Software-Renderer der Spiele)', 'SB16', 'Touch-Trackpad, Tasten, Gamepad', 'Festplatte im Tresor (OPFS), Schnellstart-Zustand', 'ja (gecacht)', 'p', 'BSD-2 + eigene Windows-Lizenz', 'integriert, experimentell'],
    ['Wine im Browser – Boxedwine', 'x86 (emuliert, Web-Build ohne JIT)', 'OpenGL/Direct3D experimentell', 'teilweise', 'Maus/Tastatur', 'Dateisystem-Image', 'möglich', 'p', 'GPL', 'sehr hoch; laut Projekt langsam'],
    ['Wine / Proton nativ', 'x86/x64-Host nötig', 'D3D→OpenGL/Vulkan', 'ja', 'ja', '–', '–', 'n', 'LGPL', 'auf iPadOS nicht möglich'],
    ['QEMU / UTM SE', 'x86 (TCG ohne JIT)', 'kein 3D für Win9x', 'ja', 'ja', 'App-Container', 'ja', 'n', 'GPL-2.0 / Apache-2.0', 'eigene App, nicht im Browser'],
    ['Cloud-Gaming / Remote Desktop', '–', '–', '–', '–', '–', 'Nein', 'n', '–', 'laut Vorgabe ausgeschlossen']
  ];
  RRP.MATRIX = MATRIX;
  App.views.compat = function () {
    var h = hdr('Was läuft? (Kompatibilität)', 'Prüfberichte deiner Spiele und die Technik dahinter');
    if (!S.ready || S.error) return h + notReady();
    h += '<div class="card mb"><h3>Status-Legende</h3><div class="row" style="gap:8px;flex-wrap:wrap">' + Object.keys(ST).map(function (k) { return badge(k, true) + ' = ' + badge(k); }).join(' &nbsp; ') + '</div><p class="xs mut mt">„A“ wird nur gesetzt, wenn ein Spiel auf diesem Gerät gestartet hat (automatische Bildprüfung) <b>und</b> du den Funktionstest bestätigt hast.</p></div>';
    h += '<div class="card mb"><h3>Spieleberichte</h3>' + (S.games.length ? '<div class="list">' + S.games.map(function (g) { var R = S.reports[g.id]; return '<div class="li click" data-act="openGameR" data-id="' + g.id + '"><div class="thumb">' + (kindIcon(g) || '🖼') + '</div><div class="sp"><b>' + esc(g.title) + '</b><div class="xs mut">' + esc(g.platform) + ' · ' + (R ? 'Bericht ' + App.ago(R.at) : 'kein Bericht') + (g.test ? ' · Test ' + App.ago(g.test.at) : '') + '</div></div>' + badge(g.compat) + '</div>'; }).join('') + '</div>' : '<div class="empty">Noch keine Spiele.</div>') + '</div>';
    h += '<div class="card mb"><h3>Funktionsstatus der App</h3><div class="tw"><table class="matrix"><tr><th>Funktion</th><th>Entwickelt</th><th>Implementiert</th><th>Autom. getestet</th><th>Auf iPad getestet</th><th>Offline getestet</th><th>Nicht unterstützt</th></tr>' +
      RRP.FEATURES.map(function (f) { return '<tr><td>' + esc(f[0]) + '</td>' + f.slice(1).map(function (v, i) { return '<td class="' + (v ? (i === 5 ? 'n' : 'y') : '') + '">' + (v ? '●' : '–') + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>' +
      '<p class="xs mut mt">„Automatisch getestet“ = Playwright/Chromium im Entwicklungssystem. „Auf iPad getestet“ bleibt leer, bis ein Test auf dem echten Gerät erfolgt ist – dafür gibt es keinen Testzugang aus der Entwicklungsumgebung.</p></div>';
    h += '<div class="card"><h3>Kompatibilitätsmatrix – Laufzeiten auf iPadOS 26 / Safari</h3><div class="tw"><table class="matrix"><tr><th>Plattform</th><th>Prozessorarchitektur</th><th>Grafik</th><th>Sound</th><th>Eingabe</th><th>Speicherzugriff</th><th>Offline</th><th>iPad</th><th>Lizenz</th><th>Aufwand</th></tr>' +
      MATRIX.map(function (r) { return '<tr>' + r.map(function (c, i) { return i === 7 ? '<td class="' + c + '">' + ({ y: 'Ja', p: 'Teilweise / experimentell', n: 'Nein' }[c]) + '</td>' : '<td>' + esc(c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>' +
      '<p class="xs mut mt">Gewählte Architektur: installierbare PWA + lokaler Tresor (OPFS/IndexedDB) + gebündelte WASM-Laufzeiten (js-dos, EmulatorJS). Vollständige Analyse: <a href="docs/MACHBARKEIT.md" target="_blank">docs/MACHBARKEIT.md</a>.</p></div>';
    return h;
  };
  App.actions.openGameR = function (el) { openGame(el.dataset.id, 'report'); };

  /* ======================= Local Runtime Manager ======================= */
  var RUNTIMES = RRP.RUNTIMES = [
    { id: 'jsdos', name: 'DOS Runtime – js-dos 8.5.4 (DOSBox)', license: 'GPL-2.0', src: 'https://github.com/caiiiycuk/js-dos', status: 'Implementiert · automatisch getestet', ok: true,
      files: ['vendor/js-dos/js-dos.js', 'vendor/js-dos/js-dos.css', 'vendor/js-dos/emulators/emulators.js', 'vendor/js-dos/emulators/wdosbox.js', 'vendor/js-dos/emulators/wdosbox.wasm', 'vendor/js-dos/emulators/wlibzip.js', 'vendor/js-dos/emulators/wlibzip.wasm'] },
    { id: 'ejs', name: 'Retro-Konsolen – EmulatorJS 4.2.3', license: 'GPL-3.0 (Cores: eigene Lizenzen)', src: 'https://github.com/EmulatorJS/EmulatorJS', status: 'Implementiert · automatisch getestet (NES)', ok: true,
      files: ['vendor/emulatorjs/data/loader.js', 'vendor/emulatorjs/data/emulator.css', 'vendor/emulatorjs/data/version.json', 'vendor/emulatorjs/data/localization/de-GER.json'].concat(['emulator', 'nipplejs', 'shaders', 'storage', 'gamepad', 'GameManager', 'socket.io.min', 'compression'].map(function (n) { return 'vendor/emulatorjs/data/src/' + n + '.js'; }), ['extractzip.js', 'extract7z.js', 'libunrar.js', 'libunrar.wasm'].map(function (n) { return 'vendor/emulatorjs/data/compression/' + n; })) },
    { id: 'v86', name: 'Windows-9x-PC – v86 0.5.494 (x86 in WebAssembly) + SeaBIOS', license: 'BSD-2 (v86) · LGPL-3 (SeaBIOS/VGABIOS)', src: 'https://github.com/copy/v86', status: 'Experimentell · Boot/Eingabe/Sichern automatisch getestet · Windows 98 ungetestet', ok: true,
      files: ['vendor/v86/libv86.js', 'vendor/v86/v86.wasm', 'vendor/v86/seabios.bin', 'vendor/v86/vgabios.bin'] },
    { id: 'core-prboom', name: 'PC-Spiele-Engine – PrBoom (Doom-Engine) für Freedoom', license: 'GPL-2.0', status: 'Implementiert · automatisch getestet (≈ 60 FPS)', ok: true, files: ['vendor/emulatorjs/data/cores/prboom-wasm.data', 'vendor/emulatorjs/data/cores/prboom-legacy-wasm.data', 'vendor/emulatorjs/data/cores/reports/prboom.json'] },
    { id: 'core-fceumm', name: 'Core NES – FCEUmm', license: 'GPL-2.0', status: 'Implementiert · automatisch getestet', ok: true, files: ['vendor/emulatorjs/data/cores/fceumm-wasm.data', 'vendor/emulatorjs/data/cores/fceumm-legacy-wasm.data', 'vendor/emulatorjs/data/cores/reports/fceumm.json'] },
    { id: 'core-snes9x', name: 'Core SNES – Snes9x', license: 'Snes9x-Lizenz (nicht kommerziell)', status: 'Implementiert · nicht einzeln getestet', ok: true, files: ['vendor/emulatorjs/data/cores/snes9x-wasm.data', 'vendor/emulatorjs/data/cores/snes9x-legacy-wasm.data', 'vendor/emulatorjs/data/cores/reports/snes9x.json'] },
    { id: 'core-gambatte', name: 'Core Game Boy / Color – Gambatte', license: 'GPL-2.0', status: 'Implementiert · nicht einzeln getestet', ok: true, files: ['vendor/emulatorjs/data/cores/gambatte-wasm.data', 'vendor/emulatorjs/data/cores/gambatte-legacy-wasm.data', 'vendor/emulatorjs/data/cores/reports/gambatte.json'] },
    { id: 'core-mgba', name: 'Core Game Boy Advance – mGBA', license: 'MPL-2.0', status: 'Implementiert · nicht einzeln getestet', ok: true, files: ['vendor/emulatorjs/data/cores/mgba-wasm.data', 'vendor/emulatorjs/data/cores/mgba-legacy-wasm.data', 'vendor/emulatorjs/data/cores/reports/mgba.json'] },
    { id: 'core-gpgx', name: 'Core Mega Drive / Master System / Game Gear – Genesis Plus GX', license: 'nicht kommerziell (GPGX-Lizenz)', status: 'Implementiert · nicht einzeln getestet', ok: true, files: ['vendor/emulatorjs/data/cores/genesis_plus_gx-wasm.data', 'vendor/emulatorjs/data/cores/genesis_plus_gx-legacy-wasm.data', 'vendor/emulatorjs/data/cores/reports/genesis_plus_gx.json'] }
  ];
  function runtimeTreeHTML() {
    var m = [['PC Runtime Manager', ''], ['├── DOS Runtime', 'Implementiert · automatisch getestet · iPad ungetestet', 'ok'], ['├── Windows 3.x Runtime', 'Nicht implementiert – möglich über DOSBox-X + eigene Windows-3.1-Installation (Recherche)', 'warn'],
      ['├── Windows 95/98 Compatibility', 'Experimentell integriert: x86-PC (v86) mit eigener Windows-CD · Leistung auf A12Z ungetestet', 'warn'], ['├── Windows XP Compatibility Research', 'Nicht unterstützt – kein Direct3D im Browser, Emulation zu langsam', 'bad'],
      ['├── Graphics Translation', 'DOS-VGA/SVGA und Windows-VGA/VBE → Canvas: ja · Direct3D-Beschleunigung: nicht verfügbar (nur Software-Renderer der Spiele)', 'warn'], ['├── Audio Translation', 'SB16/AdLib → Web Audio (DOSBox) · Konsolen-APU → Web Audio', 'ok'],
      ['├── Input Translation', 'Touch/Gamepad → DOS-Tasten und PC-Scancodes, Bildschirm als Maus-Trackpad: implementiert & getestet', 'ok'], ['└── Virtual File System', 'Tresor (OPFS/IndexedDB) → Laufwerk C:/D: (ZIP-Bundle, imgmount)', 'ok']];
    return '<div class="modtree">' + m.map(function (r) { return '<div class="row" style="gap:10px;flex-wrap:wrap"><span class="mono">' + esc(r[0]) + '</span>' + (r[1] ? '<span class="chip ' + r[2] + '">' + esc(r[1]) + '</span>' : '') + '</div>'; }).join('') + '</div>';
  }
  App.views.runtimes = function () {
    var h = hdr('Emulatoren', 'Die Programme, die deine Spiele ausführen – Versionen, Lizenzen, Offline-Status, Leistung', '<button class="btn pri" data-act="cacheRuntimes">⬇ Alle Laufzeiten offline verfügbar machen</button>');
    h += '<div class="card mb"><h3>Module</h3>' + runtimeTreeHTML() + '</div>';
    h += '<div class="card mb"><h3>Gebündelte Laufzeiten</h3><div class="tw"><table><tr><th>Laufzeit</th><th>Lizenz</th><th>Status</th><th>Größe</th><th>Offline</th></tr>' + RUNTIMES.map(function (r) {
      return '<tr><td>' + esc(r.name) + (r.src ? ' <a class="xs" href="' + r.src + '" target="_blank" rel="noopener">Quelle</a>' : '') + '</td><td class="xs">' + esc(r.license) + '</td><td class="xs">' + esc(r.status) + '</td><td id="rs_' + r.id + '" class="xs">…</td><td id="rc_' + r.id + '" class="xs">…</td></tr>';
    }).join('') + '</table></div><p class="xs mut mt">Quelltexte und Lizenztexte: <a href="vendor/THIRD_PARTY.md" target="_blank">vendor/THIRD_PARTY.md</a>. Keine ROMs/BIOS enthalten.</p></div>';
    h += '<div class="card"><h3>Performance-Monitor</h3><div class="kv" id="perf"><div>Lädt …</div><div></div></div><p class="xs mut mt">Es werden nur Werte gezeigt, die der Browser zuverlässig misst. CPU-Auslastung und RAM sind in Safari nicht abfragbar.</p></div>';
    return h;
  };
  App.mounts.runtimes = async function () {
    for (var i = 0; i < RUNTIMES.length; i++) {
      var r = RUNTIMES[i], size = 0, cached = 0;
      for (var j = 0; j < r.files.length; j++) {
        var m = global.caches ? await caches.match(r.files[j], { ignoreSearch: true }) : null; if (m) { cached++; var l = +m.headers.get('content-length'); size += l || (await m.clone().blob()).size; }
      }
      var s = App.$('#rs_' + r.id), c = App.$('#rc_' + r.id);
      if (s) s.textContent = cached ? RRP.fmtSize(size) : '–'; if (c) c.innerHTML = cached === r.files.length ? '<span class="chip ok">offline bereit</span>' : cached ? '<span class="chip warn">' + cached + '/' + r.files.length + '</span>' : '<span class="chip gray">nicht geladen</span>';
    }
    perfInto(App.$('#perf'));
  };
  async function perfInto(el) {
    if (!el) return;
    var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0], est = await RRP.storage.estimate(), cb = await RRP.storage.cacheBytes();
    var played = S.games.filter(function (g) { return g.perf && g.perf.fps; }).sort(function (a, b) { return (b.perf.at || 0) - (a.perf.at || 0); })[0];
    var rows = [['App-Ladezeit (dieser Start)', nav ? Math.round(nav.loadEventEnd || nav.domContentLoadedEventEnd) + ' ms' : 'nicht messbar'], ['JS-Speicher', performance.memory ? RRP.fmtSize(performance.memory.usedJSHeapSize) + ' (Schätzung des Browsers)' : 'in Safari nicht messbar'],
      ['CPU-Auslastung', 'vom Browser nicht messbar'], ['Speicher belegt', est && est.quota ? RRP.fmtSize(est.usage) + ' von ' + RRP.fmtSize(est.quota) : 'nicht messbar'], ['Cache-Größe', cb ? RRP.fmtSize(cb.total) : 'nicht messbar'],
      ['Lokaler Speicher', S.backend || '–'], ['Letzte gemessene Spiel-FPS', played ? esc(played.title) + ': Ø ' + played.perf.fps + ' FPS (' + App.ago(played.perf.at) + ')' : 'noch kein Spiel gemessen'], ['Windows-PC-Leistung', (function () { var v = S.games.filter(function (g) { return g.perf && g.perf.mips; })[0]; return v ? esc(v.title) + ': Ø ' + v.perf.mips + ' MIPS (Pentium II 233 ≈ einige hundert MIPS)' : 'noch nicht gemessen'; })()]];
    el.innerHTML = rows.map(function (r) { return '<div>' + r[0] + '</div><div>' + r[1] + '</div>'; }).join('');
  }
  App.actions.cacheRuntimes = async function (el) {
    el.disabled = true; var files = []; RUNTIMES.forEach(function (r) { files = files.concat(r.files); });
    files = files.concat(['player.html', 'platform/vault.js', 'platform/controls.js', 'platform/vm.js', 'platform/player.js', 'platform/platform.css', 'platform/views.js']);
    var c = await caches.open('retro-rt-v1'), done = 0, errs = 0;
    for (var i = 0; i < files.length; i++) { try { var res = await fetch(files[i], { cache: 'reload' }); if (res.ok) await c.put(new URL(files[i], location.href).href, res); else errs++; } catch (e) { errs++; } done++; el.textContent = '⬇ ' + done + '/' + files.length; }
    App.toast(errs ? errs + ' Dateien nicht geladen (offline?)' : 'Alle Laufzeiten sind jetzt offline verfügbar', errs ? 'err' : ''); el.disabled = false; el.textContent = '⬇ Alle Laufzeiten offline verfügbar machen';
    RRP.log('Laufzeiten in den Offline-Cache geladen (' + (files.length - errs) + '/' + files.length + ')', errs ? 'warn' : 'ok'); App.render();
  };

  /* ======================= Save Games ======================= */
  function savesTable(sv, withGame) {
    if (!sv.length) return '<div class="empty">Keine Spielstände im Tresor.</div>';
    return '<div class="tw"><table><tr>' + (withGame ? '<th>Spiel</th>' : '') + '<th>Datum</th><th>Art</th><th>Größe</th><th>Vorschau</th><th></th></tr>' + sv.map(function (s) {
      var g = RRP.game(s.gameId);
      return '<tr>' + (withGame ? '<td>' + esc(g ? g.title : '(gelöscht)') + '</td>' : '') + '<td>' + App.dt(s.t) + '</td><td>' + esc({ state: 'Save State (Konsole)', 'dos-fs': 'DOS-Dateisystem (Spielstände/Installation)' }[s.kind] || s.kind) + '</td><td>' + RRP.fmtSize(s.size) + '</td><td>' + (s.shot ? '<img src="' + esc(s.shot) + '" style="height:40px;border-radius:4px">' : '–') + '</td>' +
        '<td><button class="btn sm" data-act="exportSave" data-id="' + s.id + '">⬇</button> <button class="btn sm dng" data-act="delSave" data-id="' + s.id + '">✕</button></td></tr>';
    }).join('') + '</table></div>';
  }
  App.views.saves = function () {
    var h = hdr('Spielstände', 'Gespeicherte Spielstände sichern, exportieren, löschen', '<label class="btn">⬆ Spielstand importieren<input type="file" id="svIn" hidden></label>');
    if (!S.ready || S.error) return h + notReady();
    return h + '<div class="card"><div id="svList"><div class="empty"><span class="spin"></span></div></div><p class="xs mut mt">Konsolen: Save States aus dem EmulatorJS-Menü oder 💾 im Spiel. DOS: Änderungen am Laufwerk C: (Spielstände, Installationen) werden beim Verlassen/Speichern gesichert und beim nächsten Start wieder eingespielt (max. 5 Stände pro Spiel).</p></div>';
  };
  App.mounts.saves = async function (el) {
    var sv = (await RRP.idb.all('saves')).sort(function (a, b) { return b.t - a.t; }); S.saves = sv;
    var l = App.$('#svList', el); if (l) l.innerHTML = savesTable(sv, true);
    var inp = App.$('#svIn', el); if (inp) inp.onchange = async function () {
      var f = inp.files[0]; inp.value = ''; if (!f) return;
      var opts = S.games.filter(function (g) { return g.runtime; }); if (!opts.length) return App.toast('Erst ein Spiel importieren', 'err');
      App.modal('<h2>Spielstand zuordnen</h2><label class="f">Spiel<select id="svG">' + opts.map(function (g) { return '<option value="' + g.id + '">' + esc(g.title) + '</option>'; }).join('') + '</select></label><div class="row mt"><span class="sp"></span><button class="btn" data-act="closeModal">Abbrechen</button><button class="btn pri" id="svOk">Importieren</button></div>', function (b) {
        App.$('#svOk', b).onclick = async function () {
          var g = RRP.game(App.$('#svG', b).value), d = await f.arrayBuffer();
          await RRP.idb.put('saves', { id: RRP.uid('s'), gameId: g.id, kind: g.kind === 'dos' ? 'dos-fs' : 'state', t: Date.now(), size: d.byteLength, data: d, imported: f.name, runtime: g.runtime });
          App.closeModal(); App.toast('Spielstand importiert'); App.render();
        };
      });
    };
  };
  App.actions.exportSave = async function (el) { var s = await RRP.idb.get('saves', el.dataset.id), g = RRP.game(s.gameId); download(RRP.safeName((g ? g.title : 'spiel') + '-' + new Date(s.t).toISOString().slice(0, 16).replace(/[:T]/g, '-')) + (s.kind === 'dos-fs' ? '.zip' : '.state'), new Blob([s.data])); };
  App.actions.delSave = async function (el) { if (!await App.confirm('Spielstand löschen?', 'Dieser Spielstand wird unwiderruflich aus dem Tresor entfernt.', 'Löschen', true)) return; await RRP.idb.del('saves', el.dataset.id); App.toast('Gelöscht'); App.render(); };

  /* ======================= Touch Controller Studio ======================= */
  var CS = { id: null, sel: null };
  App.views.controls = function () {
    var h = hdr('Touch-Steuerung', 'Bildschirm-Tasten verschieben und belegen – pro Spiel ein Profil', '<button class="btn" data-act="newProfile">＋ Neues Profil</button>');
    if (!S.ready || S.error) return h + notReady();
    var p = RRP.Controls.get(CS.id) || S.profiles[0]; if (!p) return h + '<div class="empty">Keine Profile.</div>'; CS.id = p.id;
    var b = (p.buttons || []).filter(function (x) { return x.id === CS.sel; })[0];
    h += '<div class="filter-row">' + S.profiles.map(function (x) { return '<button class="pill' + (x.id === p.id ? ' on' : '') + '" data-act="pickProfile" data-id="' + x.id + '">' + esc(x.name) + '</button>'; }).join('') + '</div>';
    if (p.note) h += '<div class="card mb" style="border-color:rgba(249,200,14,.35)"><b>Hinweis:</b> ' + esc(p.note) + '</div>';
    h += '<div class="grid" style="grid-template-columns:minmax(0,2fr) minmax(260px,1fr);gap:16px"><div><div class="tc-stage" id="tcStage"><div class="screen-hint">Spielbild</div><div id="tcLayer"></div></div><p class="xs mut mt">Tasten ziehen zum Verschieben, antippen zum Bearbeiten. Im Spiel sendet jede Taste den belegten Tastencode an die DOS-Laufzeit (getestet). Konsolen nutzen das eingebaute Touch-Gamepad von EmulatorJS.</p></div>' +
      '<div class="card"><h3>' + (b ? 'Taste „' + esc(b.label) + '“' : 'Taste wählen') + '</h3>' + (b ? '<label class="f">Beschriftung<input id="tbL" value="' + esc(b.label) + '"></label><label class="f">Tastencode<select id="tbK">' + RRP.Controls.KEYS.map(function (k) { return '<option value="' + k + '"' + (k === b.key ? ' selected' : '') + '>' + esc(RRP.Controls.label(k)) + ' (' + k + ')</option>'; }).join('') + '</select></label>' +
        '<label class="f">Größe<input id="tbS" type="range" min="40" max="110" value="' + (b.s || 64) + '"></label><div class="row" style="gap:8px"><button class="btn pri" data-act="saveBtn">Übernehmen</button><button class="btn dng" data-act="delBtn">Entfernen</button></div>' : '<p class="mut sm">Tippe im Feld links auf eine Taste.</p>') +
      '<hr style="border-color:#222a3b;margin:16px 0"><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" data-act="addBtn">＋ Taste</button><button class="btn" data-act="renameProfile">Umbenennen</button><button class="btn" data-act="dupProfile">Duplizieren</button>' + (p.builtin ? '' : '<button class="btn dng" data-act="delProfile">Profil löschen</button>') + '</div>' +
      '<h3 class="mt">Bluetooth-Controller</h3><div class="tw"><table>' + Object.keys(RRP.Controls.GP_NAMES).map(function (i) { return '<tr><td class="xs">' + esc(RRP.Controls.GP_NAMES[i]) + '</td><td><select data-gp="' + i + '"><option value="">–</option>' + RRP.Controls.KEYS.map(function (k) { return '<option value="' + k + '"' + ((p.gamepad || {})[i] === k ? ' selected' : '') + '>' + esc(RRP.Controls.label(k)) + '</option>'; }).join('') + '</select></td></tr>'; }).join('') + '</table></div><p class="xs mut">Linker Stick = Pfeiltasten. Verbundene Controller: <span id="gpN">–</span></p></div></div>';
    return h;
  };
  App.mounts.controls = function (el) {
    var p = RRP.Controls.get(CS.id), layer = App.$('#tcLayer', el); if (!p || !layer) return;
    RRP.Controls.render(layer, p, { edit: true, onChange: function (b, moved) { if (!moved) { CS.sel = b.id; App.render(); } else RRP.Controls.save(p); } });
    App.$$('[data-gp]', el).forEach(function (s) { s.onchange = function () { p.gamepad = p.gamepad || {}; if (s.value) p.gamepad[s.dataset.gp] = s.value; else delete p.gamepad[s.dataset.gp]; RRP.Controls.save(p); }; });
    var n = App.$('#gpN', el); if (n && navigator.getGamepads) n.textContent = Array.prototype.filter.call(navigator.getGamepads(), Boolean).map(function (g) { return g.id; }).join(', ') || 'keine (Taste am Controller drücken)';
  };
  App.actions.pickProfile = function (el) { CS.id = el.dataset.id; CS.sel = null; App.render(); };
  App.actions.saveBtn = function () { var p = RRP.Controls.get(CS.id), b = p.buttons.filter(function (x) { return x.id === CS.sel; })[0]; b.label = App.$('#tbL').value.slice(0, 12) || b.label; b.key = App.$('#tbK').value; b.s = +App.$('#tbS').value; RRP.Controls.save(p).then(function () { App.toast('Gespeichert'); App.render(); }); };
  App.actions.delBtn = function () { var p = RRP.Controls.get(CS.id); p.buttons = p.buttons.filter(function (x) { return x.id !== CS.sel; }); CS.sel = null; RRP.Controls.save(p).then(function () { App.render(); }); };
  App.actions.addBtn = function () { var p = RRP.Controls.get(CS.id), id = RRP.uid('b'); p.buttons.push({ id: id, label: 'Neu', key: 'Space', x: 50, y: 50, s: 64 }); CS.sel = id; RRP.Controls.save(p).then(function () { App.render(); }); };
  App.actions.newProfile = async function () { var n = await App.ask('Neues Steuerungsprofil', 'Name', 'Mein Profil'); if (!n) return; var p = await RRP.Controls.save({ id: RRP.uid('p_'), name: n, scope: 'dos', buttons: JSON.parse(JSON.stringify(RRP.Controls.DEFAULTS[0].buttons)), gamepad: Object.assign({}, RRP.Controls.DEFAULTS[0].gamepad) }); CS.id = p.id; App.render(); };
  App.actions.dupProfile = async function () { var s = RRP.Controls.get(CS.id), p = JSON.parse(JSON.stringify(s)); p.id = RRP.uid('p_'); p.name = s.name.replace(/ \(Entwurf\)/, '') + ' – Kopie'; delete p.builtin; delete p.draft; await RRP.Controls.save(p); CS.id = p.id; App.render(); };
  App.actions.renameProfile = async function () { var p = RRP.Controls.get(CS.id), n = await App.ask('Profil umbenennen', 'Name', p.name); if (n) { p.name = n; await RRP.Controls.save(p); App.render(); } };
  App.actions.delProfile = async function () { if (!await App.confirm('Profil löschen?', 'Das Steuerungsprofil wird entfernt.', 'Löschen', true)) return; await RRP.Controls.remove(CS.id); CS.id = null; App.render(); };

  /* ======================= Storage Manager ======================= */
  App.views.storage = function () {
    var h = hdr('Speicher & Backup', 'Wie viel Platz belegt ist, Sicherung und Aufräumen', '<button class="btn" data-act="backupExport">⬇ Backup exportieren</button><label class="btn">⬆ Backup wiederherstellen<input type="file" id="bkIn" accept=".json,application/json" hidden></label>');
    if (!S.ready || S.error) return h + notReady();
    h += '<div class="grid g2 mb"><div class="card"><h3>Speicher</h3><div id="stQuota"><span class="spin"></span></div></div><div class="card"><h3>Schutz vor Löschung</h3><div id="stPersist"><span class="spin"></span></div><p class="xs mut mt">Als Home-Bildschirm-App gilt Safaris 7-Tage-Löschregel nicht. Persistenter Speicher wird zusätzlich angefragt.</p></div></div>';
    h += '<div class="card mb"><div class="row mb"><h3>Spiele im Tresor</h3><span class="sp"></span><button class="btn sm" data-act="verifyAll">🔍 Alle Dateien prüfen</button></div><div class="tw"><table><tr><th>Spiel</th><th>Größe</th><th>Spielstände</th><th>Integrität</th></tr>' +
      S.games.slice().sort(function (a, b) { return b.size - a.size; }).map(function (g) { return '<tr><td>' + esc(g.title) + '</td><td>' + RRP.fmtSize(g.size) + '</td><td id="sv_' + g.id + '">…</td><td>' + (g.integrity ? '<span class="chip ' + (g.integrity.ok ? 'ok' : 'bad') + '">' + (g.integrity.ok ? 'OK' : 'Abweichung') + ' · ' + App.ago(g.integrity.at) + '</span>' : '<span class="chip gray">ungeprüft</span>') + '</td></tr>'; }).join('') + '</table></div></div>';
    h += '<div class="card mb"><h3>Bereinigung</h3><div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn" data-act="cleanSaves">Alte Spielstände (über 5 je Spiel) löschen</button><button class="btn" data-act="cleanCache">Laufzeit-Cache leeren</button><button class="btn" data-act="cleanLog">Protokoll leeren</button></div><p class="xs mut mt">Originale werden hier nie gelöscht – nur über „Spiel löschen“ mit Bestätigung.</p></div>';
    h += '<div class="card"><h3>Protokoll</h3><div class="list timeline">' + (S.log.length ? S.log.slice(0, 40).map(function (l) { return '<div class="li"><span class="chip ' + (l.type === 'error' ? 'bad' : l.type === 'ok' ? 'ok' : l.type === 'warn' ? 'warn' : 'gray') + '">' + App.ago(l.t) + '</span><span class="sm">' + esc(l.msg) + '</span></div>'; }).join('') : '<div class="empty">Leer.</div>') + '</div></div>';
    return h;
  };
  App.mounts.storage = async function (el) {
    var e = await RRP.storage.estimate(), cb = await RRP.storage.cacheBytes(), q = App.$('#stQuota', el);
    if (q) q.innerHTML = e && e.quota ? '<div class="meter"><i style="width:' + Math.min(100, e.usage / e.quota * 100).toFixed(1) + '%"></i></div><div class="kv mt"><div>Belegt</div><div>' + RRP.fmtSize(e.usage) + '</div><div>Quote (vom Browser)</div><div>' + RRP.fmtSize(e.quota) + '</div><div>Frei</div><div>' + RRP.fmtSize(e.quota - e.usage) + '</div><div>davon Cache</div><div>' + (cb ? RRP.fmtSize(cb.total) : '–') + '</div><div>Speichertechnik</div><div>' + esc(S.backend) + (RRP.opfs.supported ? (RRP.opfs.writable ? ' (createWritable)' : ' (Worker + SyncAccessHandle)') : '') + '</div></div>' + (e.usage / e.quota > 0.85 ? '<p class="chip bad mt">Speicher fast voll – neue Importe werden abgelehnt.</p>' : '') : 'Quote nicht ermittelbar.';
    var p = await RRP.storage.persisted(), pe = App.$('#stPersist', el);
    if (pe) pe.innerHTML = p === null ? 'Vom Browser nicht unterstützt.' : p ? '<span class="chip ok">Persistent – wird nicht automatisch gelöscht</span>' : '<span class="chip warn">Nicht persistent</span> <button class="btn sm" data-act="persistReq">Anfragen</button>';
    var sv = await RRP.idb.all('saves'); S.games.forEach(function (g) { var c = App.$('#sv_' + g.id, el); if (c) { var m = sv.filter(function (s) { return s.gameId === g.id; }); c.textContent = m.length + ' (' + RRP.fmtSize(m.reduce(function (a, s) { return a + s.size; }, 0)) + ')'; } });
    var bk = App.$('#bkIn', el); if (bk) bk.onchange = async function () { var f = bk.files[0]; bk.value = ''; if (!f) return; try { var n = await RRP.backup.restore(JSON.parse(await f.text())); App.toast(n + ' Einträge wiederhergestellt'); App.render(); } catch (err) { App.toast('Backup ungültig: ' + err.message, 'err'); } };
  };
  App.actions.persistReq = async function () { var ok = await RRP.storage.persist(); App.toast(ok ? 'Speicher ist jetzt persistent' : 'Vom Browser abgelehnt (Home-Bildschirm-App nutzen)', ok ? '' : 'err'); App.render(); };
  App.actions.verifyAll = async function (el) { el.disabled = true; for (var i = 0; i < S.games.length; i++) { el.textContent = 'Prüfe ' + (i + 1) + '/' + S.games.length; await RRP.verify(S.games[i].id); } App.toast('Prüfung abgeschlossen'); App.render(); };
  App.actions.cleanSaves = async function () { var sv = await RRP.idb.all('saves'), by = {}, n = 0; sv.sort(function (a, b) { return b.t - a.t; }).forEach(function (s) { by[s.gameId] = (by[s.gameId] || 0) + 1; if (by[s.gameId] > 5) { RRP.idb.del('saves', s.id); n++; } }); App.toast(n + ' alte Spielstände gelöscht'); App.render(); };
  App.actions.cleanCache = async function () { if (!await App.confirm('Laufzeit-Cache leeren?', 'Die Emulatoren müssen danach mit Internet neu geladen werden, bevor sie offline funktionieren.', 'Leeren', true)) return; await caches.delete('retro-rt-v1'); App.toast('Cache geleert'); App.render(); };
  App.actions.cleanLog = async function () { await RRP.idb.clear('log'); S.log = []; App.render(); };

  /* ---------- Backup ---------- */
  function b64(buf) { var u = new Uint8Array(buf), s = '', C = 0x8000; for (var i = 0; i < u.length; i += C) s += String.fromCharCode.apply(null, u.subarray(i, i + C)); return btoa(s); }
  function unb64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; }
  RRP.backup = {
    make: async function () {
      var saves = (await RRP.idb.all('saves')).map(function (s) { var c = Object.assign({}, s); c.data = b64(s.data); return c; });
      return { app: 'RETRO REVIVAL AI', kind: 'platform-backup', version: 1, exported: new Date().toISOString(), games: await RRP.idb.all('games'), files: await RRP.idb.all('files'), reports: await RRP.idb.all('reports'), saves: saves, profiles: await RRP.idb.all('profiles'),
        note: 'Enthält Metadaten, Berichte, Spielstände und Steuerungsprofile. Originaldateien sind wegen der Größe nicht enthalten – bei Bedarf einzeln exportieren (Spiel → Dateien → ⬇).' };
    },
    restore: async function (j) {
      if (!j || j.kind !== 'platform-backup') throw new Error('keine RETRO-REVIVAL-Plattformsicherung'); var n = 0;
      for (var i = 0; i < (j.games || []).length; i++) { var g = j.games[i]; if (!RRP.game(g.id)) { g.install = 'Wiederhergestellt – Originaldateien fehlen, bitte neu importieren'; g.runtime = g.runtime || null; } else continue; await RRP.idb.put('games', g); RRP.state.games.push(g); n++; }
      for (var k = 0; k < (j.reports || []).length; k++) { if (!RRP.state.reports[j.reports[k].gameId]) { await RRP.idb.put('reports', j.reports[k]); RRP.state.reports[j.reports[k].gameId] = j.reports[k]; n++; } }
      for (var s = 0; s < (j.saves || []).length; s++) { var sv = j.saves[s]; if (!await RRP.idb.get('saves', sv.id)) { sv.data = unb64(sv.data); await RRP.idb.put('saves', sv); n++; } }
      for (var p = 0; p < (j.profiles || []).length; p++) { if (!RRP.Controls.get(j.profiles[p].id)) { await RRP.Controls.save(j.profiles[p]); n++; } }
      await RRP.log('Backup wiederhergestellt: ' + n + ' Einträge', 'ok'); RRP.changed('games'); return n;
    }
  };
  App.actions.backupExport = async function () { var j = await RRP.backup.make(); download('retro-revival-backup-' + new Date().toISOString().slice(0, 10) + '.json', new Blob([JSON.stringify(j)], { type: 'application/json' })); RRP.log('Backup exportiert (' + j.games.length + ' Spiele, ' + j.saves.length + ' Spielstände)', 'ok'); };

  /* ======================= Offline Center ======================= */
  App.views.offline = function () {
    var on = navigator.onLine;
    var h = hdr('Offline', 'Was ohne Internet läuft – und was nicht', '<span class="chip ' + (on ? 'ok' : 'warn') + '"><span class="dot"></span>' + (on ? 'Online' : 'Offline') + '</span>');
    h += '<div class="grid g2 mb"><div class="card" style="border-color:rgba(61,220,132,.35)"><h3>🟢 LOKAL (ohne Internet)</h3><ul class="sm">' + ['Oberfläche (App-Shell, Service Worker)', 'Spielebibliothek, Berichte, Notizen, Cover', 'Lokale Spielstände', 'Kompatible lokale Laufzeiten (DOS, Konsolen) – nach einmaligem Laden', 'Offline-Spiele aus dem Tresor', 'Einstellungen, Steuerungsprofile', 'Import, Analyse, Storage Manager, Backup'].map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul></div>' +
      '<div class="card" style="border-color:rgba(249,200,14,.35)"><h3>🟡 ONLINE (nur bei Bedarf)</h3><ul class="sm">' + ['Externe KI-Anfragen (eigener Schlüssel, optional)', 'Neue Metadaten-Vorschläge', 'App-Updates', 'Externe Recherche, Links zu Quellen', 'Erstes Laden der Laufzeiten'].map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul><p class="xs mut">Die App braucht beim Start keine Verbindung zu einem KI-Anbieter und ist ohne KI vollständig bedienbar.</p></div></div>';
    h += '<div class="card mb"><h3>Status</h3><div class="kv" id="offKv"><div>Prüfe …</div><div></div></div><div class="row mt" style="gap:8px;flex-wrap:wrap"><button class="btn pri" data-act="cacheRuntimes">⬇ Laufzeiten offline verfügbar machen</button><button class="btn" data-act="checkUpdate">↻ Nach Update suchen</button></div></div>';
    return h;
  };
  App.mounts.offline = async function (el) {
    var reg = navigator.serviceWorker ? await navigator.serviceWorker.getRegistration() : null, keys = global.caches ? await caches.keys() : [], rt = 0;
    if (global.caches) { var all = []; RUNTIMES.forEach(function (r) { all = all.concat(r.files); }); for (var i = 0; i < all.length; i++) if (await caches.match(all[i], { ignoreSearch: true })) rt++; RRP._rtCached = rt + '/' + all.length; }
    var kv = App.$('#offKv', el); if (!kv) return;
    kv.innerHTML = [['App-Version', VERSION], ['Service Worker', reg ? (reg.active ? 'aktiv' : 'installiert') + (reg.waiting ? ' · Update wartet' : '') : 'nicht registriert (nur über https / Home-Bildschirm)'], ['Caches', keys.join(', ') || '–'], ['Laufzeitdateien im Cache', RRP._rtCached || '–'], ['Als App installiert', (global.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone ? 'ja' : 'nein – Safari → Teilen → Zum Home-Bildschirm']].map(function (r) { return '<div>' + r[0] + '</div><div>' + esc(r[1]) + '</div>'; }).join('');
  };
  App.actions.checkUpdate = async function () {
    var reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (!reg) return App.toast('Kein Service Worker', 'err');
    await reg.update(); if (reg.waiting) { reg.waiting.postMessage('skipWaiting'); App.toast('Update wird installiert …'); setTimeout(function () { location.reload(); }, 800); } else App.toast('App ist aktuell');
  };
  global.addEventListener('online', function () { if (App.state.view === 'offline') App.render(); });
  global.addEventListener('offline', function () { if (App.state.view === 'offline') App.render(); });
})(window);
