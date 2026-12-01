# Phase 1 – Bestandsaufnahme (Stand 01.12.2026)

## Gehostete Apps (GitHub Pages, `marino785.github.io/meine-apps-neu-/`)

| App | Pfad | Kern | Datenhaltung | KI |
|---|---|---|---|---|
| Danny ClipKraft | `clipkraft/` | Lokaler Editor: Upload aus Datei, Highlight-Erkennung per Lautstärke, Reframing 9:16/1:1/4:5/16:9 mit Bewegungsverfolgung, Whisper im Browser (Wortzeiten, SRT), Wort-für-Wort-Untertitel, Pausen-Schnitt, Audio-Kompressor, Musikgenerator (5 Stimmungen) + eigene Musik mit Ducking, Qualitätsprüfung, Thumbnail, Veröffentlichungspaket, Autopilot, KI-Chat „Produzent“ (Werkzeuge) + „Brainstorming“ | nur im Arbeitsspeicher | FreeAI im Browser (Schlüssel im Gerät) |
| ClipKraft Auto | `auto/` | Link → GitHub-Actions-Rechner → Clips (Release) | localStorage + Releases | Gemini serverseitig (Secret) |
| RETRO REVIVAL AI | `retro/` | Spiele-Engine/Analyzer (nicht Teil von Ultra) | localStorage | FreeAI |

Rechner: `.github/workflows/clips.yml` + `worker/clipper.py` (yt-dlp, faster-whisper small, Gemini-Auswahl, YuNet-Gesichtserkennung, Layouts Sprecher/Gaming-Split/Fit, ASS-Untertitel, loudnorm, Upload als Release `job-<id>`, Ergebnis-JSON im Release-Text).

## Getestet und funktionsfähig
- Twitch-VODs und -Clips laden auf GitHub-Rechnern (echter Lauf 30.11., 2 Clips in ~2 Min.).
- Gaming-Split mit Facecam-Erkennung, Sprecher-Tracking, synchrone Untertitel (lokal an echtem Material geprüft).
- Lange VODs: erst Ton, dann gezielt Clip-Abschnitte (lokal mit 30-Min.-Ausschnitt geprüft).
- Secret-Verschlüsselung (libsodium sealed box) gegen libsodium verifiziert.

## Fehler und Einschränkungen
1. **YouTube** blockiert GitHub-Rechner („Sign in to confirm you're not a bot“). Umgehung (Cookies, Proxys) ist nicht zulässig → Upload anbieten.
2. **Release-Downloads** haben kein CORS → Ergebnisse müssen im Release-Text (API, CORS ok) stehen; Videos laufen per `<video src>`.
3. **Upload aus dem Browser** zu Release-Assets geht nicht (uploads.github.com ohne CORS). Möglich: Git-Blob/Contents-API bis ~95 MB.
4. ClipKraft Auto: keine Bearbeitung nach dem Rendern, nur 1 KI-Anbieter, keine Qualitätskontrolle, keine Kandidatenliste, keine Kosten-/Verbrauchsanzeige, nur 9:16.
5. Danny ClipKraft: KI-Schlüssel liegen im Browser (widerspricht der neuen Sicherheitsvorgabe für die Pipeline; bleibt als optionaler lokaler Modus).
6. Der GitHub-Zugangstoken liegt zwangsläufig im Gerät (ohne eigenen Server nicht vermeidbar). Er ist auf genau dieses Repo beschränkt.
7. Ergebnisse liegen in einem öffentlichen Repo (Releases sind öffentlich abrufbar).
8. Sprecher-Diarisierung (wer spricht) ist ohne zusätzliche Modelle/Tokens (pyannote) nicht verfügbar; umgesetzt ist Gesichtserkennung/aktive Bildposition.
