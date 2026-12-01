# Meine Apps

RETRO REVIVAL AI und Danny ClipKraft als installierbare Web-Apps (iPad/iPhone: Safari → Teilen → Zum Home-Bildschirm).

- Laufen ohne Claude. Die KI läuft über eigene Schlüssel (Google Gemini, Groq, xAI Grok, OpenRouter), die nur im Browser des Geräts gespeichert werden.
- Im Repo sind keine Schlüssel und keine Nutzerdaten.

## ClipKraft Auto (Link rein, Clips raus)

- App: `auto/` – Twitch-VOD/-Clip oder direkten Video-Link einfügen, „Clips machen“ tippen.
- Rechner: `.github/workflows/clips.yml` + `worker/clipper.py` (GitHub Actions). Lädt das Video, transkribiert (faster-whisper),
  lässt Gemini die besten Momente wählen (Secret `GEMINI_API_KEY`), erkennt Gesicht/Facecam (Layouts Sprecher, Gaming-Split, Fit),
  brennt Untertitel ein und legt die Clips als Release `job-<id>` ab.
- YouTube blockiert GitHub-Rechner („not a bot“), dafür ClipKraft mit Datei-Upload nutzen.
- Schriften: Montserrat (SIL Open Font License). Gesichtserkennung: YuNet aus OpenCV Zoo (MIT).

## ClipKraft Ultra (aktuelle Haupt-App)

`ultra/` vereint ClipKraft Auto und Danny ClipKraft: Command Center (Link → Produktion), Project Hub, Studio Ultra
(Mehrspur-Timeline, Undo/Redo, Versionen, KI-Regie), Einstellungen (GitHub, Gemini/Grok als Secrets, Modelle, Budget, Test, Verbrauch).
Rechner: `.github/workflows/ultra.yml` + `worker/ultra.py`. Daten (JSON) im Branch `data`, Videos in Releases `job-<id>`,
Uploads im Branch `uploads`. Details: `docs/ARCHITEKTUR.md`, Bestand und Grenzen: `docs/AUDIT.md`.
