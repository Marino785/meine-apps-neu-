# Phase 2 – Zielarchitektur ClipKraft Ultra

Leitlinie: keine zusätzliche Infrastruktur und keine neuen Konten. Alles läuft im vorhandenen GitHub-Repo.

```
iPad/iPhone/Desktop (PWA, GitHub Pages)            GitHub (Server)
┌─────────────────────────────┐  REST (Token, nur dieses Repo)  ┌──────────────────────────────┐
│ Command Center · Project Hub│ ─────────────────────────────▶ │ Actions = Warteschlange+Worker│
│ Studio Ultra · Einstellungen│   workflow_dispatch(mode,…)    │  ultra.yml → worker/ultra.py  │
│ localStorage: Projekte,     │ ◀───────────────────────────── │ Secrets: GEMINI_API_KEY,      │
│ Versionen, Einstellungen    │   Releases (Clips, Proxy, JSON)│          XAI_API_KEY          │
│ Lokales Studio (clipkraft/) │   Branch uploads/ (≤95 MB)     │ Releases = Datei-/Videospeicher│
└─────────────────────────────┘                                └──────────────────────────────┘
```

* **Hintergrundjobs/Warteschlange:** GitHub Actions (`ultra.yml`, Modi `analyze`, `render`, `edit`, `ping`). Parallelität und Abbruch über Actions.
* **Rendering-Worker:** `worker/ultra.py` (ffmpeg, faster-whisper, OpenCV YuNet).
* **KI serverseitig:** Gemini (Analyse, Highlights, Qualität, Texte, multimodal über Vorschaubilder) und xAI Grok (Zweitmeinung, Hooks, kreative Texte, Kritik). Modell-Routing mit Fallback, Budget (max. Aufrufe/Tokens pro Job), Verbrauchsprotokoll.
* **Speicher:** Release `job-<id>` je Projekt; Versionen als Release `job-<id>-v<n>`; Uploads im Branch `uploads`.
* **Authentifizierung:** Fine-grained Token (nur dieses Repo; Actions/Contents/Secrets). Nur der Repo-Besitzer kann Jobs starten (`if: github.actor == github.repository_owner`).
* **Fehlerprotokollierung:** Job-Protokoll in Actions + `error`/`log` im Ergebnis-JSON.

## Datenmodell

```jsonc
// result.json (Release-Text von job-<id>)
{ "v": 2, "job": "…", "source": {"kind":"twitch_vod","url":"…","title":"…","channel":"…","duration":7200,"lang":"de"},
  "usage": {"gemini":{"calls":6,"in":120000,"out":9000},"xai":{"calls":2,"in":30000,"out":4000},"budget":{"maxCalls":40}},
  "agents": [{"agent":"highlight","provider":"gemini","model":"…","ms":8123,"ok":true}],
  "candidates": [ {"id":"k01","start":812.4,"end":851.0,"title":"…","description":"…","hook":"…","category":"lustig",
                   "transcript":"…","reason":"…","scores":{"hook":17,"entertainment":18,"clarity":16,"dynamics":12,"standalone":13,"platform":8},
                   "total":84,"second":{"provider":"xai","total":78,"note":"…"},"conflict":false,"selected":true} ],
  "clips": [ {"id":"c01","cand":"k01","rank":1,"file":"c01_916.mp4","formats":{"916":"c01_916.mp4","169":"c01_169.mp4"},"thumb":"c01.jpg",
              "proxy":"c01_proxy.mp4","edl":"c01_edl.json","title":"…","texts":{"tiktok":"…","shorts":"…","reels":"…","youtube":"…"},
              "qa":{"passed":true,"checks":[{"id":"sentence_end","ok":true}],"verdict":"…","revised":false},"layout":"gaming","duration":38.5} ] }
```

EDL (Schnittliste, Grundlage für Studio und Render): Quellfenster, Segmente (Jump-Cuts), Layout, Facecam/Tracking, Untertitel-Stil + Wortkorrekturen, Texteinblendungen, Zooms, Lautstärke, Format.

## Grenzen (dokumentiert, nicht vorgetäuscht)
* YouTube: Erkennung + Upload-Angebot statt Download.
* Upload ≤ 95 MB über die Git-API; größere Dateien im lokalen Studio.
* KI-Änderungen im Studio laufen als Hintergrundjob (ca. 1–2 Min.), weil es keinen eigenen Server gibt.
* Veröffentlichung auf Plattformen nur manuell (Teilen/Speichern), keine automatische Veröffentlichung.
