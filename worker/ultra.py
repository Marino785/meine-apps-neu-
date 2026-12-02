#!/usr/bin/env python3
"""ClipKraft Ultra – Produktions-Pipeline (läuft auf GitHub Actions, lokal testbar).

Modi (Umgebungsvariable MODE):
  analyze  Link/Upload -> Import -> Transkript -> Agenten (Analyse, Highlights, Zweitmeinung, Inhalte)
           -> Schnittlisten (EDL) -> Render -> Qualitätskontrolle (+1 Überarbeitung) -> Rangliste
  render   Eine EDL aus dem Studio rendern (neue Version, Original bleibt erhalten)
  edit     KI ändert eine EDL nach Anweisung ("Mach den Einstieg dynamischer …") und rendert sie
  ping     Verbindungstest Gemini + Grok

Ausgaben:  $WORK/out/*      -> Release-Dateien (Videos, Vorschaubilder, Quell-Fenster, Proxys)
           $WORK/data/**    -> JSON für die App (Branch "data", per API mit CORS lesbar)
Schritte als Unterbefehle, damit die App den Fortschritt je Schritt sieht.
"""
import json, os, re, subprocess, sys, time, math, shutil, glob, base64, urllib.request, urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
WORK = os.environ.setdefault('WORK', os.path.abspath('work'))
OUT = os.path.join(WORK, 'out'); os.makedirs(OUT, exist_ok=True)
JOB = os.environ.get('JOB', 'local')
DATA = os.path.join(WORK, 'data', 'jobs', JOB); os.makedirs(DATA, exist_ok=True)
REPO = os.environ.get('GITHUB_REPOSITORY', 'Marino785/meine-apps-neu-')
import clipper as C  # bewährte Bausteine (Gesichter, Layout, Tracking, Lautstärke, Transkript)

DEFAULTS = {'clips': 8, 'candidates': 15, 'min': 20, 'max': 60, 'formats': ['916'], 'layout': 'auto', 'lang': 'auto',
            'captions': True, 'color': 'FF2A2A', 'keycolor': 'FFD400', 'capsize': 82, 'hookText': True, 'jumpcuts': True, 'zoom': True,
            'model': 'small', 'from': None, 'to': None, 'qa': True, 'second': True, 'maxRevisions': 1,
            'budget': {'calls': 40, 'tokens': 1500000}, 'models': {'gemini': 'auto', 'xai': 'auto'}}
def opts():
    o = json.loads(json.dumps(DEFAULTS))
    try: o.update(json.loads(os.environ.get('OPTS') or '{}'))
    except Exception as e: log('OPTS ungültig:', e)
    o['clips'] = max(1, min(20, int(o['clips']))); o['candidates'] = max(o['clips'], min(25, int(o['candidates'])))
    o['formats'] = [f for f in o.get('formats') or ['916'] if f in ('916', '169', '11')] or ['916']
    return o
O = opts()

def log(*a): print(*a, flush=True)
def sh(cmd, **kw):
    log('$', ' '.join(map(str, cmd))[:300]); return subprocess.run(cmd, check=True, **kw)
def jl(p, d=None):
    try: return json.load(open(p))
    except Exception: return d
def js(p, o):
    os.makedirs(os.path.dirname(p), exist_ok=True); json.dump(o, open(p, 'w'), ensure_ascii=False, indent=1)
def wkey(x): k = ('%.2f' % round(float(x), 2)).rstrip('0').rstrip('.'); return k if k not in ('', '-0') else '0'  # gleicher Schlüssel wie String() in der App
def ts(s): s = int(max(0, s)); return f'{s//3600}:{s%3600//60:02d}:{s%60:02d}' if s >= 3600 else f'{s//60}:{s%60:02d}'
STATE = os.path.join(WORK, 'state.json')
def state(): return jl(STATE, {'agents': [], 'usage': {}, 'events': []})
def save_state(s): js(STATE, s)
def event(kind, msg, **kw):
    s = state(); s['events'].append(dict(t=int(time.time()), kind=kind, msg=msg, **kw)); save_state(s); log(f'[{kind}] {msg}')

class Fail(Exception):
    def __init__(self, code, msg): super().__init__(msg); self.code = code

