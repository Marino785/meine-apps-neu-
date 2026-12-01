# Phase 9 – Testbericht (02.12.2026)

| Bereich | Wie getestet | Ergebnis |
|---|---|---|
| Analyse-Pipeline auf GitHub | Echter Lauf `test-u1` (Twitch-Clip, ohne KI-Schlüssel) | ✓ Import, Transkript, Fallback-Auswahl, 2 Clips in 9:16 + 1:1, QA, Release + Daten-Branch (2:31 min) |
| Studio-Render auf GitHub | Echter Lauf (Text, Farbe, Zoom, Position) | ✓ Version 2 im Release und im Daten-Branch (57 s) |
| Agenten mit Gemini + Grok | Lokal mit simulierten Anbietern (OpenAI-Format, Grok antwortet mit ```json```) | ✓ Routing, Zweitmeinung, Bildanalyse, Content, Wortkorrektur, QA + 1 Überarbeitung, Verbrauch, KI-Regie |
| Gemini + Grok echt | – | **Nicht getestet**: keine Schlüssel in dieser Umgebung. In der App: Einstellungen → „Verbindung testen“ |
| Formate/Layouts | Lokal an echtem Twitch-Material | ✓ Gaming-Split, Sprecher, Fit; 9:16, 1:1, 16:9; Hook-Text, Smart Zoom, synchrone Untertitel |
| Lange VODs | Lokal, 30-Min.-Ausschnitt (erst Ton, dann Clip-Abschnitte) | ✓ |
| Oberfläche | Playwright gegen simuliertes GitHub, iPad 1024×1366 und iPhone 390×844 | ✓ Einrichtung, Secret-Verschlüsselung (gegen libsodium geprüft), Quellenerkennung, Start, Fortschritt, Clips, Kandidaten, Transkript, Agenten, Exporte, Umbenennen, Studio (Teilen, Löschen, Undo/Redo, Text, Zoom, Untertitel), Render-/KI-Aufträge, Versionen, Upload, keine Querscroll-Fehler, keine JS-Fehler |
| Fehlerfälle | Leere Schnittliste, ungültige Clip-ID, YouTube-Sperre, Kanal statt VOD | ✓ verständliche Meldung, nichts überschrieben |
