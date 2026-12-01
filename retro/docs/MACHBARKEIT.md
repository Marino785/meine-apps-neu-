# RETRO REVIVAL AI – Machbarkeitsanalyse & Entwicklungsplan

Stand: 2. Dezember 2026 · Zielgerät: iPad Pro 12,9″ (4. Gen., 2020, Apple A12Z), iPadOS 26, Safari/WebKit, installierte Web-App (PWA)

Grundsatz: Keine vorgetäuschte Kompatibilität. „Spielbar“ (Status A) erst nach echtem Start- **und** Funktionstest auf dem Gerät.

---

## Phase 1 – Bestandsaufnahme

**Vorhandene App (vor dieser Version):** eine Datei `retro/index.html` (≈ 360 KB) mit
- eigener 2D-Engine (RRE), QA-Modul, Levelgenerator, Asset Studio, Agent Center, Legal Center, KI-Assistent (eigener Gratis-Schlüssel),
- Byte-Analyzer für PC-Spieldateien (PE/NE/LE/MZ, ZIP, ISO-9660-Stammverzeichnis, CUE, Kopierschutz-Signaturen) – führt nie etwas aus,
- Datenhaltung in `localStorage` (max. ≈ 240 KB je Eintrag) → **ungeeignet für Spieldateien**,
- PWA mit Service Worker (Offline-Start der Oberfläche).

**Fehlte:** echte Laufzeit für fremde Spiele, Spiele-Tresor für große Dateien, Import mit Originalschutz, Spielstände, Touch-Steuerung für fremde Spiele, Speicherverwaltung.

Alle bestehenden Funktionen bleiben erhalten (Bereich „Spieleentwicklung“ in der Navigation).

## Phase 2 – Technische Machbarkeit (die 10 Fragen)

1. **Windows-Programme im iPad-Browser?** Nicht direkt. iPadOS erlaubt keine fremden nativen x86-Binärprogramme. Möglich ist nur Vollemulation eines x86-PCs in WebAssembly (v86, DOSBox-X, Boxedwine). Für Windows 9x ohne 3D theoretisch möglich, für 3D-Spiele derzeit nicht praktikabel.
2. **WebAssembly / WASI:** WebAssembly läuft in Safari mit JIT-Übersetzung des WASM-Codes. Emulatoren im Browser können aber selbst keinen eigenen JIT für Gast-Code nutzen (außer v86, das WASM-Blöcke erzeugt). WASI ist für Browser-Apps nicht relevant (kein Dateisystem-/Prozesszugriff außerhalb der Sandbox).
3. **Emulatoren mit iPadOS/Safari-Unterstützung:** js-dos (DOSBox/DOSBox-X), EmulatorJS (libretro-Cores; Safari 17+, iOS-18.2/18.3-Problem in 18.4 behoben), v86. Getestet in dieser App: js-dos (DOSBox) und EmulatorJS (FCEUmm) in Chromium.
4. **DOS / Win95 / Win98 / XP:** DOS: ja (js-dos). Win 3.x/95/98: experimentell über DOSBox-X oder v86 mit eigener Windows-Lizenz, ohne Direct3D-Beschleunigung (DOSBox-X: 3dfx-Voodoo-Emulation). XP: nicht praktikabel.
5. **Grafik-APIs lokal:** VGA/SVGA (DOS), Konsolen-Videochips → Canvas/WebGL. DirectDraw/Direct3D: keine Übersetzung im Browser verfügbar, außer innerhalb vollemulierter PCs.
6. **DirectX-Übersetzung:** Wine/DXVK/WineD3D brauchen einen nativen Host. Im Browser nur Boxedwine (Direct3D experimentell, langsam) oder Forschungs-Forks von v86 (OpenGL-Pfad, kein D3D).
7. **WebGPU / WebGL / Canvas:** WebGL2 und Canvas stabil in Safari; WebGPU in Safari 26 verfügbar, aber kein Emulator nutzt es für D3D-Übersetzung.
8. **iPadOS-Sandbox:** kein Zugriff auf Laufwerke/CD, keine nativen Prozesse, Dateien nur über die Dateien-App (Dateiauswahl). Ordnerauswahl in Safari nicht zuverlässig → Mehrfachauswahl/ZIP.
9. **CD-Images / virtuelle Laufwerke:** ISO/BIN/CUE werden im Tresor gespeichert, als ISO-9660 gelesen (auch Raw-2352) und in DOSBox als Laufwerk D: eingebunden (`imgmount`).
10. **Offline:** App-Shell, Bibliothek, Spielstände und die gebündelten Laufzeiten (einmal geladen, im Service-Worker-Cache) funktionieren ohne Internet – automatisch getestet.

**Speicher:** Home-Bildschirm-Apps erhalten in WebKit dieselbe Ursprungs-Quote wie Browser-Apps (bis ≈ 60 % des Speichers) und sind von Safaris 7-Tage-Löschregel ausgenommen. Die App fragt zusätzlich persistenten Speicher an und prüft vor jedem Import die freie Quote (200 MB Reserve).

## Kompatibilitätsmatrix