# ======================================================================== KI-Routing
PROV = {
    'gemini': {'base': os.environ.get('GEMINI_BASE', 'https://generativelanguage.googleapis.com/v1beta/openai'), 'env': 'GEMINI_API_KEY', 'vision': True},
    'xai': {'base': os.environ.get('XAI_BASE', 'https://api.x.ai/v1'), 'env': 'XAI_API_KEY', 'vision': True},
}
ROUTES = {  # Reihenfolge = Vorzug; Zweitmeinung braucht einen anderen Anbieter als die Erstmeinung
    'highlight': ['gemini', 'xai'], 'visual': ['gemini', 'xai'], 'second': ['xai', 'gemini'], 'content': ['xai', 'gemini'],
    'fixwords': ['gemini', 'xai'], 'qa': ['gemini', 'xai'], 'edit': ['gemini', 'xai'],
}
class Budget(Exception): pass
class LLM:
    def __init__(self):
        self.models = {}
        s = state(); self.usage = s.get('usage') or {}
    def has(self, p): return bool(os.environ.get(PROV[p]['env'], '').strip())
    def available(self): return [p for p in PROV if self.has(p)]
    def _req(self, p, path, body=None, timeout=300):
        key = os.environ[PROV[p]['env']].strip()
        req = urllib.request.Request(PROV[p]['base'] + path, data=json.dumps(body).encode() if body is not None else None,
                                     headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'})
        return json.load(urllib.request.urlopen(req, timeout=timeout))
    def model(self, p):
        if p in self.models: return self.models[p]
        want = (O.get('models') or {}).get(p) or 'auto'
        if want != 'auto': self.models[p] = want; return want
        m = {'gemini': 'gemini-flash-latest', 'xai': 'grok-4.3'}[p]
        try:
            ids = [x['id'].replace('models/', '') for x in self._req(p, '/models', timeout=30).get('data', [])]
            if p == 'gemini':  # feste Versionsnummer vor dem Alias (der Alias hing im Test)
                c = sorted([i for i in ids if re.match(r'^gemini-[\d.]+-flash$', i)], key=lambda i: -float(re.findall(r'[\d.]+', i)[0]))
                m = c[0] if c else (m if m in ids or not ids else next((i for i in ids if 'flash' in i), m))
            if p == 'xai':
                c = [i for i in ids if i.startswith('grok-') and not re.search(r'imag|tts|voice|embed|vision', i)]
                c.sort(key=lambda i: (-float((re.findall(r'(\d+(?:\.\d+)?)', i) or ['0'])[0]), 0 if 'fast' in i else 1))
                m = c[0] if c else m
        except Exception as e: log(f'Modellliste {p}:', e)
        self.models[p] = m; return m
    def candidates(self, p):
        """Reihenfolge der Modelle: konfiguriert/auto zuerst, dann schnellere Ausweichmodelle."""
        if p in getattr(self, '_cands', {}): return self._cands[p]
        self._cands = getattr(self, '_cands', {})
        first = self.model(p); out = [first]
        try:
            ids = [x['id'].replace('models/', '') for x in self._req(p, '/models', timeout=30).get('data', [])]
        except Exception: ids = []
        if p == 'gemini':
            nums = sorted([i for i in ids if re.match(r'^gemini-[\d.]+-flash$', i)], key=lambda i: -float(re.findall(r'[\d.]+', i)[0]))
            for m in nums[:2] + ['gemini-flash-lite-latest', 'gemini-flash-latest']:
                if (m in ids or not ids and m in pref) and m not in out: out.append(m)
        else:
            for m in [i for i in ids if i.startswith('grok-') and not re.search(r'imag|tts|voice|embed|vision', i)]:
                if m not in out: out.append(m)
        self._cands[p] = out[:4]; return self._cands[p]
    def spent(self):
        return sum(v.get('calls', 0) for v in self.usage.values()), sum(v.get('in', 0) + v.get('out', 0) for v in self.usage.values())
    def ask(self, task, prompt, images=None, exclude=None, temperature=0.4, max_tokens=None):
        """Liefert (json_obj, provider) oder (None, None). Fängt Ausfälle ab und wechselt den Anbieter."""
        order = [p for p in ROUTES[task] if self.has(p) and p != exclude]
        if not order: return None, None
        calls, toks = self.spent(); b = O['budget']
        if calls >= b['calls'] or toks >= b['tokens']:
            event('budget', f'Budget erreicht ({calls} Aufrufe, {toks} Tokens) – {task} übersprungen'); return None, None
        for p in order:
            content = prompt if not images else [{'type': 'text', 'text': prompt}] + [{'type': 'image_url', 'image_url': {'url': u}} for u in images]
            for mi, model in enumerate(self.candidates(p)):
                body = {'model': model, 'messages': [{'role': 'user', 'content': content}], 'temperature': temperature, 'response_format': {'type': 'json_object'}}
                if max_tokens: body['max_tokens'] = max_tokens
                nextmodel = False
                for attempt in range(2):
                    t0 = time.time()
                    try:
                        r = self._req(p, '/chat/completions', body, timeout=240)
                        u = r.get('usage') or {}; rec = self.usage.setdefault(p, {'calls': 0, 'in': 0, 'out': 0, 'errors': 0})
                        rec['calls'] += 1; rec['in'] += int(u.get('prompt_tokens') or 0); rec['out'] += int(u.get('completion_tokens') or 0)
                        txt = r['choices'][0]['message'].get('content') or ''
                        obj = parse_json(txt)
                        if mi: self.models[p] = model  # funktionierendes Ausweichmodell merken
                        self.models[p] = model; self._log(task, p, t0, True); return obj, p
                    except urllib.error.HTTPError as e:
                        msg = e.read().decode(errors='ignore')[:300]; self._err(p, task, t0, f'{model}: {e.code} {msg}')
                        if e.code == 400 and 'response_format' in body: body.pop('response_format'); continue
                        if e.code == 400 and images: body['messages'][0]['content'] = prompt; images = None; continue
                        if e.code in (401, 403): break
                        if e.code == 429 and attempt == 0: time.sleep(20); continue
                        nextmodel = e.code in (404, 429, 500, 502, 503, 504); break
                    except Exception as e:
                        self._err(p, task, t0, f'{model}: {str(e)[:200]}'); nextmodel = True; break
                if not nextmodel: break
        return None, None
    def _log(self, task, p, t0, ok, err=None):
        s = state(); s['agents'].append({'agent': task, 'provider': p, 'model': self.models.get(p), 'ms': int((time.time() - t0) * 1000), 'ok': ok, 'error': err})
        s['usage'] = self.usage; s.setdefault('models', {}).update({k: v for k, v in self.models.items() if v}); save_state(s)
    def _err(self, p, task, t0, msg):
        self.usage.setdefault(p, {'calls': 0, 'in': 0, 'out': 0, 'errors': 0})['errors'] = self.usage[p].get('errors', 0) + 1
        self._log(task, p, t0, False, msg); log(f'KI-Fehler {p}/{task}: {msg}')
def parse_json(t):
    s = re.sub(r'```(?:json)?', '', t or '').strip()
    try: return json.loads(s)
    except Exception: pass
    for a, b in (('{', '}'), ('[', ']')):
        i, j = s.find(a), s.rfind(b)
        if i >= 0 and j > i:
            try: return json.loads(s[i:j + 1])
            except Exception: pass
    raise ValueError('kein JSON')
AI = LLM()

# ======================================================================== Import-Engine
def detect(url):
    u = url.strip()
    if u.startswith('upload:'): return 'upload'
    if re.search(r'twitch\.tv/videos/\d+', u): return 'twitch_vod'
    if re.search(r'(clips\.twitch\.tv/|twitch\.tv/[^/]+/clip/)', u): return 'twitch_clip'
    if re.search(r'twitch\.tv/[^/?#]+/?$', u): return 'twitch_live'
    if re.search(r'(youtube\.com/(watch|shorts|live)|youtu\.be/)', u): return 'youtube'
    if re.search(r'kick\.com/', u): return 'kick'
    if re.search(r'\.(mp4|mov|m4v|webm|mkv)(\?|$)', u, re.I): return 'direct'
    return 'other'

def step_import():
    url = (os.environ.get('URL') or '').strip()
    if not re.match(r'^(https?://\S+|upload:[\w./-]+)$', url): raise Fail('bad_url', 'Ungültiger Link.')
    kind = detect(url); src = {'kind': kind, 'url': url}
    event('import', f'Quelle erkannt: {kind}')
    if kind == 'twitch_live': raise Fail('is_live', 'Das ist ein Kanal/Livestream. Bitte nach dem Stream den VOD-Link (twitch.tv/videos/…) verwenden.')
    if kind == 'upload':
        path = url.split(':', 1)[1].lstrip('/')
        if '..' in path: raise Fail('bad_url', 'Ungültiger Upload-Pfad.')
        src['download'] = f'https://raw.githubusercontent.com/{REPO}/uploads/{path}'; src['title'] = os.path.basename(path); src['channel'] = 'Upload'
    if kind in ('direct', 'upload'):
        dl = src.get('download') or url
        try:
            pr = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'json', dl], capture_output=True, text=True, timeout=120).stdout)
            src['duration'] = float(pr['format']['duration'])
        except Exception: raise Fail('unavailable', 'Datei ist nicht erreichbar oder kein Video.')
        src.setdefault('title', os.path.basename(url.split('?')[0]) or 'Video'); src.setdefault('channel', '')
    else:
        p = subprocess.run(['yt-dlp', '-J', '--no-warnings', '--no-playlist', url], capture_output=True, text=True, timeout=180)
        if p.returncode != 0:
            e = p.stderr
            if re.search(r'not a bot|Sign in to confirm', e): raise Fail('youtube_blocked', 'YouTube lässt den Cloud-Rechner nicht zu. Lade das Video stattdessen hoch (bis 95 MB) oder nutze das lokale Studio.')
            if re.search(r'(?i)private|subscriber|members|login|requires authentication|403', e): raise Fail('not_permitted', 'Das Video ist privat oder nur für Abonnenten. Ohne Berechtigung wird es nicht verarbeitet.')
            if re.search(r'(?i)not exist|unavailable|404|removed', e): raise Fail('unavailable', 'Video nicht gefunden oder nicht mehr verfügbar (Twitch-VODs laufen nach einiger Zeit ab).')
            raise Fail('import_failed', 'Import fehlgeschlagen: ' + e.strip().splitlines()[-1][:200] if e.strip() else 'Import fehlgeschlagen.')
        info = json.loads(p.stdout)
        if info.get('is_live') or info.get('live_status') == 'is_live': raise Fail('is_live', 'Livestreams können erst nach dem Ende verarbeitet werden.')
        src.update(title=info.get('title') or 'Video', channel=info.get('uploader') or info.get('channel') or '', duration=float(info.get('duration') or 0),
                   thumb=info.get('thumbnail'), extractor=info.get('extractor_key'))
    dur = src.get('duration') or 0
    a = float(O['from'] or 0) * 60; b = float(O['to'] or 0) * 60 or dur
    if dur: b = min(b, dur)
    if dur and a >= b: raise Fail('bad_range', 'Der gewählte Zeitraum ist leer.')
    if (b - a) > 5.5 * 3600: raise Fail('too_long', 'Mehr als 5,5 Stunden passen nicht in einen Rechner-Lauf. Bitte Zeitraum (ab/bis Minute) setzen.')
    src['range'] = [a, b]
    # Laden: kurze Quellen komplett, lange zuerst nur Ton
    sect = ['--download-sections', f'*{a}-{b}'] if (a > 0 or (dur and b < dur)) else []
    if kind in ('direct', 'upload'):
        sh(['ffmpeg', '-v', 'error', '-y', *(['-ss', str(a)] if a else []), *(['-to', str(b)] if sect else []), '-i', src.get('download') or url, '-c', 'copy', os.path.join(WORK, 'src.mp4')])
        src['full'] = True
    elif (b - a) <= 25 * 60:
        sh(['yt-dlp', '--no-warnings', '--no-progress', '--no-playlist', '-f', 'bv*[height<=1080]+ba/b[height<=1080]/b', '--merge-output-format', 'mp4', *sect, '-o', os.path.join(WORK, 'src.%(ext)s'), url])
        src['full'] = True
    else:
        sh(['yt-dlp', '--no-warnings', '--no-progress', '--no-playlist', '-f', 'audio_only/ba/worst', *sect, '-o', os.path.join(WORK, 'aud.%(ext)s'), url])
        src['full'] = False
    if src['full']:
        f = sorted(glob.glob(os.path.join(WORK, 'src.*')))[0]; src['src'] = f
        sh(['ffmpeg', '-v', 'error', '-y', '-i', f, '-vn', '-ac', '1', '-ar', '16000', os.path.join(WORK, 'audio.wav')])
    else:
        f = sorted(glob.glob(os.path.join(WORK, 'aud.*')))[0]
        sh(['ffmpeg', '-v', 'error', '-y', '-i', f, '-vn', '-ac', '1', '-ar', '16000', os.path.join(WORK, 'audio.wav')])
    src['offset'] = a if (sect or (kind in ('direct', 'upload') and a)) else 0.0
    js(os.path.join(WORK, 'meta.json'), dict(src, offset=src['offset'], full=src['full'], url=url))
    js(os.path.join(DATA, 'source.json'), {k: v for k, v in src.items() if k not in ('src',)})
    event('import', f"Importiert: {src.get('title')} ({ts(dur)}), Abschnitt {ts(a)}–{ts(b)}")

