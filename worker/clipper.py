#!/usr/bin/env python3
"""ClipKraft Auto – Link rein, Clips raus.
Läuft auf dem GitHub-Rechner (oder lokal). Schritte:
  fetch      Video/Audio vom Link laden (Twitch-VODs, Twitch-Clips, direkte Video-Links)
  transcribe Spracherkennung mit Wortzeiten (faster-whisper, 99 Sprachen)
  select     KI (Gemini) wählt die besten Momente, vergibt Viral-Score, Titel und Post-Text
  render     Hochformat 1080x1920: Gesichtserkennung -> Layout (Sprecher / Gaming-Split / Fit), Untertitel
Alle Zwischenergebnisse liegen in --work, die fertigen Dateien in --work/out.
Einstellungen kommen als JSON in der Umgebungsvariable OPTS, der Link in URL.
"""
import json, os, re, subprocess, sys, math, time, urllib.request, shutil

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('WORK', os.path.abspath('work'))
OUT = os.path.join(WORK, 'out')
os.makedirs(OUT, exist_ok=True)
OPTS = {'clips': 6, 'min': 20, 'max': 60, 'lang': 'auto', 'layout': 'auto', 'captions': True, 'color': 'FF2A2A',
        'from': None, 'to': None, 'model': 'small', 'title_overlay': False}
try: OPTS.update(json.loads(os.environ.get('OPTS') or '{}'))
except Exception as e: print('OPTS ungültig:', e)
URL = (os.environ.get('URL') or '').strip()
META = os.path.join(WORK, 'meta.json')

def log(*a): print(*a, flush=True)
def sh(cmd, **kw):
    log('$', ' '.join(cmd) if isinstance(cmd, list) else cmd)
    return subprocess.run(cmd, check=True, **kw)
def jload(p, d=None):
    try: return json.load(open(p))
    except Exception: return d
def jsave(p, o): json.dump(o, open(p, 'w'), ensure_ascii=False, indent=1)
def ts(s): s = int(s); return f'{s//3600}:{s%3600//60:02d}:{s%60:02d}' if s >= 3600 else f'{s//60}:{s%60:02d}'

# ---------------------------------------------------------------- 1. Laden
ALLOWED = re.compile(r'^https?://', re.I)
def fetch():
    if not ALLOWED.match(URL): raise SystemExit('Bitte einen http(s)-Link angeben.')
    if re.search(r'(youtube\.com|youtu\.be)/', URL, re.I):
        log('Hinweis: YouTube blockiert GitHub-Rechner häufig ("not a bot"). Versuche es trotzdem …')
    info = json.loads(subprocess.run(['yt-dlp', '-J', '--no-warnings', '--no-playlist', URL], capture_output=True, text=True, check=True).stdout)
    dur = float(info.get('duration') or 0)
    a = float(OPTS['from'] or 0) * 60; b = float(OPTS['to'] or 0) * 60 or dur
    if dur and b > dur: b = dur
    meta = {'url': URL, 'title': info.get('title') or 'Video', 'uploader': info.get('uploader') or info.get('channel') or '',
            'duration': dur, 'range': [a, b], 'extractor': info.get('extractor_key', ''), 'full': False}
    sect = ['--download-sections', f'*{a}-{b}'] if (a > 0 or (dur and b < dur)) else []
    # Kurze Videos komplett in guter Qualität, lange erst nur den Ton (schnell) und später gezielt die Clip-Stellen
    if not dur or (b - a) <= 25 * 60:
        sh(['yt-dlp', '--no-warnings', '--no-progress', '--no-playlist', '-f', 'bv*[height<=1080]+ba/b[height<=1080]/b', '--merge-output-format', 'mp4', *sect,
            '-o', os.path.join(WORK, 'src.%(ext)s'), URL])
        src = [f for f in os.listdir(WORK) if f.startswith('src.')][0]
        meta['src'] = os.path.join(WORK, src); meta['full'] = True
        sh(['ffmpeg', '-v', 'error', '-y', '-i', meta['src'], '-vn', '-ac', '1', '-ar', '16000', os.path.join(WORK, 'audio.wav')])
    else:
        sh(['yt-dlp', '--no-warnings', '--no-progress', '--no-playlist', '-f', 'audio_only/ba/worst', *sect, '-o', os.path.join(WORK, 'aud.%(ext)s'), URL])
        aud = [f for f in os.listdir(WORK) if f.startswith('aud.')][0]
        sh(['ffmpeg', '-v', 'error', '-y', '-i', os.path.join(WORK, aud), '-vn', '-ac', '1', '-ar', '16000', os.path.join(WORK, 'audio.wav')])
    # Offset: Zeiten in audio.wav beginnen bei 0 = Sekunde a im Original
    meta['offset'] = a if sect else 0.0
    jsave(META, meta); log('Geladen:', meta['title'], ts(dur), 'Abschnitt', ts(a), '-', ts(b))