| Plattform / Laufzeit | Architektur | Grafik | Sound | Eingabe | Speicher | Offline | iPad | Lizenz | Aufwand |
|---|---|---|---|---|---|---|---|---|---|
| DOS – js-dos 8 (DOSBox WASM) | x86 16/32 emuliert | VGA/SVGA → Canvas | SB16/AdLib → Web Audio | Tastatur, Maus, Touch, Gamepad | Bundle + FS-Diff | ja | **ja** | GPL-2.0 | integriert |
| Konsolen – EmulatorJS 4.2 | NES/SNES/GB/GBA/MD/SMS/GG | WebGL2/1 | Web Audio | Touch-Gamepad, Gamepad API | ROM + Save States | ja | **ja** | GPL-3.0 + Cores | integriert |
| Win 3.x – DOSBox-X | x86 emuliert | VGA/SVGA | SB16 | Maus/Tastatur | eigene Win-3.1-Installation | möglich | teilweise | GPL-2.0 + Win-Lizenz | mittel |
| Win 95/98 – DOSBox-X | x86 ohne JIT | 2D, Voodoo-Emulation | SB16 | Maus/Tastatur | eigenes Win9x-Image | möglich | experimentell | GPL-2.0 + Win-Lizenz | hoch |
| Win 95/98/XP – v86 | x86 (P4) | VGA/VBE, **kein 3D** | SB16 | Maus/Tastatur | Disk-Image | möglich | experimentell | BSD-2 | hoch |
| Boxedwine (Wine in WASM) | x86 ohne JIT | OpenGL/D3D experimentell | teilweise | Maus/Tastatur | FS-Image | möglich | experimentell | GPL | sehr hoch |
| Wine/Proton nativ | x86-Host | D3D→GL/Vulkan | ja | ja | – | – | **nein** | LGPL | unmöglich auf iPadOS |
| QEMU / UTM SE | x86 ohne JIT | kein 3D (Win9x) | ja | ja | App-Container | ja | eigene App | GPL/Apache | nicht im Browser |
| Cloud-Gaming/Remote | – | – | – | – | – | nein | ausgeschlossen | – | Vorgabe |

**Gewählte Architektur:** installierbare PWA · lokaler Spiele-Tresor (OPFS, Fallback IndexedDB) · gebündelte WASM-Laufzeiten (js-dos für DOS, EmulatorJS für Konsolen) · Service-Worker-Caches (App-Shell netzwerk-zuerst, Laufzeiten cache-zuerst) · KI optional.

## MechWarrior 3 (Original-PC-CD)

| Punkt | Befund | Nachweis |
|---|---|---|
| Erscheinung | Juni 1999, Zipper Interactive / MicroProse | dokumentiert |
| Betriebssystem | Windows 95/98, 32-Bit | dokumentiert |
| Hardware | empfohlen Pentium II 233, 64 MB RAM, 4×-CD, 3D-Karte | dokumentiert |
| Grafik | neue 3D-beschleunigte Engine (Direct3D) | dokumentiert |
| Sound/Eingabe | DirectSound/DirectInput vermutet – per Import-Analyse der EXE bestätigen | vermutet |
| CD-Struktur | wird beim Import gelesen (ISO-9660-Baum, AUTORUN.INF, SETUP.EXE, CAB, DirectX) | analysiert (beim Import) |
| Installation | Installer wird **nicht** ausgeführt; Installationsgröße daher nicht ermittelbar | – |
| Laufzeit auf dem iPad | keine Windows-/Direct3D-Laufzeit in Safari verfügbar | dokumentiert |

**Neue Erkenntnis (2. Dez. 2026):** Laut einem Spielerbericht hat MechWarrior 3 einen **Software-Renderer**, der ohne 3D-Karte läuft. Damit reicht im Prinzip ein reiner x86-PC ohne Grafikbeschleunigung.

**Umgesetzt:** experimenteller **Windows-9x-PC** in der App (v86, x86 in WebAssembly): Festplatte im Tresor (OPFS, blockweise gelesen), Sichern geänderter Blöcke, Schnellstart-Zustand, CD-Wechsel aus der Bibliothek, Bildschirm als Maus-Trackpad, Tasten-Overlay, Gamepad, MIPS-Anzeige. Automatisch getestet mit einem selbst geschriebenen Boot-Programm (Booten, Tastatur, Festplatte über Neustart hinweg, Schnellstart).

**Ergebnis ohne zugeordneten PC: D. Mit PC: E – noch nicht getestet.** Ob MW3 auf dem A12Z flüssig genug läuft, ist offen: Windows 98 + Software-Rendering auf einem emulierten Pentium ist rechenintensiv. Erst der Test auf dem iPad (MIPS-Anzeige, Funktionstest) entscheidet.

**Ehemaliges Ergebnis: D – technisch nicht unterstützt.** Der MW3-Kompatibilitätstest der App erzeugt nach dem Import den Bericht mit allen Prüfpunkten. Das Cockpit-Layout (Bewegung, Drehung, Ziel, Waffen, Menü, Karte, Status) ist im Touch Controller Studio als **Entwurf** angelegt und gilt nicht als funktionsfähig.

