#!/usr/bin/env python3
"""Proof of Flight: build data/credits.json (ARCHITECTURE.md section 15, GAME_DESIGN.md 15.6).

Reads the "Game sounds" table of sounds/CREDITS.md (one row per shipped sound: the
game file, the library file it copies, the kit file link) and takes each library
file's source link, author and licence evidence from sounds/manifest.json. Adds
Three.js r128 (MIT, with the licence line of vendor/three.min.js, the local byte copy
of the file index.html loads from the CDN; the CDN decision), the
fonts, the models line, the data source and the disclaimer (GAME_DESIGN 15.6, 15.7).
software[0].files lists where the page loads the two Three.js files from, as written
in index.html without the scheme (plain text: the CDN hosts are not link hosts).
Each sound also gets its use in the game, from the audio map of GAME_DESIGN 16.

Fails (exit 1, after printing every problem, nothing written) if a sounds/*.mp3 has
no row, a row has no manifest entry, a copy is not byte-identical to its library
file, a file the audio map names is missing, the 15 copies differ from GAME_DESIGN
16, an author or licence is not the stated one, a link is not https to github.com,
www.kenney.nl or creativecommons.org (ARCHITECTURE 19), the vendor files are not the
three@0.128.0 byte copies (ARCHITECTURE 3), or the output lacks a name or type of
the ARCHITECTURE 15 example.

Stdlib only:  python3 -I tools/build-credits.py [--check]    (--check: no write)
"""
import glob
import hashlib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'credits.json')
PROBLEMS = []


def read(*parts):
    with open(os.path.join(ROOT, *parts), encoding='utf-8') as f:
        return f.read()


def need(ok, msg):
    if not ok:
        PROBLEMS.append(msg)
    return ok


DOCS = {'GAME_DESIGN.md': read('design', 'GAME_DESIGN.md'), 'ARCHITECTURE.md': read('design', 'ARCHITECTURE.md'),
        'CREDITS.md': read('sounds', 'CREDITS.md')}
MANIFEST = json.loads(read('sounds', 'manifest.json'))
DATA = json.loads(read('data', 'repos.json'))


def section(title, doc):
    """A section of a markdown file, from its heading to the next heading of the same or a higher level."""
    text = DOCS[doc]
    m = re.search(r'^(#+) ' + re.escape(title) + r'.*$', text, re.M)
    if not m:
        sys.exit('%s: no section %s' % (doc, title))
    end = re.compile(r'^#{1,%d} ' % len(m.group(1)), re.M).search(text, m.end())
    return text[m.end():end.start() if end else len(text)]


def find(pattern, text, what, doc):
    m = re.search(pattern, text, re.M | re.S)
    if not m:
        sys.exit('%s: cannot find %s' % (doc, what))
    return m


def tables(text):
    """Every pipe table in text, as lists of {header: cell} rows."""
    found, rows, head = [], None, None
    for line in text.splitlines() + ['']:
        if line.startswith('|'):
            cells = [c.strip() for c in line.strip()[1:-1].split('|')]
            if rows is None:
                head, rows = cells, []
            elif not re.fullmatch(r'[-: ]*', ''.join(cells)):
                rows.append(dict(zip(head, cells)))
        elif rows is not None:
            found.append(rows)
            rows = None
    return found


def jtype(v):
    return ('null' if v is None else 'boolean' if isinstance(v, bool) else 'number' if isinstance(v, (int, float))
            else 'string' if isinstance(v, str) else 'array' if isinstance(v, list) else 'object')


def conforms(example, value, path):
    """Problems where value lacks a name the contract example shows, or has another JSON type there."""
    if example is None or value is None:
        return []
    if jtype(example) != jtype(value):
        return ['%s is %s, the contract has %s' % (path or 'the top level', jtype(value), jtype(example))]
    out = []
    if isinstance(example, dict):
        for k, ex in example.items():
            sub = '%s.%s' % (path, k)
            out += ['%s is missing' % sub] if k not in value else conforms(ex, value[k], sub)
    elif isinstance(example, list) and example:
        for i, v in enumerate(value):
            out += conforms(example[0], v, '%s[%d]' % (path, i))
    return out