# ======================================================================== Transkript-Agent
def step_transcript():
    C.transcribe()  # schreibt words.json, lines.json, meta.lang (Zeiten relativ zum geladenen Abschnitt)
    words = jl(os.path.join(WORK, 'words.json'), []); lines = jl(os.path.join(WORK, 'lines.json'), [])
    meta = jl(os.path.join(WORK, 'meta.json')); off = meta.get('offset', 0)
    with open(os.path.join(DATA, 'transcript.txt'), 'w') as f:
        for l in lines: f.write(f"[{ts(l['s'] + off)}] {l['t']}\n")
    event('transcript', f'{len(words)} Wörter, Sprache {meta.get("lang")}')

# ======================================================================== Analyse-Agent (Signale) + Highlight-Agent + Zweitmeinung
WEIGHTS = {'hook': 20, 'entertainment': 20, 'clarity': 20, 'dynamics': 15, 'standalone': 15, 'platform': 10}
CATS = ['lustig', 'überraschung', 'reaktion', 'aussage', 'diskussion', 'wendung', 'interaktion', 'action']

def signals():
    loud = C.loudness(); words = jl(os.path.join(WORK, 'words.json'), [])
    n = len(loud); rate = [0] * (n + 1)
    for w in words:
        i = int(w['s'])
        if 0 <= i <= n: rate[i] += 1
    scene = []
    meta = jl(os.path.join(WORK, 'meta.json'))
    if meta.get('full') and n < 3 * 3600:
        try:
            r = subprocess.run(['ffmpeg', '-v', 'info', '-i', meta['src'], '-vf', 'scale=160:-2,fps=2,scdet=threshold=12', '-an', '-f', 'null', '-'], capture_output=True, text=True, timeout=1800)
            scene = [float(m) for m in re.findall(r'lavfi\.scd\.time: ([\d.]+)', r.stderr)]
        except Exception as e: log('Szenenwechsel:', e)
    return loud, rate, scene

def snap(start, end, lines, words):
    """Anfang auf Satzanfang, Ende auf Satzende legen (nie mitten im Satz)."""
    if not lines: return start, end
    def is_end(t): return bool(re.search(r'[.!?…]["\')]?$', t.strip()))
    cand_s = [l for i, l in enumerate(lines) if abs(l['s'] - start) <= 6 and (i == 0 or is_end(lines[i - 1]['t']) or l['s'] - lines[i - 1]['e'] > 0.8)]
    s = min(cand_s, key=lambda l: abs(l['s'] - start))['s'] if cand_s else min(lines, key=lambda l: abs(l['s'] - start))['s']
    cand_e = [l for l in lines if abs(l['e'] - end) <= 8 and l['e'] > s + 5 and is_end(l['t'])]
    e = min(cand_e, key=lambda l: abs(l['e'] - end))['e'] if cand_e else min([l for l in lines if l['e'] > s + 5] or lines, key=lambda l: abs(l['e'] - end))['e']
    # genau auf Wortgrenzen
    ws = [w for w in words if w['s'] >= s - 0.05]; we = [w for w in words if w['e'] <= e + 0.05]
    if ws: s = ws[0]['s']
    if we: e = we[-1]['e']
    return round(max(0, s - 0.12), 2), round(e + 0.3, 2)

def excerpt(words, s, e, n=900):
    t = ' '.join(w['w'] for w in words if s <= w['s'] <= e); return t if len(t) <= n else t[:n] + ' …'

def total_of(sc):
    return int(sum(max(0, min(WEIGHTS[k], float(sc.get(k) or 0))) for k in WEIGHTS))

def highlight_prompt(meta, chunk, sig, k, lo, hi):
    return f"""Du bist der HIGHLIGHT-AGENT von ClipKraft Ultra, ein erfahrener Editor für virale Kurzvideos.
Video: "{meta.get('title')}" von {meta.get('channel') or 'unbekannt'} ({meta.get('kind')}), Sprache {meta.get('lang')}.
Analysiere den folgenden Abschnitt VOLLSTÄNDIG und finde bis zu {k} eigenständige Momente mit {int(lo)}–{int(hi)} Sekunden Länge:
lustige Momente, Überraschungen, spontane Reaktionen, interessante Aussagen, spannende Diskussionen, unerwartete Wendungen, Interaktionen, Action.
Regeln: Kontext davor und danach beachten; Clip beginnt mit dem Satz, der die Situation verständlich macht, und endet nach der Pointe/Auflösung.
Nie mitten im Satz beginnen oder enden. Keine zwei Kandidaten mit derselben Szene.
Signale des Analyse-Agenten (Sekunde: Lautstärke dB über Median | Wörter/10s | Szenenwechsel): {sig}
Bewerte jeden Kandidaten ehrlich mit Teilpunkten: hook 0-20, entertainment 0-20, clarity 0-20, dynamics 0-15, standalone 0-15, platform 0-10.
Antworte NUR mit JSON:
{{"candidates":[{{"start":Sek,"end":Sek,"title":"…","description":"1 Satz","hook":"erste Worte/Bildidee","category":"{'|'.join(CATS)}","reason":"warum stark","scores":{{"hook":0,"entertainment":0,"clarity":0,"dynamics":0,"standalone":0,"platform":0}}}}]}}
Zeiten = Sekunden wie im Transkript. Texte in der Sprache des Videos.

TRANSKRIPT:
{chunk}"""