# ---------------------------------------------------------------- 2. Spracherkennung
def transcribe():
    from faster_whisper import WhisperModel
    meta = jload(META)
    model = WhisperModel(OPTS.get('model') or 'small', device='cpu', compute_type='int8', cpu_threads=os.cpu_count() or 4)
    lang = None if OPTS.get('lang') in (None, '', 'auto') else OPTS['lang']
    import numpy as np, wave
    with wave.open(os.path.join(WORK, 'audio.wav')) as wf: audio = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    segs, info = model.transcribe(audio, language=lang, word_timestamps=True, vad_filter=True,
                                  vad_parameters={'min_silence_duration_ms': 400}, beam_size=1, condition_on_previous_text=False)
    words, lines, t0 = [], [], time.time()
    for s in segs:
        ws = [{'w': w.word.strip(), 's': round(w.start, 2), 'e': round(w.end, 2)} for w in (s.words or []) if w.word.strip()]
        words += ws
        lines.append({'s': round(s.start, 2), 'e': round(s.end, 2), 't': s.text.strip()})
        if len(lines) % 50 == 0: log(f'… {ts(s.end)} transkribiert ({time.time()-t0:.0f}s)')
    meta['lang'] = info.language
    jsave(META, meta); jsave(os.path.join(WORK, 'words.json'), words); jsave(os.path.join(WORK, 'lines.json'), lines)
    log(f'{len(words)} Wörter, Sprache {info.language}')

# ---------------------------------------------------------------- Lautstärke-Spitzen (Hype-Momente im Gaming)
def loudness():
    import numpy as np
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(WORK, 'audio.wav'), '-f', 's16le', '-ac', '1', '-ar', '4000', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768
    n = len(x) // 4000
    if n == 0: return []
    rms = np.sqrt((x[:n * 4000].reshape(n, 4000) ** 2).mean(axis=1) + 1e-9)
    db = 20 * np.log10(rms)
    base = np.median(db)
    return [round(float(v - base), 1) for v in db]

# ---------------------------------------------------------------- 3. KI-Auswahl
def gemini(prompt):
    key = os.environ.get('GEMINI_API_KEY', '').strip()
    if not key: return None
    base = os.environ.get('GEMINI_BASE', 'https://generativelanguage.googleapis.com/v1beta/openai')
    hdr = {'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'}
    model = 'gemini-flash-latest'
    try:
        req = urllib.request.Request(base + '/models', headers=hdr)
        ids = [m['id'].replace('models/', '') for m in json.load(urllib.request.urlopen(req, timeout=30)).get('data', [])]
        if model not in ids:
            c = sorted([i for i in ids if re.match(r'^gemini-[\d.]+-flash(-preview)?$', i)], key=lambda i: -float(re.findall(r'[\d.]+', i)[0]))
            if c: model = c[0]
    except Exception as e: log('Modellliste:', e)
    body = {'model': model, 'messages': [{'role': 'user', 'content': prompt}], 'response_format': {'type': 'json_object'}, 'temperature': 0.4}
    for attempt in range(4):
        try:
            req = urllib.request.Request(base + '/chat/completions', data=json.dumps(body).encode(), headers=hdr)
            r = json.load(urllib.request.urlopen(req, timeout=300))
            txt = r['choices'][0]['message']['content']
            txt = re.sub(r'```(json)?', '', txt).strip()
            log('KI-Modell:', model); return json.loads(txt[txt.find('{'):txt.rfind('}') + 1])
        except urllib.error.HTTPError as e:
            msg = e.read().decode()[:300]; log('Gemini-Fehler', e.code, msg)
            if e.code in (429, 500, 503): time.sleep(20 * (attempt + 1)); continue
            if e.code == 400 and 'response_format' in body: body.pop('response_format'); continue
            return None
        except Exception as e:
            log('Gemini-Fehler', e); time.sleep(10)
    return None