Weg zu „C“ oder besser (Forschung, nicht umgesetzt): Windows-98-Image des Nutzers in DOSBox-X (js-dos) mit Voodoo-Emulation testen und die tatsächliche Bildrate auf dem A12Z messen. Erst ein echter Start mit spielbarer Bildrate rechtfertigt einen anderen Status.

## Weitere Spielefamilien

| Familie | Einordnung | Lokal auf dem iPad |
|---|---|---|
| MechWarrior 2 (DOS) | DOS | ja, über DOS-Laufzeit (Titel genau angeben) |
| MechWarrior 3/4 | Windows, Direct3D | nein (D) |
| Borderlands 1–3 | Windows x86/x64, DX9–12 | nein (D) |
| Fallout 1/2 | Windows (DirectDraw) | nein in dieser App (Open-Source-Engine-Nachbauten existieren separat) |
| Fallout 3/NV | Windows, DX9 | nein (D) |
| Civilization I | DOS | ja, über DOS-Laufzeit |
| Civilization II–V | Windows | nein (D) |
| FIFA 13 PC | Windows, DX9, Online-Aktivierung | nein (D); Aktivierung wird nicht umgangen |

Bei unklarer Version fragt die App nach dem genauen Titel.

## Umsetzung (Phasen 3–9)

| Phase | Inhalt | Stand |
|---|---|---|
| 3 Lokale Plattform | Tresor (OPFS/IndexedDB), Import, Bibliothek, Storage Manager, Backup | umgesetzt, automatisch getestet |
| 4 Retro-Emulation | EmulatorJS (5 Cores), js-dos (DOSBox) offline gebündelt | umgesetzt, automatisch getestet |
| 5 Windows | Experimenteller Windows-9x-PC (v86) integriert | Boot/Eingabe/Sichern automatisch getestet; Windows 98 + MW3 auf dem iPad **ungetestet** |
| 6 MechWarrior 3 | Kompatibilitätstest + Bericht | umgesetzt (Ergebnis D) |
| 7 Touch Gaming | Controller Studio, Overlay → DOS-Tasten, Gamepad API | umgesetzt; Overlay automatisch getestet |
| 8 Qualität | Playwright-Tests: Import, Starttests, Eingabe, Spielstände, Offline, Hoch-/Querformat | umgesetzt (Chromium) |
| 9 Release | GitHub Pages | veröffentlicht |

**Offenes Hindernis:** Aus der Entwicklungsumgebung gibt es keinen Testzugang zum echten iPad. Alle Funktionen sind deshalb höchstens „automatisch getestet“, nicht „auf iPad getestet“. Der Funktionstest im Spiel (✓/✗) protokolliert echte Gerätetests im Spiel-Eintrag.

## Testmatrix (automatisch, Chromium/Playwright)

| Test | Ergebnis |
|---|---|
| Import ZIP (DOS), NES-ROM, ISO (MW3-Struktur), 300-MB-Datei | bestanden |
| OPFS-Schreiben, Prüfsumme, Integritätsprüfung | bestanden |
| DOS-Start (eigenes Testprogramm), Bild erkannt | bestanden |
| Touch-Taste → Tastendruck kommt im DOS-Programm an (Bildwechsel) | bestanden |
| DOS-Spielstand speichern und beim nächsten Start wiederherstellen | bestanden |
| NES-Start (eigenes Test-ROM), ≈ 55–60 FPS, Save State im Tresor | bestanden |
| Funktionstest-Bestätigung → Status A | bestanden |
| Alle Ansichten ohne Fehler (Quer- und Hochformat) | bestanden |
| Offline: App-Start, Bibliothek, NES- und DOS-Start aus Cache | bestanden |
| x86-PC (v86): Boot von Festplatte, Tastatur-Scancodes, Sichern + Kaltstart liest geänderte Daten, Schnellstart-Zustand, CD des Spiels eingelegt | bestanden |
| Bluetooth-Controller, 7Z/RAR, Windows-98-Installation, MechWarrior 3 | nicht getestet (keine Windows-CD/kein Spiel in der Testumgebung) |

## Quellen

- WebKit: Updates to Storage Policy – https://webkit.org/blog/14403/updates-to-storage-policy/
- MDN: Storage quotas and eviction criteria – https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
- js-dos – https://github.com/caiiiycuk/js-dos (GPL-2.0)
- EmulatorJS – https://github.com/EmulatorJS/EmulatorJS (GPL-3.0), RomM-Doku zu iOS 18.2–18.3
- v86 – https://github.com/copy/v86 (BSD-2), Diskussion #1611 (experimenteller OpenGL-Pfad)
- Boxedwine – https://github.com/danoon2/Boxedwine
- MW3 Software-Renderer: PCGamingWiki-Community, Thread „mechwarrior 4 software renderer“
- UTM SE (App Store, ohne JIT) und JIT unter iPadOS 26: MacRumors, libretro-Forum
- MechWarrior 3: Wikipedia, gamepressure.com (Systemanforderungen), GamesFirst-Test 1999, Giant Bomb