def step_analyze():
    meta = jl(os.path.join(WORK, 'meta.json')); words = jl(os.path.join(WORK, 'words.json'), []); lines = jl(os.path.join(WORK, 'lines.json'), [])
    lo, hi, k_total = float(O['min']), float(O['max']), int(O['candidates'])
    loud, rate, scene = signals(); total = len(loud)
    event('analysis', f'Signale: {total}s Ton, {len(scene)} Szenenwechsel, KI verfügbar: {", ".join(AI.available()) or "keine"}')
    # Fenster à 40 Min. mit Überlappung, damit der ganze Stream wirklich gelesen wird
    W, OV = 2400, 120; wins = []; t = 0
    while t < max(1, total): wins.append((t, min(total, t + W))); t += W - OV
    cands = []
    for (a, b) in wins:
        share = max(3, math.ceil(k_total * (b - a) / max(1, total)) + 2)
        chunk = '\n'.join(f"[{int(l['s'])}] {l['t']}" for l in lines if a <= l['s'] < b)
        if len(chunk) < 40: continue
        peaks = sorted([i for i in range(a, min(b, total))], key=lambda i: -loud[i])[:40]
        sig = '; '.join(f'{i}:+{loud[i]}|{sum(rate[max(0,i-5):i+5])}' for i in sorted(set(peaks)))
        sig += ' | Szenenwechsel bei: ' + ', '.join(str(int(x)) for x in scene if a <= x < b)[:1500]
        res, p = AI.ask('highlight', highlight_prompt(meta, chunk, sig, share, lo, hi))
        for c in (res or {}).get('candidates', []) if isinstance(res, dict) else []:
            try: c['start'] = float(c['start']); c['end'] = float(c['end'])
            except Exception: continue
            c['by'] = p; cands.append(c)
    if not cands:
        event('fallback', 'Keine KI-Auswahl verfügbar – Kandidaten aus Lautstärke- und Sprechdichte-Spitzen')
        used = []
        for i in sorted(range(total), key=lambda i: -(loud[i] + 0.4 * sum(rate[max(0, i - 5):i + 5]))):
            if any(abs(i - j) < hi for j in used): continue
            used.append(i); s = max(0, min(i - lo * 0.5, total - (lo + hi) / 2))
            cands.append({'start': s, 'end': min(total, s + (lo + hi) / 2), 'title': f'Moment bei {ts(i + meta["offset"])}', 'description': 'Lauter/dichter Moment',
                          'hook': '', 'category': 'reaktion', 'reason': f'+{loud[i]} dB', 'by': 'signal',
                          'scores': {'hook': 10, 'entertainment': 10, 'clarity': 10, 'dynamics': min(15, 6 + loud[i]), 'standalone': 8, 'platform': 6}})
            if len(cands) >= k_total: break
    # ausrichten, Länge prüfen, Dubletten entfernen
    out = []
    for c in sorted(cands, key=lambda c: -total_of(c.get('scores') or {})):
        s, e = snap(c['start'], c['end'], lines, words)
        if e - s < lo * 0.7: e = min(total, s + lo)
        if e - s > hi * 1.25: e = s + hi
        if e - s < 6: continue
        if any(min(e, o['end']) - max(s, o['start']) > 0.3 * (e - s) for o in out): continue
        c.update(start=s, end=e, total=total_of(c.get('scores') or {}), transcript=excerpt(words, s, e))
        c['category'] = c.get('category') if c.get('category') in CATS else 'reaktion'
        out.append(c)
        if len(out) >= k_total: break
    for i, c in enumerate(out, 1): c['id'] = f'k{i:02d}'
    # Zweitmeinung (anderer Anbieter) + Bildanalyse (Gemini sieht Vorschaubilder)
    if O['second'] and out:
        first = {c.get('by') for c in out} - {'signal'}
        excl = next(iter(first)) if len(first) == 1 else None
        lst = [{'id': c['id'], 'dauer': round(c['end'] - c['start']), 'titel': c['title'], 'hook': c.get('hook'), 'text': c['transcript'][:700]} for c in out]
        prompt = f"""Du bist der VIRAL-INTELLIGENCE-AGENT (kritische Zweitmeinung). Bewerte jeden Clip-Kandidaten unabhängig und streng.
Teilpunkte: hook 0-20 (fesseln die ersten 3 Sekunden?), entertainment 0-20, clarity 0-20 (ohne Kontext verständlich?), dynamics 0-15, standalone 0-15, platform 0-10.
Schlage für schwache Hooks einen besseren Hook-Text vor (max. 6 Wörter). Antworte NUR mit JSON:
{{"ratings":[{{"id":"k01","scores":{{"hook":0,"entertainment":0,"clarity":0,"dynamics":0,"standalone":0,"platform":0}},"better_hook":"…","note":"1 Satz"}}]}}
KANDIDATEN: {json.dumps(lst, ensure_ascii=False)}"""
        res, p = AI.ask('second', prompt, exclude=excl, temperature=0.3)
        for r in (res or {}).get('ratings', []) if isinstance(res, dict) else []:
            c = next((x for x in out if x['id'] == r.get('id')), None)
            if not c or not isinstance(r.get('scores'), dict): continue
            t2 = total_of(r['scores']); c['second'] = {'provider': p, 'total': t2, 'scores': r['scores'], 'note': r.get('note', ''), 'better_hook': r.get('better_hook', '')}
            c['conflict'] = abs(t2 - c['total']) >= 20
            c['final'] = round(0.6 * c['total'] + 0.4 * t2) if c.get('by') != 'signal' else t2
        if not res: event('second', 'Zweitmeinung nicht verfügbar (zweiter Anbieter fehlt oder Fehler) – Erstbewertung gilt')
    if meta.get('full') and out and AI.has('gemini'):
        imgs, ids = [], []
        for c in out[:12]:
            f = os.path.join(WORK, f"thumb_{c['id']}.jpg")
            try:
                sh(['ffmpeg', '-v', 'error', '-y', '-ss', f"{(c['start'] + c['end']) / 2:.2f}", '-i', meta['src'], '-frames:v', '1', '-vf', 'scale=384:-2', '-q:v', '6', f])
                imgs.append('data:image/jpeg;base64,' + base64.b64encode(open(f, 'rb').read()).decode()); ids.append(c['id'])
            except Exception: pass
        if imgs:
            res, p = AI.ask('visual', 'Du bist der VIDEO-ANALYSIS-AGENT. Je ein Standbild pro Kandidat in dieser Reihenfolge: ' + ', '.join(ids) +
                            '. Beschreibe kurz die Szene und bewerte den visuellen Reiz für ein Kurzvideo (-5 bis +5). Antworte NUR mit JSON: {"scenes":[{"id":"k01","scene":"…","visual":0}]}', images=imgs)
            for r in (res or {}).get('scenes', []) if isinstance(res, dict) else []:
                c = next((x for x in out if x['id'] == r.get('id')), None)
                if c:
                    try: v = max(-5, min(5, int(r.get('visual') or 0)))
                    except Exception: v = 0
                    c['scene'] = r.get('scene', ''); c['visual'] = v
    for c in out: c['final'] = max(0, min(100, int(c.get('final', c['total']) + c.get('visual', 0))))
    out.sort(key=lambda c: -c['final'])
    # Auswahl: beste, sich nicht überschneidende
    sel = []
    for c in out:
        if len(sel) >= O['clips']: break
        sel.append(c); c['selected'] = True
    js(os.path.join(WORK, 'candidates.json'), out)
    event('highlight', f'{len(out)} Kandidaten, {len(sel)} ausgewählt' + (f", {sum(1 for c in out if c.get('conflict'))} mit Widerspruch zwischen den Modellen" if any(c.get('conflict') for c in out) else ''))

# ======================================================================== Content-Agent + Transkript-Korrektur
def step_content():
    cands = jl(os.path.join(WORK, 'candidates.json'), []); words = jl(os.path.join(WORK, 'words.json'), [])
    sel = [c for c in cands if c.get('selected')]; meta = jl(os.path.join(WORK, 'meta.json'))
    lst = [{'id': c['id'], 'titel': c['title'], 'kategorie': c['category'], 'text': c['transcript'][:900]} for c in sel]
    prompt = f"""Du bist der CONTENT-AGENT von ClipKraft Ultra. Video: "{meta.get('title')}" von {meta.get('channel')}. Sprache: {meta.get('lang')}.
Erstelle für jeden Clip: einen packenden Titel (max. 60 Zeichen), eine Beschreibung (1–2 Sätze), 4–8 Hashtag-Vorschläge,
Plattformvarianten (tiktok: locker mit Emojis; shorts: kurz mit Frage; reels: Story-Stil; youtube: sachlicher Titel + 2 Sätze),
einen Hook-Text als Einblendung (max. 5 Wörter, GROSS, macht neugierig) und 2–5 Schlüsselwörter, die in den Untertiteln hervorgehoben werden (müssen wörtlich im Text vorkommen).
Keine Versprechen von Viralität. Antworte NUR mit JSON:
{{"clips":[{{"id":"k01","title":"…","description":"…","hashtags":["#…"],"tiktok":"…","shorts":"…","reels":"…","youtube":"…","hook_text":"…","keywords":["…"]}}]}}
CLIPS: {json.dumps(lst, ensure_ascii=False)}"""
    res, p = AI.ask('content', prompt, temperature=0.8); pc = p
    by = {r.get('id'): r for r in (res or {}).get('clips', [])} if isinstance(res, dict) else {}
    for c in sel:
        r = by.get(c['id']) or {}
        c['content'] = {'title': r.get('title') or c['title'], 'description': r.get('description') or c.get('description', ''),
                        'hashtags': [h if h.startswith('#') else '#' + h for h in (r.get('hashtags') or ['#clips', '#twitch'])][:10],
                        'tiktok': r.get('tiktok', ''), 'shorts': r.get('shorts', ''), 'reels': r.get('reels', ''), 'youtube': r.get('youtube', ''),
                        'hook_text': (r.get('hook_text') or (c.get('second') or {}).get('better_hook') or c.get('hook') or '')[:40],
                        'keywords': [k for k in (r.get('keywords') or []) if isinstance(k, str)][:5], 'by': p}
    # Transkript-Korrektur: nur offensichtliche Fehler, Wortanzahl bleibt gleich
    for c in sel:
        ws = [w for w in words if c['start'] - 0.05 <= w['s'] <= c['end']]
        if not ws: continue
        prompt = ('Du bist der TRANSCRIPT-AGENT. Korrigiere NUR offensichtliche Erkennungsfehler (Rechtschreibung, falsch erkannte Wörter, Eigennamen) in dieser '
                  'nummerierten Wortliste. Ändere nichts anderes, füge nichts hinzu. Antworte NUR mit JSON {"fix":{"Index":"neues Wort"}} (leer wenn alles stimmt).\n' +
                  ' '.join(f'{i}:{w["w"]}' for i, w in enumerate(ws)))
        res, p = AI.ask('fixwords', prompt, temperature=0.1, max_tokens=2000)
        fixes = (res or {}).get('fix') if isinstance(res, dict) else None
        c['wordfix'] = {}
        if isinstance(fixes, dict):
            for k, v in fixes.items():
                try: i = int(k)
                except Exception: continue
                if 0 <= i < len(ws) and isinstance(v, str) and 0 < len(v) <= 30 and ' ' not in v.strip(): c['wordfix'][wkey(ws[i]['s'])] = v.strip()
    js(os.path.join(WORK, 'candidates.json'), cands)
    event('content', f'Texte für {len(sel)} Clips' + (f' von {pc}' if pc else ' (ohne KI: Standardtexte)'))

