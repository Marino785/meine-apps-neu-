# Mitgelieferte Drittsoftware (unverändert, aus npm)

Diese Dateien werden lokal ausgeliefert, damit die Laufzeiten offline funktionieren. Es sind **keine ROMs, Konsolen-BIOS-Dateien, Betriebssysteme oder kommerziellen Spiele** enthalten. Einzige mitgelieferte Spiele: Freedoom Phase 1 und 2 (frei, BSD-Lizenz). (SeaBIOS ist eine freie PC-Firmware, kein urheberrechtlich geschütztes Hersteller-BIOS.)

| Komponente | Version | Lizenz | Quelltext |
|---|---|---|---|
| js-dos (Player) + emulators (DOSBox-WASM, libzip-WASM) | 8.5.4 | GPL-2.0 | https://github.com/caiiiycuk/js-dos · npm `js-dos@8.5.4` |
| EmulatorJS (Frontend, Loader, Kompressions-Helfer) | 4.2.3 | GPL-3.0 (`emulatorjs/LICENSE-GPL-3.0.txt`) | https://github.com/EmulatorJS/EmulatorJS · npm `@emulatorjs/emulatorjs@4.2.3` |
| Core FCEUmm (NES) | 4.2.3 | GPL-2.0 | https://github.com/libretro/libretro-fceumm · npm `@emulatorjs/core-fceumm` |
| Core Snes9x (SNES) | 4.2.3 | Snes9x-Lizenz (nicht kommerziell) | https://github.com/libretro/snes9x · npm `@emulatorjs/core-snes9x` |
| Core Gambatte (GB/GBC) | 4.2.3 | GPL-2.0 | https://github.com/libretro/gambatte-libretro · npm `@emulatorjs/core-gambatte` |
| Core mGBA (GBA) | 4.2.3 | MPL-2.0 | https://github.com/libretro/mgba · npm `@emulatorjs/core-mgba` |
| Core Genesis Plus GX (MD/SMS/GG) | 4.2.3 | nicht kommerziell (GPGX-Lizenz) | https://github.com/libretro/Genesis-Plus-GX · npm `@emulatorjs/core-genesis_plus_gx` |
| v86 (x86-PC-Emulator, `libv86.js`, `v86.wasm`) | 0.5.494 | BSD-2-Clause (`v86/LICENSE-BSD-2.txt`) | https://github.com/copy/v86 · npm `v86@0.5.494` |
| SeaBIOS / VGABIOS (`v86/seabios.bin`, `v86/vgabios.bin`) | aus dem v86-Repository | LGPL-3.0 | https://github.com/coreboot/seabios · https://github.com/copy/v86/tree/master/bios |
| Core PrBoom (Doom-Engine) | 4.2.3 | GPL-2.0 | https://github.com/libretro/libretro-prboom · npm `@emulatorjs/core-prboom` |
| Freedoom: Phase 1 + 2 (Spielinhalte, `../free/freedoom/`) | 0.13.0 | BSD-3-Clause (`free/freedoom/COPYING.txt`, Mitwirkende: `CREDITS.txt`) | https://github.com/freedoom/freedoom |
| nipplejs, socket.io-client (in EmulatorJS enthalten) | – | MIT | über EmulatorJS |

Die Cores werden von EmulatorJS gebaut (https://github.com/EmulatorJS/build). RETRO REVIVAL AI ist ein privates, nicht kommerzielles Projekt; der eigene Quelltext liegt offen in diesem Repository.