def select():
    meta = jload(META); words = jload(os.path.join(WORK, 'words.json'), []); lines = jload(os.path.join(WORK, 'lines.json'), [])
    loud = loudness()
    n, lo, hi = int(OPTS['clips']), float(OPTS['min']), float(OPTS['max'])
    total = len(loud)
    peaks = sorted(range(len(loud)), key=lambda i: -loud[i])
    top, used = [], set()
    for i in peaks:
        if any(abs(i - j) < 20 for j in used): continue
        used.add(i); top.append(i)
        if len(top) >= 25: break
    tr = '\n'.join(f"[{ts(l['s'])}] {l['t']}" for l in lines)
    if len(tr) > 400000: tr = tr[:400000] + '\n[… gekürzt]'
    prompt = f"""Du bist ein Profi-Editor für virale Kurzvideos (TikTok, Reels, Shorts), wie Klap oder OpusClip.
Video: "{meta['title']}" von {meta.get('uploader') or 'unbekannt'} ({meta.get('extractor')}). Sprache: {meta.get('lang')}.
Finde die {n} besten, in sich geschlossenen Momente mit {int(lo)}–{int(hi)} Sekunden Länge.
Kriterien: starker Hook in den ersten 3 Sekunden, Emotion/Lacher/Überraschung/Action, verständlich ohne Kontext, sauberer Anfang und Ende (ganze Sätze).
Bei Gaming-Streams zählen auch laute Hype-Momente. Lautstärke-Spitzen (Sekunde: dB über Durchschnitt): {', '.join(f'{ts(i)}:+{loud[i]}' for i in sorted(top))}
Antworte NUR mit JSON: {{"clips":[{{"start":Sekunden,"end":Sekunden,"score":0-100,"title":"kurzer Clip-Titel","hook":"2-5 Wörter für das Vorschaubild","caption":"Post-Text mit 3-6 passenden Hashtags","reason":"warum viral"}}]}}
Zeiten in Sekunden ab Videobeginn. Score = realistische Viral-Chance, nicht alles über 80. Schreibe Titel/Texte in der Sprache des Videos.

TRANSKRIPT:
{tr}"""
    res = gemini(prompt)
    clips = (res or {}).get('clips') or []
    if not clips:
        log('Keine KI-Auswahl (kein Gemini-Schlüssel oder Fehler) – nutze Lautstärke + Sprechdichte.')
        for i in top:
            s = max(0, i - lo * 0.4); clips.append({'start': s, 'end': min(total, s + (lo + hi) / 2), 'score': int(min(95, 50 + loud[i] * 3)),
                                                     'title': f'Highlight {ts(i + meta.get("offset", 0))}', 'hook': 'Krasser Moment', 'caption': '#gaming #twitch #clips', 'reason': 'lauter Moment'})
    # an Wortgrenzen ausrichten, Länge begrenzen, Überschneidungen entfernen
    def snap_start(t):
        c = [w['s'] for w in words if w['s'] >= t - 1.5 and w['s'] <= t + 1.5]
        return min(c, key=lambda x: abs(x - t)) - 0.15 if c else t
    def snap_end(t):
        c = [w['e'] for w in words if w['e'] >= t - 1.5 and w['e'] <= t + 2.5]
        return min(c, key=lambda x: abs(x - t)) + 0.35 if c else t
    out = []
    for c in sorted(clips, key=lambda c: -float(c.get('score') or 0)):
        try: s, e = float(c['start']), float(c['end'])
        except Exception: continue
        s, e = max(0, snap_start(s)), snap_end(e)
        if e - s < lo * 0.6: e = s + lo
        if e - s > hi + 5: e = s + hi
        if total: e = min(e, total)
        if e - s < 5 or any(not (e <= o['start'] or s >= o['end']) for o in out): continue
        c.update(start=round(s, 2), end=round(e, 2)); out.append(c)
        if len(out) >= n: break
    jsave(os.path.join(WORK, 'clips.json'), out)
    for c in out: log(f"{c['score']:>3}  {ts(c['start'])}-{ts(c['end'])}  {c.get('title')}")