# ======================================================================== Editing-Agent: Schnittliste (EDL)
def make_edl(c, idx):
    words = jl(os.path.join(WORK, 'words.json'), []); meta = jl(os.path.join(WORK, 'meta.json')); off = meta.get('offset', 0)
    s, e = c['start'], c['end']; ws = [w for w in words if s - 0.05 <= w['s'] and w['e'] <= e + 0.2]
    segs = [[s, e]]
    if O['jumpcuts'] and ws:  # Stille > 0,65 s herausschneiden, Wörter nie anschneiden
        segs, cur = [], [s, None]
        for a, b in zip(ws, ws[1:]):
            if b['s'] - a['e'] > 0.65: cur[1] = a['e'] + 0.15; segs.append(cur); cur = [b['s'] - 0.12, None]
        cur[1] = e; segs.append(cur)
        segs = [[round(x, 2), round(y, 2)] for x, y in segs if y - x > 0.25]
    loud = C.loudness() if O['zoom'] else []
    edl = {'v': 1, 'clip': f'c{idx:02d}', 'cand': c['id'], 'version': 1, 'base': None, 'note': 'Automatisch erstellt',
           'window': {'start': round(max(0, s - 8), 2), 'end': round(e + 8, 2)}, 'offset': off,
           'segments': segs, 'layout': O['layout'], 'formats': O['formats'],
           'captions': {'on': bool(O['captions']), 'color': O['color'], 'keycolor': O['keycolor'], 'size': int(O['capsize']), 'pos': 'auto',
                        'keywords': (c.get('content') or {}).get('keywords', []), 'fix': c.get('wordfix', {}), 'edits': {}},
           'texts': [], 'zooms': [], 'audio': {'gain': 0}, 'title': (c.get('content') or {}).get('title', c['title'])}
    ht = (c.get('content') or {}).get('hook_text')
    if O['hookText'] and ht: edl['texts'].append({'t0': 0.0, 't1': 2.8, 'text': ht.upper(), 'style': 'hook'})
    if O['zoom'] and loud:  # Smart Zoom auf die zwei stärksten Stellen (Ausgabezeit)
        pk = sorted([i for i in range(int(s), int(e)) if i < len(loud) and loud[i] > 7], key=lambda i: -loud[i])[:2]
        for i in sorted(pk):
            t = out_time(segs, i)
            if t is not None and t > 1.5: edl['zooms'].append({'t': round(t, 2), 'd': 1.4, 'z': 1.12})
    return edl

def out_time(segs, src_t):
    acc = 0.0
    for a, b in segs:
        if a <= src_t <= b: return acc + src_t - a
        acc += b - a
    return None
def edl_duration(edl): return sum(b - a for a, b in edl['segments'])

# ======================================================================== Renderer
FMT = {'916': (1080, 1920), '169': (1920, 1080), '11': (1080, 1080)}

def get_window(edl, cache_dir):
    """Quellfenster (±8 s) besorgen: aus dem lokalen Download, von Twitch oder aus dem Release (Studio-Render)."""
    meta = jl(os.path.join(WORK, 'meta.json'), {}) or {}
    p = os.path.join(cache_dir, edl['clip'] + '_src.mp4')
    if os.path.exists(p): return p
    a, b = edl['window']['start'], edl['window']['end']
    if meta.get('full'):
        sh(['ffmpeg', '-v', 'error', '-y', '-ss', f'{a:.2f}', '-i', meta['src'], '-t', f'{b - a:.2f}', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-c:a', 'aac', '-b:a', '192k', p])
    elif meta.get('url'):
        off = edl.get('offset', 0)
        sh(['yt-dlp', '--no-warnings', '--no-progress', '-f', 'bv*[height<=1080]+ba/b[height<=1080]/b', '--merge-output-format', 'mp4', '--force-keyframes-at-cuts',
            '--download-sections', f'*{a + off:.2f}-{b + off:.2f}', '-o', p, meta['url']])
    else: raise Fail('no_source', 'Quellfenster fehlt.')
    return p

def layout_for(win, edl, lay_cache):
    if edl['clip'] in lay_cache: return lay_cache[edl['clip']]
    d = float(json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'json', win], capture_output=True, text=True).stdout)['format']['duration'])
    samples, W, H = C.faces_in(win, 0, d)
    want = edl.get('layout') or 'auto'
    layout, cam, track = C.plan_layout(samples, W, H, want)
    r = {'layout': layout, 'cam': cam, 'track': track, 'W': int(W), 'H': int(H), 'dur': d}
    if edl.get('cam'): r['cam'] = edl['cam']; r['layout'] = 'gaming' if want in ('auto', 'gaming') else r['layout']
    lay_cache[edl['clip']] = r; return r