def sha256(*parts):
    with open(os.path.join(ROOT, *parts), 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


# ---- what the design files say ------------------------------------------------------------------
CR = 'CREDITS.md'
S156, S16 = section('15.6 ', 'GAME_DESIGN.md'), section('16. ', 'GAME_DESIGN.md')
TOTAL = int(find(r'(\d+) in all\)', S156, 'the sound count', 'GAME_DESIGN.md')[1])
AUTHORS = find(r'the author \((\w+), and (\w+) for the skid\)', S156, 'the authors', 'GAME_DESIGN.md').groups()
m = find(r'"(CC0 [\d.]+)" linked to (https://\S+?)\.?$', S156, 'the CC0 link', 'GAME_DESIGN.md')
CC0_NAME, CC0_URL = m[1], m[2]
GD_MODELS = find(r'^- "(3D models made for this game[^"]*)"', S156, 'the models line', 'GAME_DESIGN.md')[1]
m = find(r'^- "(Three\.js r(\d+)) \((\w+) License\)"', S156, 'the Three.js line', 'GAME_DESIGN.md')
SOFT_NAME, THREE_REV, SOFT_LICENSE = m[1], m[2], m[3]
m = find(r'^- "Fonts: (.+?) \(([^)]+)\) via ([^"]+)"', S156, 'the fonts line', 'GAME_DESIGN.md')
FONT_NAMES, FONT_LICENSE, FONT_VIA = [x.strip() for x in m[1].split(',')], m[2], m[3]
GD_DATA = find(r'^- "Data: ([^"]+)"', S156, 'the data line', 'GAME_DESIGN.md')[1]
m = find(r'^"(Unofficial fan game[^"]+)" Here "([^"]+)" is a plain `<a href="([^"]+)">`', section('15.7 ', 'GAME_DESIGN.md'),
         'the disclaimer', 'GAME_DESIGN.md')
DISCLAIMER = {'text': m[1], 'linkText': m[2], 'url': m[3]}
need(DISCLAIMER['linkText'] in DISCLAIMER['text'] and DISCLAIMER['url'] == 'https://' + DISCLAIMER['linkText'], 'disclaimer link')
COPY_TAB, EVENT_TAB = tables(S16)[:2]
COPIES, BY_SECOND = {}, set()                                           # game file -> library file (GAME_DESIGN 16)
for r in COPY_TAB:
    games = [x.strip(' `') for x in r['copy'].split(',')]
    first, *rest = re.sub(r'\s*\(.*\)$', '', r['from `library/`']).split('/')
    libs = ['library/%s.mp3' % x for x in [first] + [first.rsplit('-', 1)[0] + '-' + x for x in rest]]
    need(len(games) == len(libs), 'GAME_DESIGN 16 copy row ' + r['copy'])
    COPIES.update(zip(games, libs))
    if '(%s)' % AUTHORS[1] in r['from `library/`']:                   # "racing-skid (Landeplage)"
        BY_SECOND.update(libs)
need(len(BY_SECOND) == 1, 'GAME_DESIGN 16: the %s file' % AUTHORS[1])

A15 = section('15. ', 'ARCHITECTURE.md')
CREDITS_EX = [json.loads(b) for b in re.findall(r'^```json\n(.*?)^```', A15, re.M | re.S)][2]
need(set(CREDITS_EX) >= {'sounds', 'software', 'fonts', 'models', 'data'}, 'ARCHITECTURE 15: unexpected credits example')
ALLOWED = re.findall(r'`(https://[^`]+)`', find(r'only if it starts with (.+?); anything else renders as plain text',
                                                  section('19. ', 'ARCHITECTURE.md'), 'the link rule', 'ARCHITECTURE.md')[1])
VENDOR_SHA = dict(re.findall(r'`(?:sha256sum )?(vendor/[\w.-]+\.js)` = `([0-9a-f]{64})`', section('3. ', 'ARCHITECTURE.md')))
FONT_URL = find(r'href="(https://fonts\.googleapis\.com/css2\?[^"]+)"', section('4. ', 'ARCHITECTURE.md'), 'the font link',
                'ARCHITECTURE.md')[1]


def font_families(url):
    return sorted(f.split(':')[0].replace('+', ' ') for f in re.findall(r'family=([^&]+)', url))


need(font_families(FONT_URL) == sorted(FONT_NAMES), 'fonts: ARCHITECTURE 4 loads %s, GAME_DESIGN 15.6 credits %s'
     % (font_families(FONT_URL), FONT_NAMES))
if os.path.isfile(os.path.join(ROOT, 'index.html')):                  # what actually ships, once CORE has written it
    shipped = re.findall(r'href="(https://fonts\.googleapis\.com/css2\?[^"]+)"', read('index.html').replace('&amp;', '&'))
    shipped = list(dict.fromkeys(shipped))                            # the <noscript> fallback repeats the same URL
    need(len(shipped) == 1 and font_families(shipped[0]) == sorted(FONT_NAMES),
         'fonts: index.html loads %s, the credits name %s' % ([font_families(u) for u in shipped], FONT_NAMES))

# ---- sounds/CREDITS.md: authors, kits and the "Game sounds" table ------------------------------
INTRO = DOCS[CR][:DOCS[CR].index('## Game sounds')]
AUTHOR_URL = {                                       # "**Author:** Kenney, [www.kenney.nl](...)", "[Landeplage](...)"
    AUTHORS[0]: find(r'\*\*Author:\*\* %s, \[[^\]]+\]\((https://[^)]+)\)' % AUTHORS[0], INTRO, 'the author link', CR)[1],
    AUTHORS[1]: find(r'\[%s\]\((https://[^)]+)\)' % AUTHORS[1], INTRO, 'the second author link', CR)[1]}
KIT_URL = dict(re.findall(r'^### (.+)\n\n- Repository: <(https://[^>]+)>', section('Kits and files', CR), re.M))
ROWS = tables(section('Game sounds', CR))[0]
need(ROWS and list(ROWS[0]) == ['Game file', 'Copy of', 'Original kit file', 'Category', 'Duration'],
     'CREDITS.md: the Game sounds table columns changed')

BY = {e['file']: e for e in MANIFEST}
LINK = re.compile(r'\[(.+?): `([^`]+)`\]\((https://[^)\s]+)\)')
# Retired from the game: the flight bed was the Racing kit's car and motorcycle engine loops, replaced by wind
# synthesised in js/audio.js (no kit had a wind sound). Their CREDITS.md rows stay as history; they do not ship.
RETIRED = {'engine.mp3', 'motor.mp3'}
sounds, rows_by_game = [], {}
for r in ROWS:
    game, lib = r.get('Game file', '').strip('`'), r.get('Copy of', '').strip('`')
    if game in RETIRED:
        continue
    rows_by_game[game] = lib
    link = LINK.fullmatch(r.get('Original kit file', ''))
    g, src = BY.get(game), BY.get(lib)
    found = [need(g is not None, 'CREDITS.md row %s: no manifest entry for the game file' % game),
             need(src is not None, 'CREDITS.md row %s: no manifest entry for %s' % (game, lib)),
             need(bool(link), 'CREDITS.md row %s: the kit file cell is not [Kit: `path`](url)' % game)]
    if not all(found):                                                 # all three reported, then the row is skipped
        continue
    kit, original, url = link.groups()
    ev = src['licenseEvidence']
    kit_url = KIT_URL.get(kit, '')
    need(g.get('libraryFile') == lib and lib.startswith('library/'),
         '%s: manifest libraryFile %s, CREDITS.md %s' % (game, g.get('libraryFile'), lib))
    need(url == src['source'] == g['source'] and original == src['originalPath'] == g['originalPath'],
         '%s: the kit file link differs from the manifest source' % game)
    need(kit_url == 'https://github.com/KenneyNL/' + src['kit'] and url.startswith('%s/blob/%s/' % (kit_url, src['commit'])),
         '%s: kit %r (%s) does not match the manifest kit %s at %s' % (game, kit, kit_url, src['kit'], src['commit']))
    need(ev['url'].startswith('%s/blob/%s/' % (kit_url, src['commit'])) and 'CC0' in ev['quote'] and ev == g['licenseEvidence'],
         '%s: licence evidence' % game)
    need(src['license'] == g['license'] == 'CC0-1.0' and src['license'].replace('-', ' ') == CC0_NAME,
         '%s: licence %s' % (game, src['license']))
    need(src['author'] == g['author'] and src['author'] in AUTHOR_URL, '%s: author %s' % (game, src['author']))
    need((src['author'] == AUTHORS[1]) == (lib in BY_SECOND), '%s: the skid, and only the skid, is %s' % (game, AUTHORS[1]))
    need(r['Category'] == g['category'] + (' (loop)' if g['loop'] else '') and r['Duration'] == '%.3f s' % g['duration'],
         '%s: category or duration differs from the manifest' % game)
    try:
        with open(os.path.join(ROOT, 'sounds', game), 'rb') as a, open(os.path.join(ROOT, 'sounds', lib), 'rb') as b:
            need(a.read() == b.read(), '%s is not byte-identical to %s' % (game, lib))
    except OSError as err:
        need(False, '%s: %s' % (game, err))
    sounds.append({
        'file': 'sounds/' + game, 'copyOf': lib, 'use': None,
        'kit': kit, 'kitUrl': kit_url, 'originalPath': original, 'originalUrl': url,
        'author': src['author'], 'authorUrl': AUTHOR_URL.get(src['author']),
        'license': CC0_NAME, 'licenseId': src['license'], 'licenseUrl': CC0_URL,
        'evidence': {'quote': ev['quote'], 'url': ev['url'], 'file': ev['file'], 'line': ev['line']},
    })

# ---- the shipped files, the 15 copies and the audio map (GAME_DESIGN 16) ------------------------
on_disk = sorted(os.path.basename(p) for p in glob.glob(os.path.join(ROOT, 'sounds', '*.mp3')))
need(on_disk == sorted(rows_by_game), 'sounds/*.mp3 without a CREDITS.md row %s; rows without a file %s'
     % (sorted(set(on_disk) - set(rows_by_game)), sorted(set(rows_by_game) - set(on_disk))))
need(sorted(e['file'] for e in MANIFEST if not e['file'].startswith('library/') and e['file'] not in RETIRED) == sorted(rows_by_game),
     'manifest game entries differ from the CREDITS.md rows')
wrong = sorted((gm, rows_by_game.get(gm), lb) for gm, lb in COPIES.items() if gm not in RETIRED and rows_by_game.get(gm) != lb)
need(not wrong, 'CREDITS.md copies differ from GAME_DESIGN 16 (game file, CREDITS.md, design): %s' % wrong)
kept_copies = [gm for gm in COPIES if gm not in RETIRED]
need(len(COPIES) == 15 and len(rows_by_game) - len(kept_copies) == 12 - len(RETIRED - set(COPIES))
     and len(rows_by_game) == TOTAL - len(RETIRED) == 25,
     'shipped sounds: %d rows (%d copies), GAME_DESIGN 15.6 says %d' % (len(rows_by_game), len(COPIES), TOTAL))
stems = {g[:-4] for g in rows_by_game}
TOKEN = r'(?<![\w-])([a-z][\w-]*)'                                     # a file stem is one token: gate-b, not gate
uses, named = {}, set()
for r in EVENT_TAB:
    hits = set()
    for col, text in r.items():
        hits |= set(re.findall(TOKEN + r'\.mp3(?![\w-])', text))       # "hop.mp3" in any column
        if col == 'file':                                              # the file column also names bare stems: gate-b, bugpop
            hits |= set(re.findall(TOKEN + r'(?![\w-])', text)) & stems
    named |= hits
    for stem in sorted(hits & stems):
        uses.setdefault(stem, []).append(r['event'])
named -= {g[:-4] for g in RETIRED}
need(named <= stems, 'audio map names files that are not in sounds/: %s' % sorted(named - stems))
for s in sounds:
    stem = os.path.basename(s['file'])[:-4]
    s['use'] = '; '.join(uses.get(stem, []))
    need(s['use'], '%s is shipped but the audio map never plays it' % s['file'])

# ---- software, fonts, models, data -------------------------------------------------------------
software = []
try:
    header = re.match(r'/\*\*(.*?)\*/', read('vendor', 'three.min.js'), re.S)
    lines = [ln.strip(' *') for ln in (header[1] if header else '').splitlines() if ln.strip(' *')]
    licence_line = next((ln for ln in lines if ln.startswith('Copyright')), None)
    need(header and licence_line and 'SPDX-License-Identifier: %s' % SOFT_LICENSE in lines,
         'vendor/three.min.js: no %s licence header' % SOFT_LICENSE)
    for f, want in VENDOR_SHA.items():
        if f in ('vendor/three.min.js', 'vendor/GLTFLoader.js'):
            need(sha256(f) == want, '%s is not the three@0.128.0 byte copy (sha256 %s)' % (f, sha256(f)[:12]))
except OSError as err:
    licence_line = None
    need(False, 'vendor: %s (CORE copies three@0.128.0 first, ARCHITECTURE 3)' % err)
SOFT_URL = CREDITS_EX['software'][0]['url']
need(CREDITS_EX['software'][0]['name'] == SOFT_NAME and CREDITS_EX['software'][0]['license'] == SOFT_LICENSE,
     'Three.js: GAME_DESIGN 15.6 and ARCHITECTURE 15 differ')
# where index.html loads three.js r128 and its GLTFLoader from (the CDN; the
# vendor/ copies are test fixtures). Each must be a three@0.128.0 file; the scheme is dropped (plain text).
three_files = ['vendor/three.min.js', 'vendor/GLTFLoader.js']
if os.path.isfile(os.path.join(ROOT, 'index.html')):
    srcs = re.findall(r'<script[^>]*\bsrc="([^"]+)"', read('index.html'))
    found = [u for u in srcs if re.search(r'(^|/)(three\.min\.js|GLTFLoader\.js)$', u)]
    need(len(found) == 2 and all(re.search(r'(r%s|@0\.%s\.0)/' % (THREE_REV, THREE_REV), u) or u.startswith('vendor/') for u in found),
         'index.html loads three.js from %s, expected the r%s files' % (found, THREE_REV))
    if found:
        three_files = [re.sub(r'^https?://', '', u) for u in found]
software.append({'name': SOFT_NAME, 'license': SOFT_LICENSE, 'url': SOFT_URL, 'licenseLine': licence_line,
                 'licenseUrl': '%s/blob/r%s/LICENSE' % (SOFT_URL, THREE_REV),
                 'files': three_files})
font_license = CREDITS_EX['fonts'][0]['license']                        # "SIL Open Font License 1.1"
need(font_license.startswith(FONT_LICENSE), 'fonts: licence %s / %s' % (FONT_LICENSE, font_license))
fonts = [{'name': n, 'license': font_license, 'via': FONT_VIA} for n in FONT_NAMES]
models = CREDITS_EX['models']
need(models.rstrip('.') == GD_MODELS, 'models line: ARCHITECTURE 15 %r, GAME_DESIGN 15.6 %r' % (models, GD_MODELS))
login, read_on = DATA['profile']['login'], re.search(r'read (\d{4}-\d\d-\d\d)', DATA['source'])[1]
data_line = ("Public repository listing of github.com/%s read %s, and facts from reading each repository's git history."
             % (login, read_on))
need(data_line == CREDITS_EX['data'] and data_line.rstrip('.').lower() == GD_DATA.lower(),
     'data line: built %r; ARCHITECTURE 15 %r; GAME_DESIGN 15.6 %r' % (data_line, CREDITS_EX['data'], GD_DATA))
credits = {'sounds': sounds, 'software': software, 'fonts': fonts, 'models': models, 'data': data_line,
           'disclaimer': DISCLAIMER}

# ---- the whole file: contract names and types, links ------------------------------------------
PROBLEMS += ['contract (ARCHITECTURE 15): ' + p for p in conforms(CREDITS_EX, credits, '')]


def strings(node, path=''):
    if isinstance(node, str):
        yield path, node
    elif isinstance(node, dict):
        for k, v in node.items():
            yield from strings(v, path + '.' + k)
    elif isinstance(node, list):
        for i, v in enumerate(node):
            yield from strings(v, '%s[%d]' % (path, i))


def allowed(url):
    return any(url.startswith(p) and (p.endswith('/') or url[len(p):len(p) + 1] in ('', '/', '?', '#')) for p in ALLOWED)


links = 0
for path, text in strings(credits):
    for url in re.findall(r'\bhttps?://[^\s)\]>"]+', text):
        links += 1
        need(allowed(url), 'link %s in %s is not https to %s' % (url, path, ', '.join(ALLOWED)))
    if re.search(r'\.(url|\w+Url)$', path):                           # every url / *Url field is a link
        need(allowed(text), '%s is not an allowed link: %r' % (path, text))

# ---- report -----------------------------------------------------------------------------------
authors = sorted({s['author'] for s in sounds})
print('sounds: %d (%d copies of GAME_DESIGN 16 + %d), byte-identical to their library files; authors %s; licence %s'
      % (len(sounds), len(COPIES), len(sounds) - len(COPIES), ', '.join(authors), CC0_NAME))
print('audio map: %d events name %d files, all in sounds/' % (len(EVENT_TAB), len(named)))
print('software: %s (%s, "%s"); fonts: %s; links: %d, all https to %s'
      % (SOFT_NAME, SOFT_LICENSE, licence_line, ', '.join(FONT_NAMES), links, ', '.join(ALLOWED)))
if PROBLEMS:
    print('\n'.join(PROBLEMS))
    print('FAILED: %d problem(s); %s not written' % (len(PROBLEMS), os.path.relpath(OUT, ROOT)))
    sys.exit(1)
if '--check' not in sys.argv[1:]:
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(credits, f, indent=1, ensure_ascii=False)
        f.write('\n')
    print('wrote %s (%d bytes)' % (os.path.relpath(OUT, ROOT), os.path.getsize(OUT)))