# ---------------------------------------------------------------- 4. Rendern
def faces_in(path, t0, t1, step=0.5):
    import cv2
    det = cv2.FaceDetectorYN.create(os.path.join(HERE, 'face_detection_yunet_2023mar.onnx'), '', (320, 320), 0.75, 0.3, 50)
    cap = cv2.VideoCapture(path); W = cap.get(cv2.CAP_PROP_FRAME_WIDTH); H = cap.get(cv2.CAP_PROP_FRAME_HEIGHT)
    res, t = [], t0
    while t < t1:
        cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000); ok, fr = cap.read()
        if not ok: t += step; continue
        sc = 640 / fr.shape[1]; small = cv2.resize(fr, (640, int(fr.shape[0] * sc)))
        det.setInputSize((small.shape[1], small.shape[0])); _, f = det.detect(small)
        fs = [] if f is None else [(x / sc, y / sc, w / sc, h / sc, float(s)) for x, y, w, h, *_, s in f]
        res.append((t - t0, fs)); t += step
    cap.release()
    return res, W, H

def plan_layout(samples, W, H, want):
    import numpy as np
    allf = [(t, f) for t, fs in samples for f in fs]
    cover = sum(1 for _, fs in samples if fs) / max(1, len(samples))
    small = [f for _, f in allf if f[2] < W * 0.14]
    big = [f for _, f in allf if f[2] >= W * 0.14]
    cam = None
    if small:
        xs = np.array([f[0] + f[2] / 2 for f in small]); ys = np.array([f[1] + f[3] / 2 for f in small])
        mx, my = np.median(xs), np.median(ys)
        near = [f for f in small if abs(f[0] + f[2] / 2 - mx) < W * 0.06 and abs(f[1] + f[3] / 2 - my) < H * 0.08]
        if len(near) >= len(samples) * 0.35:
            fw = np.median([f[2] for f in near]); fh = np.median([f[3] for f in near])
            cw = min(W * 0.5, fw * 3.4); ch = cw / (1080 / 640)
            cx = min(max(mx - cw / 2, 0), W - cw); cy = min(max(my - ch * 0.45, 0), H - ch)
            cam = [int(cx), int(cy), int(cw) // 2 * 2, int(ch) // 2 * 2]
    layout = want
    if want == 'auto':
        if cam and len(big) < len(samples) * 0.3: layout = 'gaming'
        elif cover > 0.4 and big: layout = 'speaker'
        else: layout = 'fit'
    if layout == 'gaming' and not cam: layout = 'fit'
    track = []
    if layout == 'speaker':
        for t, fs in samples:
            fs2 = [f for f in fs if f[2] >= W * 0.06]
            if fs2:
                f = max(fs2, key=lambda f: f[2] * f[3]); track.append((t, f[0] + f[2] / 2))
        if not track: layout = 'fit'
    return layout, cam, track

def crop_x_expr(track, W, H, dur):
    cw = int(H * 9 / 16) // 2 * 2
    if not track: return cw, str((W - cw) // 2)
    pts, last = [], None
    for t, x in track:  # glätten + Totzone, damit das Bild nicht zittert
        x = min(max(x - cw / 2, 0), W - cw)
        if last is None or abs(x - last) > W * 0.05: last = x if last is None else last * 0.35 + x * 0.65
        pts.append((t, last))
    keep = [pts[0]] + [p for i, p in enumerate(pts[1:], 1) if abs(p[1] - pts[i - 1][1]) > 1 or i == len(pts) - 1]
    keep = keep[:90]
    e = f'{keep[-1][1]:.0f}'
    for (t0, x0), (t1, x1) in reversed(list(zip(keep, keep[1:]))):
        dt = max(0.01, t1 - t0)
        e = f'if(lt(t,{t1:.2f}),{x0:.0f}+({x1 - x0:.0f})*min(1,(t-{t0:.2f})/{min(dt, 0.6):.2f}),{e})'
    return cw, f'if(lt(t,{keep[0][0]:.2f}),{keep[0][1]:.0f},{e})'

def ass_color(hexrgb): return '&H00%s%s%s' % (hexrgb[4:6], hexrgb[2:4], hexrgb[0:2])
def write_ass(path, words, layout, color):
    hi = ass_color(color.upper())
    y = {'gaming': 690, 'speaker': 1380, 'fit': 1450}[layout]
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: W,Montserrat,82,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,7,3,5,60,60,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    def t(s): s = max(0, s); return f'{int(s//3600)}:{int(s%3600//60):02d}:{s%60:05.2f}'
    chunks, cur = [], []
    for w in words:
        cur.append(w)
        if len(cur) >= 3 or len(' '.join(x['w'] for x in cur)) > 16 or re.search(r'[.!?,]$', w['w']):
            chunks.append(cur); cur = []
    if cur: chunks.append(cur)
    ev = []
    for ci, ch in enumerate(chunks):
        end_chunk = chunks[ci + 1][0]['s'] if ci + 1 < len(chunks) else ch[-1]['e'] + 0.4
        end_chunk = min(end_chunk, ch[-1]['e'] + 0.6)
        for wi, w in enumerate(ch):
            ws = w['s'] if wi else min(w['s'], ch[0]['s'])
            we = ch[wi + 1]['s'] if wi + 1 < len(ch) else end_chunk
            if we <= ws: continue
            txt = ' '.join((('{\\c%s\\fscx108\\fscy108}' % hi) + clean(x['w']) + '{\\c&H00FFFFFF&\\fscx100\\fscy100}') if j == wi else clean(x['w']) for j, x in enumerate(ch))
            pop = '{\\an5\\pos(540,%d)%s}' % (y, '\\fscx88\\fscy88\\t(0,90,\\fscx100\\fscy100)' if wi == 0 else '')
            ev.append(f'Dialogue: 0,{t(ws)},{t(we)},W,,0,0,0,,{pop}{txt}')
    open(path, 'w').write(head + '\n'.join(ev) + '\n')
def clean(w): return re.sub(r'[{}\\]|[,.;:]+$', '', w).upper()

def render():
    meta = jload(META); clips = jload(os.path.join(WORK, 'clips.json'), []); words = jload(os.path.join(WORK, 'words.json'), [])
    off = meta.get('offset', 0.0); fonts = os.path.join(HERE, 'fonts'); results = []
    for i, c in enumerate(clips, 1):
        name = f'clip_{i:02d}'; s, e = c['start'], c['end']; dur = e - s
        log(f'--- {name}: {ts(s + off)}–{ts(e + off)} ({dur:.0f}s) {c.get("title")}')
        if meta['full']:
            seg = os.path.join(WORK, name + '_src.mp4')
            sh(['ffmpeg', '-v', 'error', '-y', '-ss', f'{s:.2f}', '-i', meta['src'], '-t', f'{dur:.2f}', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-c:a', 'aac', '-b:a', '192k', seg])
        else:
            seg = os.path.join(WORK, name + '_src.mp4')
            sh(['yt-dlp', '--no-warnings', '--no-progress', '-f', 'bv*[height<=1080]+ba/b[height<=1080]/b', '--merge-output-format', 'mp4', '--force-keyframes-at-cuts',
                '--download-sections', f'*{s + off:.2f}-{e + off:.2f}', '-o', seg, meta['url']])
        samples, W, H = faces_in(seg, 0, dur)
        layout, cam, track = plan_layout(samples, W, H, OPTS.get('layout') or 'auto')
        log('Layout:', layout, 'Facecam:', cam)
        cw_ = [dict(w, s=w['s'] - s, e=w['e'] - s) for w in words if w['s'] >= s - 0.05 and w['e'] <= e + 0.2]
        ass = os.path.join(WORK, name + '.ass')
        if OPTS.get('captions', True): write_ass(ass, cw_, layout, str(OPTS.get('color') or 'FF2A2A'))
        sub = f",subtitles='{ass}':fontsdir='{fonts}'" if OPTS.get('captions', True) and cw_ else ''
        if layout == 'gaming':
            x, y, w, h = cam
            gw = int(H * 1080 / 1280) // 2 * 2
            fc = (f'[0:v]crop={w}:{h}:{x}:{y},scale=1080:640:flags=lanczos,setsar=1[top];'
                  f'[0:v]crop={gw}:{H}:(iw-{gw})/2:0,scale=1080:1280:flags=lanczos,setsar=1[bot];'
                  f'[top][bot]vstack,format=yuv420p{sub}[v]')
        elif layout == 'speaker':
            cw, xe = crop_x_expr(track, W, H, dur)
            fc = f"[0:v]crop={cw}:{H}:'{xe}':0,scale=1080:1920:flags=lanczos,setsar=1,format=yuv420p{sub}[v]"
        else:
            fc = ('[0:v]split[a][b];[a]scale=-2:1920,crop=1080:1920,boxblur=28:2,eq=brightness=-0.18[bg];'
                  '[b]scale=1080:-2:flags=lanczos[fg];[bg][fg]overlay=0:(H-h)/2,setsar=1,format=yuv420p' + sub + '[v]')
        mp4 = os.path.join(OUT, name + '.mp4')
        sh(['ffmpeg', '-v', 'error', '-y', '-i', seg, '-filter_complex', fc, '-map', '[v]', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21',
            '-r', '30', '-c:a', 'aac', '-b:a', '160k', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-movflags', '+faststart', mp4])
        jpg = os.path.join(OUT, name + '.jpg')
        sh(['ffmpeg', '-v', 'error', '-y', '-ss', f'{min(1.5, dur / 3):.2f}', '-i', mp4, '-frames:v', '1', '-vf', 'scale=540:-2', '-q:v', '4', jpg])
        results.append({'file': name + '.mp4', 'thumb': name + '.jpg', 'start': round(s + off, 2), 'end': round(e + off, 2), 'duration': round(dur, 1),
                        'score': int(c.get('score') or 0), 'title': c.get('title', ''), 'hook': c.get('hook', ''), 'caption': c.get('caption', ''),
                        'reason': c.get('reason', ''), 'layout': layout, 'size': os.path.getsize(mp4)})
        try: os.remove(seg)
        except Exception: pass
    jsave(os.path.join(OUT, 'result.json'), {'job': os.environ.get('JOB', ''), 'url': meta['url'], 'title': meta['title'], 'uploader': meta.get('uploader'),
                                             'lang': meta.get('lang'), 'created': int(time.time()), 'opts': OPTS, 'clips': results})
    log(f'{len(results)} Clips fertig.')

if __name__ == '__main__':
    step = sys.argv[1] if len(sys.argv) > 1 else 'all'
    steps = {'fetch': fetch, 'transcribe': transcribe, 'select': select, 'render': render}
    for k in (steps if step == 'all' else [step]): steps[k]()