def ass_text(edl, words, fmt, layout):
    W, H = FMT[fmt]; cap = edl['captions']; segs = edl['segments']; ws0 = edl['window']['start']
    col = C.ass_color(cap['color'].upper()); kc = C.ass_color((cap.get('keycolor') or 'FFD400').upper())
    keys = {re.sub(r'\W', '', k).lower() for kw in cap.get('keywords', []) for k in kw.split()}
    size = int(cap.get('size', 82) * (W / 1080 if fmt != '169' else 0.85))
    if fmt == '916': y = {'gaming': 690, 'speaker': 1380, 'fit': 1450}.get(layout, 1380)
    elif fmt == '11': y = 860
    else: y = 900
    if cap.get('pos') == 'top': y = int(H * 0.22)
    elif cap.get('pos') == 'center': y = int(H * 0.5)
    elif cap.get('pos') == 'bottom': y = int(H * 0.78)
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 2

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: W,Montserrat,{size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,{max(4, size // 11)},3,5,60,60,0,1
Style: H,Montserrat,{int(size * 1.05)},&H00FFFFFF,&H00FFFFFF,&H00000000,&HB4000000,-1,0,0,0,100,100,0,0,3,18,0,8,80,80,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    def t(x): x = max(0, x); return f'{int(x//3600)}:{int(x%3600//60):02d}:{x%60:05.2f}'
    ev = []
    for tx in edl.get('texts', []):
        txt = C.clean(tx['text']) if tx.get('style') == 'hook' else re.sub(r'[{}\\]', '', tx['text'])
        dy = {('916', 'gaming'): 0.395, ('11', 'gaming'): 0.235}.get((fmt, layout), 0.12 if fmt == '916' else 0.1)
        yy = int(H * dy) if tx.get('y') is None else int(H * float(tx['y']))
        ev.append(f"Dialogue: 1,{t(tx['t0'])},{t(tx['t1'])},H,,0,0,0,,{{\\an8\\pos({W // 2},{yy})\\fad(120,150)}}{txt}")
    if cap.get('on', True):
        fx, ed = cap.get('fix', {}), cap.get('edits', {})
        out = []
        for w in words:
            k = wkey(w['s'])
            if ed.get(k) == '': continue
            o = out_time(segs, w['s'])
            if o is None: continue
            o2 = out_time(segs, w['e']); o2 = o2 if o2 is not None else o + (w['e'] - w['s'])
            out.append({'w': ed.get(k) or fx.get(k) or w['w'], 's': o, 'e': max(o + 0.05, o2)})
        chunks, cur = [], []
        for w in out:
            cur.append(w)
            if len(cur) >= 3 or len(' '.join(x['w'] for x in cur)) > (16 if fmt == '916' else 26) or re.search(r'[.!?,]$', w['w']): chunks.append(cur); cur = []
        if cur: chunks.append(cur)
        for ci, ch in enumerate(chunks):
            endc = min(chunks[ci + 1][0]['s'] if ci + 1 < len(chunks) else ch[-1]['e'] + 0.4, ch[-1]['e'] + 0.6)
            for wi, w in enumerate(ch):
                we = ch[wi + 1]['s'] if wi + 1 < len(ch) else endc
                if we <= w['s']: continue
                parts = []
                for j, x in enumerate(ch):
                    word = C.clean(x['w']); iskey = re.sub(r'\W', '', x['w']).lower() in keys
                    if j == wi: parts.append('{\\c%s\\fscx108\\fscy108}%s{\\c&H00FFFFFF&\\fscx100\\fscy100}' % (col, word))
                    elif iskey: parts.append('{\\c%s}%s{\\c&H00FFFFFF&}' % (kc, word))
                    else: parts.append(word)
                pop = '\\fscx88\\fscy88\\t(0,90,\\fscx100\\fscy100)' if wi == 0 else ''
                ev.append(f"Dialogue: 0,{t(w['s'])},{t(we)},W,,0,0,0,,{{\\an5\\pos({W // 2},{y}){pop}}}{' '.join(parts)}")
    return head + '\n'.join(ev) + '\n'

def zoom_expr(zooms):
    if not zooms: return None
    terms = []
    for z in zooms:
        t0, d, k = float(z['t']), float(z.get('d', 1.2)), float(z.get('z', 1.12)) - 1
        terms.append(f"{k:.3f}*if(between(it,{t0:.2f},{t0 + d:.2f}),min(1,min((it-{t0:.2f})/0.18,({t0 + d:.2f}-it)/0.25)),0)")
    return '1+' + '+'.join(terms)

def render_edl(edl, words, name, cache_dir, lay_cache, fmts=None):
    win = get_window(edl, cache_dir); L = layout_for(win, edl, lay_cache)
    W0, H0, layout, cam = L['W'], L['H'], L['layout'], L['cam']
    ws0 = edl['window']['start']; files = {}
    rel = [[max(0, a - ws0), max(0, b - ws0)] for a, b in edl['segments']]
    fonts = os.path.join(HERE, 'fonts')
    for fmt in fmts or edl.get('formats') or ['916']:
        OW, OH = FMT[fmt]
        if fmt == '916' and layout == 'gaming' and cam:
            x, y, w, h = cam; gw = int(H0 * 1080 / 1280) // 2 * 2
            base = (f'[0:v]split[s1][s2];[s1]crop={w}:{h}:{x}:{y},scale=1080:640:flags=lanczos,setsar=1[top];'
                    f'[s2]crop={gw}:{H0}:(iw-{gw})/2:0,scale=1080:1280:flags=lanczos,setsar=1[bot];[top][bot]vstack[lv]')
        elif fmt == '916' and layout == 'speaker':
            cw, xe = C.crop_x_expr(L['track'], W0, H0, L['dur'])
            base = f"[0:v]crop={cw}:{H0}:'{xe}':0,scale=1080:1920:flags=lanczos,setsar=1[lv]"
        elif fmt == '916':
            base = ('[0:v]split[a][b];[a]scale=-2:1920,crop=1080:1920,boxblur=28:2,eq=brightness=-0.18[bg];'
                    '[b]scale=1080:-2:flags=lanczos[fg];[bg][fg]overlay=0:(H-h)/2,setsar=1[lv]')
        elif fmt == '11':
            if layout == 'gaming' and cam:
                x, y, w, h = cam
                base = (f'[0:v]split[s1][s2];[s2]crop={H0}:{H0}:(iw-{H0})/2:0,scale=1080:1080,setsar=1[g];'
                        f'[s1]crop={w}:{h}:{x}:{y},scale=380:-2[c];[g][c]overlay=24:24[lv]')
            else:
                cw = H0; xe = str((W0 - cw) // 2)
                if layout == 'speaker' and L['track']:
                    _, xe = C.crop_x_expr(L['track'], W0, H0, L['dur']); xe = f"min(max(({xe})+{(int(H0 * 9 / 16) - cw) // 2},0),{W0 - cw})"
                base = f"[0:v]crop={cw}:{H0}:'{xe}':0,scale=1080:1080:flags=lanczos,setsar=1[lv]"
        else:
            base = '[0:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1[lv]'
        n = len(rel); parts = [base, f'[lv]split={n}' + ''.join(f'[v{i}]' for i in range(n)) if n > 1 else '[lv]null[v0]', f'[0:a]asplit={n}' + ''.join(f'[a{i}]' for i in range(n)) if n > 1 else '[0:a]anull[a0]']
        for i, (a, b) in enumerate(rel):
            parts.append(f'[v{i}]trim={a:.3f}:{b:.3f},setpts=PTS-STARTPTS[tv{i}]'); parts.append(f'[a{i}]atrim={a:.3f}:{b:.3f},asetpts=PTS-STARTPTS[ta{i}]')
        parts.append(''.join(f'[tv{i}][ta{i}]' for i in range(n)) + f'concat=n={n}:v=1:a=1[cv][ca]')
        chain = '[cv]fps=30'
        ze = zoom_expr(edl.get('zooms'))
        if ze: chain += f",zoompan=z='{ze}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s={OW}x{OH}:fps=30"
        ass = os.path.join(cache_dir, f'{name}_{fmt}.ass'); open(ass, 'w').write(ass_text(edl, words, fmt, layout))
        chain += f",format=yuv420p,subtitles='{ass}':fontsdir='{fonts}'[v]"
        parts.append(chain)
        g = float((edl.get('audio') or {}).get('gain', 0))
        parts.append(f"[ca]volume={g:.1f}dB,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]")
        mp4 = os.path.join(OUT, f'{name}_{fmt}.mp4')
        sh(['ffmpeg', '-v', 'error', '-y', '-i', win, '-filter_complex', ';'.join(parts), '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'veryfast',
            '-crf', '21', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', mp4])
        files[fmt] = os.path.basename(mp4)
    first = os.path.join(OUT, files[(fmts or edl.get('formats') or ['916'])[0]])
    jpg = os.path.join(OUT, f'{name}.jpg')
    sh(['ffmpeg', '-v', 'error', '-y', '-ss', f'{min(1.5, edl_duration(edl) / 3):.2f}', '-i', first, '-frames:v', '1', '-vf', 'scale=540:-2', '-q:v', '4', jpg])
    return files, os.path.basename(jpg), L

def make_proxy(edl, cache_dir):
    win = get_window(edl, cache_dir); p = os.path.join(OUT, edl['clip'] + '_proxy.mp4')
    sh(['ffmpeg', '-v', 'error', '-y', '-i', win, '-vf', 'scale=-2:360', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-g', '15', '-c:a', 'aac', '-b:a', '64k', '-ac', '1', '-movflags', '+faststart', p])
    shutil.copy(win, os.path.join(OUT, edl['clip'] + '_src.mp4'))  # hochwertiges Quellfenster für spätere Studio-Renderings
    return os.path.basename(p)

# ======================================================================== QA-Agent
def probe(f):
    return json.loads(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', f], capture_output=True, text=True).stdout)
def measure(f):
    r = subprocess.run(['ffmpeg', '-v', 'info', '-i', f, '-vf', 'blackdetect=d=0.4:pix_th=0.08', '-af', 'silencedetect=n=-38dB:d=1.0,ebur128', '-f', 'null', '-'], capture_output=True, text=True)
    e = r.stderr
    black = sum(float(x) for x in re.findall(r'black_duration:([\d.]+)', e))
    sil = sum(float(x) for x in re.findall(r'silence_duration: ([\d.]+)', e))
    I = re.findall(r'I:\s+(-?[\d.]+) LUFS', e)
    return black, sil, float(I[-1]) if I else None

def qa_checks(c, edl, files, words, others):
    fmt = (edl.get('formats') or ['916'])[0]; f = os.path.join(OUT, files[fmt]); pr = probe(f)
    dur = float(pr['format']['duration']); vs = [s for s in pr['streams'] if s['codec_type'] == 'video'][0]
    black, sil, lufs = measure(f)
    ws = [w for w in words if edl['segments'][0][0] - 0.05 <= w['s'] <= edl['segments'][-1][1]]
    first, last = (ws[0]['w'] if ws else ''), (ws[-1]['w'] if ws else '')
    lines = jl(os.path.join(WORK, 'lines.json'), [])
    prev = [l for l in lines if l['e'] <= edl['segments'][0][0] + 0.2]
    start_ok = not prev or bool(re.search(r'[.!?…]$', prev[-1]['t'].strip())) or edl['segments'][0][0] - prev[-1]['e'] > 0.6
    s0, e0 = edl['segments'][0][0], edl['segments'][-1][1]
    dup = max([min(e0, o[1]) - max(s0, o[0]) for o in others] + [0]) / max(1, e0 - s0)
    W, H = FMT[fmt]
    checks = [
        {'id': 'format', 'ok': (vs['width'], vs['height']) == (W, H), 'info': f"{vs['width']}x{vs['height']}"},
        {'id': 'length', 'ok': O['min'] * 0.6 <= dur <= O['max'] * 1.35, 'info': f'{dur:.1f}s'},
        {'id': 'sentence_start', 'ok': start_ok, 'info': first},
        {'id': 'sentence_end', 'ok': bool(re.search(r'[.!?…]["\')]?$', last)) or not ws, 'info': last},
        {'id': 'black', 'ok': black < 0.1 * dur, 'info': f'{black:.1f}s schwarz'},
        {'id': 'pauses', 'ok': sil < 0.2 * dur, 'info': f'{sil:.1f}s Stille'},
        {'id': 'audio', 'ok': lufs is not None and -18 <= lufs <= -10, 'info': f'{lufs} LUFS'},
        {'id': 'captions', 'ok': (not edl['captions']['on']) or len(ws) > 0 or sil > 0.6 * dur, 'info': f'{len(ws)} Wörter'},
        {'id': 'duplicate', 'ok': dup < 0.3, 'info': f'{dup * 100:.0f}% Überschneidung'},
    ]
    return checks, dur

def step_produce():
    cands = jl(os.path.join(WORK, 'candidates.json'), []); words = jl(os.path.join(WORK, 'words.json'), [])
    sel = [c for c in cands if c.get('selected')]
    cache = os.path.join(WORK, 'cache'); os.makedirs(cache, exist_ok=True); lay = {}
    clips = []
    for i, c in enumerate(sel, 1):
        edl = make_edl(c, i)
        try:
            files, jpg, L = render_edl(edl, words, edl['clip'], cache, lay)
            proxy = make_proxy(edl, cache)
        except Exception as e:
            event('render', f"{edl['clip']} fehlgeschlagen: {e}"); continue
        edl['layout_used'] = L['layout']; edl['cam'] = L['cam']; edl['src_size'] = [L['W'], L['H']]
        edl['track'] = [[round(t, 2), round(x)] for t, x in (L['track'] or [])][::2][:240]
        js(os.path.join(DATA, edl['clip'], 'edl_v1.json'), edl)
        js(os.path.join(DATA, edl['clip'], 'words.json'), [w for w in words if edl['window']['start'] <= w['s'] <= edl['window']['end']])
        clips.append({'id': edl['clip'], 'cand': c['id'], 'files': files, 'thumb': jpg, 'proxy': proxy, 'src': edl['clip'] + '_src.mp4', 'layout': L['layout'],
                      'edl': 'edl_v1.json', 'versions': [{'v': 1, 'files': files, 'thumb': jpg, 'note': 'Automatisch erstellt', 'at': int(time.time())}]})
        event('render', f"{edl['clip']} fertig ({L['layout']}, {edl_duration(edl):.0f}s, {len(edl['segments'])} Segmente)")
    js(os.path.join(WORK, 'clips.json'), clips)

def step_qa():
    cands = {c['id']: c for c in jl(os.path.join(WORK, 'candidates.json'), [])}; words = jl(os.path.join(WORK, 'words.json'), [])
    clips = jl(os.path.join(WORK, 'clips.json'), []); cache = os.path.join(WORK, 'cache'); lay = {}
    lines = jl(os.path.join(WORK, 'lines.json'), [])
    for rnd in range(int(O['maxRevisions']) + 1):
        reports = []
        for cl in clips:
            edl = jl(os.path.join(DATA, cl['id'], f"edl_v{cl['versions'][-1]['v']}.json"))
            others = [(jl(os.path.join(DATA, o['id'], 'edl_v1.json'))['segments'][0][0], jl(os.path.join(DATA, o['id'], 'edl_v1.json'))['segments'][-1][1]) for o in clips if o['id'] != cl['id']]
            checks, dur = qa_checks(cands[cl['cand']], edl, cl['versions'][-1]['files'], words, others)
            cl['qa'] = {'checks': checks, 'passed': all(x['ok'] for x in checks if x['id'] != 'audio') , 'round': rnd, 'revised': cl.get('qa', {}).get('revised', False), 'duration': dur}
            reports.append({'id': cl['id'], 'text': excerpt(words, edl['segments'][0][0], edl['segments'][-1][1], 900), 'checks': [f"{x['id']}:{'ok' if x['ok'] else 'FEHLER'}({x['info']})" for x in checks]})
        if not O['qa']: break
        res, p = AI.ask('qa', f"""Du bist der QUALITY-ASSURANCE-AGENT. Prüfe jeden fertigen Clip: verständlich? starker Einstieg? Sätze vollständig? unnötige Pausen? Wiederholungen?
Berücksichtige die automatischen Messwerte. Wenn ein Clip verbessert werden muss, gib eine konkrete Korrektur in Sekunden an
(trim_start: Sekunden vorne weg, trim_end: hinten weg, extend_start/extend_end: Sekunden dazu, max. 8).
Antworte NUR mit JSON: {{"clips":[{{"id":"c01","ok":true,"verdict":"1 Satz","issues":["…"],"fix":{{"trim_start":0,"trim_end":0,"extend_start":0,"extend_end":0}}}}]}}
CLIPS: {json.dumps(reports, ensure_ascii=False)}""", temperature=0.2)
        verdicts = {r.get('id'): r for r in (res or {}).get('clips', [])} if isinstance(res, dict) else {}
        todo = []
        for cl in clips:
            v = verdicts.get(cl['id']) or {}
            cl['qa'].update(ai_ok=v.get('ok'), verdict=v.get('verdict', 'Automatische Prüfung' + ('' if res else ' (ohne KI)')), issues=v.get('issues', []), by=p)
            auto_bad = [x['id'] for x in cl['qa']['checks'] if not x['ok'] and x['id'] in ('sentence_start', 'sentence_end', 'pauses', 'length')]
            fix = v.get('fix') or {}
            if (v.get('ok') is False or auto_bad) and rnd < int(O['maxRevisions']):
                todo.append((cl, fix, auto_bad))
        if not todo: break
        for cl, fix, bad in todo:  # Überarbeitung: neue Version, alte bleibt erhalten
            vprev = cl['versions'][-1]['v']; edl = jl(os.path.join(DATA, cl['id'], f'edl_v{vprev}.json'))
            def num(k):
                try: return max(0.0, min(8.0, float(fix.get(k) or 0)))
                except Exception: return 0.0
            s = edl['segments'][0][0] + num('trim_start') - num('extend_start'); e = edl['segments'][-1][1] - num('trim_end') + num('extend_end')
            if 'length' in bad and (e - s) < O['min'] * 0.6:
                e = min(edl['window']['end'] + 30, s + O['min'])  # zu kurz: bis zur Mindestlänge verlängern
            s, e = snap(s, e, lines, words) if ('sentence_start' in bad or 'sentence_end' in bad or num('extend_end') or num('extend_start')) else (s, e)
            s = max(edl['window']['start'], s); e = min(edl['window']['end'], e)
            if 'length' in bad and e - s < O['min'] * 0.6: event('qa', f"{cl['id']}: Quelle zu kurz für die Mindestlänge – bleibt markiert"); continue
            segs = [[max(a, s), min(b, e)] for a, b in edl['segments'] if b > s and a < e]
            if segs and segs[0][0] > s + 0.01: segs[0][0] = s
            if segs and segs[-1][1] < e - 0.01: segs[-1][1] = e
            if not segs or [round(x, 1) for p_ in segs for x in p_] == [round(x, 1) for p_ in edl['segments'] for x in p_]: continue
            new = dict(edl, segments=[[round(a, 2), round(b, 2)] for a, b in segs], version=vprev + 1, base=vprev, note='QA-Überarbeitung: ' + ', '.join(bad or ['KI-Hinweis']))
            name = f"{cl['id']}_v{vprev + 1}"
            try:
                files, jpg, _ = render_edl(new, words, name, cache, lay)
                js(os.path.join(DATA, cl['id'], f'edl_v{vprev + 1}.json'), new)
                cl['versions'].append({'v': vprev + 1, 'files': files, 'thumb': jpg, 'note': new['note'], 'at': int(time.time())})
                cl['qa']['revised'] = True; event('qa', f"{cl['id']} überarbeitet ({new['note']})")
            except Exception as ex: event('qa', f"{cl['id']} Überarbeitung fehlgeschlagen: {ex}")
    js(os.path.join(WORK, 'clips.json'), clips)

def step_finish(error=None):
    meta = jl(os.path.join(WORK, 'meta.json'), {}) or {}; cands = jl(os.path.join(WORK, 'candidates.json'), []) or []
    clips = jl(os.path.join(WORK, 'clips.json'), []) or []; st = state(); cid = {c['id']: c for c in cands}
    for cl in clips:
        c = cid.get(cl['cand'], {}); qa = cl.get('qa', {})
        cl['score'] = c.get('final', c.get('total', 0)); cl['rankScore'] = cl['score'] - (0 if qa.get('passed', True) else 8)
        cl.update(title=(c.get('content') or {}).get('title', c.get('title')), category=c.get('category'), content=c.get('content'), start=c.get('start', 0) + meta.get('offset', 0),
                  end=c.get('end', 0) + meta.get('offset', 0), duration=qa.get('duration'))
    for cl in clips: js(os.path.join(DATA, cl['id'], 'versions.json'), [dict(v, base=(v['v'] - 1 or None), mode='auto') for v in cl.get('versions', [])])
    clips.sort(key=lambda x: -x.get('rankScore', 0))
    for i, cl in enumerate(clips, 1): cl['rank'] = i
    off = meta.get('offset', 0)
    res = {'v': 2, 'job': JOB, 'mode': 'analyze', 'created': int(time.time()), 'error': error,
           'source': {k: meta.get(k) for k in ('kind', 'url', 'title', 'channel', 'duration', 'lang', 'range', 'thumb')},
           'opts': O, 'usage': st.get('usage', {}), 'agents': st.get('agents', []), 'events': st.get('events', [])[-60:],
           'models': st.get('models', {}), 'candidates': [dict({k: v for k, v in c.items() if k not in ('wordfix',)}, start=c['start'] + off, end=c['end'] + off) for c in cands],
           'clips': clips}
    js(os.path.join(DATA, 'result.json'), res)
    js(os.path.join(OUT, 'summary.json'), {'job': JOB, 'title': meta.get('title'), 'clips': len(clips), 'error': error})
    log(f'Fertig: {len(clips)} Clips, Fehler: {error}')

# ======================================================================== Studio: render / edit
def load_job_for_studio():
    """Für Studio-Jobs: Wörter + EDL aus dem data-Branch, Quellfenster aus dem Release (vom Workflow vorab geladen)."""
    req = json.loads(os.environ.get('EDL') or '{}')
    cid = req.get('clip'); base = int(req.get('base') or 1)
    if not re.match(r'^c\d{2}$', cid or ''): raise Fail('bad_input', 'Clip-ID ungültig.')
    d = os.path.join(DATA, cid); words = jl(os.path.join(d, 'words.json'), [])
    vers = sorted(int(m) for f in os.listdir(d) for m in re.findall(r'^edl_v(\d+)\.json$', f))
    return req, cid, base, words, vers

def validate_edl(e, ref):
    ok = dict(ref)
    for k in ('segments', 'captions', 'texts', 'zooms', 'audio', 'layout', 'formats', 'title', 'cam'):
        if k in e: ok[k] = e[k]
    a, b = ref['window']['start'], ref['window']['end']
    segs = []
    for s in ok.get('segments') or []:
        try: x, y = float(s[0]), float(s[1])
        except Exception: continue
        x, y = max(a, x), min(b, y)
        if y - x >= 0.2: segs.append([round(x, 2), round(y, 2)])
    segs.sort(); merged = []
    for s in segs:
        if merged and s[0] < merged[-1][1]: merged[-1][1] = max(merged[-1][1], s[1])
        else: merged.append(s)
    if not merged: raise Fail('bad_edl', 'Die Schnittliste ist leer.')
    ok['segments'] = merged
    ok['layout'] = ok.get('layout') if ok.get('layout') in ('auto', 'gaming', 'speaker', 'fit') else 'auto'
    ok['formats'] = [f for f in ok.get('formats') or ['916'] if f in FMT] or ['916']
    D = sum(y - x for x, y in merged)
    ok['texts'] = [dict(t0=max(0, float(t.get('t0', 0))), t1=min(D, float(t.get('t1', 2))), text=str(t.get('text', ''))[:80], style=t.get('style', 'hook'),
                        y=(None if t.get('y') is None else max(0.05, min(0.95, float(t['y']))))) for t in ok.get('texts') or [] if str(t.get('text', '')).strip()][:8]
    ok['zooms'] = [dict(t=max(0, min(D, float(z.get('t', 0)))), d=max(0.3, min(4, float(z.get('d', 1.2)))), z=max(1.0, min(1.6, float(z.get('z', 1.12))))) for z in ok.get('zooms') or []][:12]
    cap = dict(ref.get('captions') or {}); cap.update(ok.get('captions') or {})
    cap['size'] = max(40, min(140, int(cap.get('size', 82)))); cap['pos'] = cap.get('pos') if cap.get('pos') in ('auto', 'top', 'center', 'bottom') else 'auto'
    for k in ('color', 'keycolor'):
        if not re.match(r'^[0-9A-Fa-f]{6}$', str(cap.get(k, ''))): cap[k] = ref['captions'].get(k, 'FF2A2A')
    ok['captions'] = cap
    try: ok['audio'] = {'gain': max(-12, min(12, float((ok.get('audio') or {}).get('gain', 0))))}
    except Exception: ok['audio'] = {'gain': 0}
    ok['window'] = ref['window']; ok['offset'] = ref.get('offset', 0); ok['clip'] = ref['clip']
    for k in ('track', 'src_size', 'cand'): 
        if k in ref: ok[k] = ref[k]
    return ok

def studio(mode):
    req, cid, base, words, vers = load_job_for_studio()
    ref = jl(os.path.join(DATA, cid, f'edl_v{base}.json'))
    if not ref: raise Fail('bad_input', f'Version {base} nicht gefunden.')
    cache = os.path.join(WORK, 'cache'); os.makedirs(cache, exist_ok=True)
    shutil.copy(os.path.join(WORK, 'src_dl', cid + '_src.mp4'), os.path.join(cache, cid + '_src.mp4'))
    if mode == 'edit':
        instr = str(req.get('instruction') or '')[:600]
        txt = ' '.join(f"{out_time(ref['segments'], w['s']):.2f}:{w['w']}" for w in words if out_time(ref['segments'], w['s']) is not None)
        prompt = f"""Du bist der EDITING-AGENT von ClipKraft Ultra. Ändere die Schnittliste (EDL) dieses Clips nach der Anweisung des Nutzers.
Anweisung: "{instr}"
Regeln: Zeiten in "segments" sind Quellzeiten (Sekunden) innerhalb des Fensters {ref['window']}. "texts" und "zooms" nutzen Ausgabezeit (Sekunden ab Clip-Start).
Nie mitten im Wort schneiden. Nur ändern, was die Anweisung verlangt. Erlaubte Schlüssel: segments, captions(on,color,keycolor,size,pos,keywords), texts, zooms, audio(gain), layout(auto|gaming|speaker|fit), formats(916|169|11).
Antworte NUR mit JSON: {{"edl":{{…nur geänderte Schlüssel…}},"summary":"was du geändert hast (1–2 Sätze, Deutsch)"}}
AKTUELLE EDL: {json.dumps({k: ref[k] for k in ('segments', 'captions', 'texts', 'zooms', 'audio', 'layout', 'formats')}, ensure_ascii=False)}
WÖRTER (Ausgabezeit:Wort): {txt[:12000]}
QUELLWÖRTER mit Quellzeit: {' '.join(f"{w['s']:.2f}:{w['w']}" for w in words)[:12000]}"""
        res, p = AI.ask('edit', prompt, temperature=0.2)
        if not isinstance(res, dict) or not isinstance(res.get('edl'), dict):
            raise Fail('ai_unavailable', 'Die KI konnte die Änderung nicht umsetzen (kein Schlüssel, Budget oder Fehler). Die bisherige Version bleibt unverändert.')
        cand = res['edl']; note = 'KI: ' + str(res.get('summary') or instr)[:200]
    else:
        cand = req.get('edl') or {}; note = str(req.get('note') or 'Studio-Änderung')[:200]
    new = validate_edl(cand, ref); v = (max(vers) if vers else base) + 1
    new.update(version=v, base=base, note=note)
    name = f'{cid}_v{v}'
    files, jpg, L = render_edl(new, words, name, cache, {}, new.get('formats'))
    new['layout_used'] = L['layout']
    js(os.path.join(DATA, cid, f'edl_v{v}.json'), new)
    vf = os.path.join(DATA, cid, 'versions.json'); vl = jl(vf, []) or []
    vl.append({'v': v, 'base': base, 'files': files, 'thumb': jpg, 'note': note, 'at': int(time.time()), 'mode': mode})
    js(vf, vl)
    st = state()
    js(os.path.join(DATA, cid, f'v{v}_report.json'), {'v': v, 'note': note, 'usage': st.get('usage', {}), 'agents': st.get('agents', [])})
    log(f'Version {v} fertig: {note}')

# ======================================================================== Verbindungstest
def ping():
    out = {'at': int(time.time()), 'providers': {}}
    for p in PROV:
        if not AI.has(p): out['providers'][p] = {'ok': False, 'error': f"Secret {PROV[p]['env']} fehlt"}; continue
        tried = []; t_list = time.time()
        try: cands = AI.candidates(p)
        except Exception as e: cands = [AI.model(p)]
        res = {'ok': False, 'models_ms': int((time.time() - t_list) * 1000), 'candidates': cands}
        for m in cands:
            t0 = time.time()
            try:
                r = AI._req(p, '/chat/completions', {'model': m, 'messages': [{'role': 'user', 'content': 'Antworte nur mit: OK'}], 'max_tokens': 400}, timeout=120)
                res.update(ok=True, model=m, ms=int((time.time() - t0) * 1000), reply=(r['choices'][0]['message'].get('content') or '')[:40], usage=r.get('usage'))
                tried.append({'model': m, 'ok': True, 'ms': res['ms']}); break
            except urllib.error.HTTPError as e:
                err = f'{e.code} {e.read().decode(errors="ignore")[:200]}'; tried.append({'model': m, 'ok': False, 'ms': int((time.time() - t0) * 1000), 'error': err})
                if e.code in (401, 403): res['error'] = 'Schlüssel abgelehnt: ' + err; break
            except Exception as e:
                tried.append({'model': m, 'ok': False, 'ms': int((time.time() - t0) * 1000), 'error': str(e)[:200]})
        res['tried'] = tried
        if not res['ok'] and 'error' not in res: res['error'] = '; '.join(f"{t['model']}: {t.get('error')}" for t in tried)[:400]
        out['providers'][p] = res
    js(os.path.join(WORK, 'data', 'ping', JOB + '.json'), out); log(json.dumps(out, ensure_ascii=False, indent=1))

# ======================================================================== Einstieg
STEPS = {'import': step_import, 'transcript': step_transcript, 'analyze': step_analyze, 'content': step_content, 'produce': step_produce, 'qa': step_qa}
if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'all'
    try:
        if cmd == 'all':
            for k in STEPS: STEPS[k]()
            step_finish()
        elif cmd == 'finish': step_finish(os.environ.get('ERROR') or None)
        elif cmd in ('render', 'edit'): studio(cmd)
        elif cmd == 'ping': ping()
        else: STEPS[cmd]()
    except Fail as f:
        log(f'FEHLER [{f.code}]: {f}')
        js(os.path.join(WORK, 'error.json'), {'code': f.code, 'message': str(f)})
        sys.exit(2)
