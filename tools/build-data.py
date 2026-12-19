#!/usr/bin/env python3
"""Proof of Flight: build data/game-data.json and data/hashchain.json (ARCHITECTURE.md section 15).

Reads data/repos.json (every fact), data/repos-listing.json (the names) and
design/GAME_DESIGN.md: Tables A and B between their markers, plus the small
design tables for fork dates, eras, palettes, families, crests, badges and
guns. Recomputes every Table A number with the formulas of GAME_DESIGN 4 and 5
(round half up; the 5.4 rule: slot lengths and quiet stretches rounded to
0.01 s before they are accumulated), validates the result, prints the totals
and writes the file (pretty, sorted keys). On any problem it prints each one
(mismatches as `repo column table=... computed=...`) and exits 1 without
writing.

It also
- checks game-data against the JSON examples of ARCHITECTURE 15: every name they
  show is present, with the same JSON type (null allowed where a field does not apply);
- builds the illustrative SHA-256 chain of GAME_DESIGN 9.4 (2,600 entries from
  loom-1's genesis seed; hex[0] must be the ARCHITECTURE 15 check value) and checks
  that it covers every 6 m row of hash tiles to the end of the road (ARCHITECTURE 10);
- checks WORLD's model manifest data/models.json against ARCHITECTURE 16 and the 43
  ids of ASSETS.md 11 ("the build script and selfTest both check that every id has
  one"), including the required nodes and tint materials of every model file it names.

Stdlib only:  python3 -I tools/build-data.py [--check]    (--check: no write)
"""
import datetime
import hashlib
import json
import math
import os
import re
import sys
from decimal import Decimal, ROUND_HALF_UP

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'game-data.json')
HASH_OUT = os.path.join(ROOT, 'data', 'hashchain.json')
MODELS = os.path.join(ROOT, 'data', 'models.json')
PROBLEMS = []


def read(*parts):
    with open(os.path.join(ROOT, *parts), encoding='utf-8') as f:
        return f.read()


DATA = json.loads(read('data', 'repos.json'))
LISTING = json.loads(read('data', 'repos-listing.json'))
MD = read('design', 'GAME_DESIGN.md')
ARCH = read('design', 'ARCHITECTURE.md')
ASSETS = read('design', 'ASSETS.md')
DOC_NAME = {'GAME_DESIGN.md': MD, 'ARCHITECTURE.md': ARCH, 'ASSETS.md': ASSETS}


def need(ok, msg):
    if not ok:
        PROBLEMS.append(msg)
    return ok


def rhu(x, places=0):
    """Round half up at `places` decimals (Python's round() is half-even)."""
    d = Decimal(repr(x)).quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)
    return int(d) if places == 0 else float(d)


def cs(x):
    """Seconds rounded half up to 0.01 s, as integer hundredths (exact sums)."""
    return int(Decimal(repr(x)).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP) * 100)


# ---- reading GAME_DESIGN.md ----------------------------------------------

def section(title, doc='GAME_DESIGN.md'):
    """A section of a design file, from its heading to the next heading of the same or a higher level."""
    text = DOC_NAME[doc]
    m = re.search(r'^(#+) ' + re.escape(title) + r'.*$', text, re.M)
    if not m:
        sys.exit('%s: no section %s' % (doc, title))
    end = re.compile(r'^#{1,%d} ' % len(m.group(1)), re.M).search(text, m.end())
    return text[m.end():end.start() if end else len(text)]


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


def marked(name):
    a, b = MD.index('<!-- table:%s:start -->' % name), MD.index('<!-- table:%s:end -->' % name)
    return tables(MD[a:b])[0]


def find(pattern, text, what, doc='GAME_DESIGN.md'):
    m = re.search(pattern, text, re.M | re.S)
    if not m:
        sys.exit('%s: cannot find %s' % (doc, what))
    return m


def examples(title, doc='ARCHITECTURE.md'):
    """The ```json examples of a design section, parsed, in order."""
    try:
        return [json.loads(b) for b in re.findall(r'^```json\n(.*?)^```', section(title, doc), re.M | re.S)]
    except ValueError as err:
        sys.exit('%s section %s: an example is not valid JSON (%s)' % (doc, title, err))


HEX = re.compile(r'#[0-9a-f]{6}\b', re.I)
NUM = re.compile(r'[-+]?\d{1,3}(?:,\d{3})+(?:\.\d+)?|[-+]?\d+(?:\.\d+)?')


def hexes(cell):
    return [h.lower() for h in HEX.findall(cell)]


def nums(cell):
    return [float(n.replace(',', '')) for n in NUM.findall(HEX.sub('', cell))]


def number(s):
    x = float(s.replace(',', ''))
    return int(x) if x.is_integer() else x


def names(s):
    return re.split(r', | and ', s.strip())


TA, TB = marked('repos'), marked('twists')

# The formulas below are coded as written in sections 4 and 5; check they still read so.
for sec, text in [('4.2 ', 'v = 40 + 12·i/62'), ('4.3 ', '1 + min(7, round(log2(1 + forks)))'),
                  ('4.3 ', 'R = clamp(1.6 + 0.5·log2(1 + stars), 1.6, 4.5) m'),
                  ('4.4 ', 'motes = min(24, ceil(2·log2(1 + c)))'),
                  ('4.5 ', 'round(3 + 2·log2(stars + forks + 1)). Lambda Reef uses x0.6 (rounded)'),
                  ('4.5 ', 'The first two repos and tcp_metrics have none'),
                  ('4.5 ', '1 + floor(log2(stars + 1))'),
                  ('5.4 ', '**Twist slot:** min(6.0, 3.5 + 0.35·log2(1 + stars + forks)) s'),
                  ('5.4 ', 'add clamp(0.5·log2(days/60), 0.5, 2.0) s'),
                  ('5.7 ', 'FC: "first commit '), ('5.7 ', 'OC: "his first dated commit here: '),
                  ('5.7 ', 'FH: "forked about '), ('5.7 ', ' (the fork\'s default branch ends at that upstream commit; approximate)"'),
                  ('5.7 ', 'LU: "no commits; listed ')]:
    find(re.escape(text), section(sec), 'formula ' + text)
VACUOUS = find(r'(\S+) has 0 \(vacuous\)', section('4.3 '), 'the vacuous repo')[1]
m = find(r'LIVE:\*\* for the (\d+) repos updated within (\d+) days of (\d{4}-\d\d-\d\d)', section('4.3 '), 'LIVE')
LIVE_N, LIVE_DAYS, LIVE_REF = int(m[1]), int(m[2]), m[3]
m = find(r'(\S+) gets a fixed (\d+), because its count is not in the research', section('4.4 '), 'fixed motes')
FIXED_MOTES_REPO, FIXED_MOTES = m[1], int(m[2])
m = find(r'\((\S+) uses the (\d+) of its (\d+) that are his\)', section('4.4 '), 'homepage commits')
HOME, HOME_HIS = m[1], int(m[2])
MOTE_TOTAL = int(find(r'Total (\d+)\. They are small', section('4.4 '), 'mote total')[1])
BUG_TOTAL = int(find(r'have none\. Total (\d+)\.', section('4.5 '), 'bug total')[1])

S51 = section('5.1 ')
OC = {r['fork']: r for r in tables(S51)[0]}                       # patched forks: date, from
MIRRORS = names(find(r'Mirrors: ([^\n]+)\.$', S51, 'mirror list')[1])
ERA_TAB = tables(section('5.3 '))[0]
S54 = section('5.4 ')
pairs = lambda s: {k: float(v) for k, v in (p.rsplit(' ', 1) for p in s.split(', '))}
OVERRIDE = pairs(find(r'\*\*Overrides:\*\* (.+?)\.$', S54, 'overrides')[1])
HERO_SEC = pairs(find(r'\*\*Hero slots:\*\* (.+?)\.$', S54, 'hero slots')[1])
INTRO = float(find(r'\*\*Intro:\*\* ([\d.]+) s', S54, 'intro')[1])
m = find(r'\*\*Year gate:\*\* ([\d.]+) s at the first repo of each new year \(([\d.]+) s for (\d{4})\)', S54, 'year gate')
YEAR_GATE, FIRST_YEAR_GATE, FIRST_YEAR = float(m[1]), float(m[2]), int(m[3])
m = find(r"\*\*Era gate:\*\* ([\d.]+) s\. The Reef to Canyon gate is ([\d.]+) s, because it holds rbm's ([\d.]+) s reprise", S54, 'era gate')
ERA_GATE, REEF_GATE, REPRISE = float(m[1]), float(m[2]), float(m[3])
need(REEF_GATE == ERA_GATE + REPRISE, 'design 5.4: Reef gate %s != era gate + reprise' % REEF_GATE)
m = find(r'for i ≥ (\d+), if the gap to the previous start is (\d+) days or more.*?There are (\d+), ([\d.]+) s in all \(before ([^)]+)\)', S54, 'quiet stretch')
QUIET_FROM, QUIET_DAYS, QUIET_N, QUIET_SUM, QUIET_BEFORE = int(m[1]), int(m[2]), int(m[3]), float(m[4]), names(m[5])
m = find(r'\*\*Tip:\*\* ([\d.]+) s of word gates after (\S+), at v = (\d+) m/s', S54, 'tip')
TIP, TIP_AFTER, TIP_V = float(m[1]), m[2], float(m[3])
m = find(r'tip is reached at t = ([\d.]+) s \(shown ([\d.]+)\) and the run ends at ([\d.]+) s.*?'
         r'The tip starts at s ([\d,.]+) \(shown ([\d,]+)\) and the total road is ([\d,.]+) m \(shown ([\d,]+)\)', S54, 'run result')
RESULT = [number(x) for x in m.groups()]       # tipT, shown, endT, tipS, shown, length, shown
SEED = int(find(r'The global seed is (\d+)\.', section('5.6 '), 'seed')[1])
m = find(r'word gates.*?at \+([\d.]+) \+ ([\d.]+)·k s, for k = 0 to (\d+)', section('14. '), 'word gates')
WORD0, WORDK, WORDN = float(m[1]), float(m[2]), int(m[3]) + 1

S6 = tables(section('6. '))
PAL = {r['']: r for r in S6[0]}
ERACOL = {h.split()[0]: h for h in S6[0][0] if h}
CONST_KEYS = {'stars': ['star'], 'motes': ['mote'], 'bug shell / belly': ['bugShell', 'bugBelly'],
              'bug eyes / pupils': ['bugEyes', 'bugPupils'], 'exploit shell / tether': ['exploitShell', 'exploitTether'],
              'glider paper / trim': ['gliderPaper', 'gliderTrim'], 'cursor glow': ['cursorGlow'],
              'mirror glass': ['mirrorGlass'], 'patched copper': ['patchedCopper'], 'QED gold': ['qedGold'],
              'sorry flash (UI)': ['sorryFlash'], 'none language': ['noneLanguage']}
S71, S72 = tables(section('7.1 '))[0], tables(section('7.2 '))
BADGES = {r['fork']: re.sub(r'^"([^"]+)" \(.*\)$', r'\1', r['badge']) for r in tables(section('7.3 '))[0]}
GUN_TAB = tables(section('4.5 '))[0]
PROOF = names(find(r'The proof repos are (.+?), all started', section('13. '), 'proof repos')[1])
CLI_CLAUSE = find(r'percolator-cli always uses the first clause of its summary, verbatim: "([^"]+)"', section('8. '), 'cli clause')[1]
m = find(r'^"(Unofficial fan game[^"]+)" Here "([^"]+)" is a plain `<a href="([^"]+)">`', section('15.7 '), 'disclaimer')
DISCLAIMER = {'text': m[1], 'linkText': m[2], 'url': m[3]}
FIXED = {}                                                          # first rings fixed by 3.2
for r in tables(section('3.2 '))[0]:
    cell = r['what happens']
    if 'fixed' in cell and ':' in cell:
        x, y = find(r'x (-?[\d.]+), y (-?[\d.]+)', cell, 'fixed ring').groups()
        FIXED[cell.split(':')[0]] = [{'x': number(x), 'y': number(y)}]
FACT13 = names(re.search(r'13 repos get one by this rule \(([^)]+)\)', ARCH)[1])

# ---- design lookups --------------------------------------------------------

SHAPE_ALIAS = {'lambda stroke': 'lambda', 'twin clusters': 'cloud', 'lazy cubes that assemble as you near': 'lambda'}


def shape_id(prose):
    """7.1 star shape / bug formation prose -> the placement-shape id (ARCHITECTURE 7.3, GAME_DESIGN 10)."""
    w = SHAPE_ALIAS.get(prose.split(':')[0].strip(), prose.split(':')[0].strip()).split()
    return w[0] + ''.join(x.capitalize() for x in w[1:])


FAMILY_OF, FAMILY_COUNT, FAMILIES = {}, {}, {}
for r in S71:
    langs, count = find(r'^(.+) \((\d+)\)$', r['languages (count)'], 'family languages').groups()
    for lang in langs.split(', '):
        FAMILY_OF[lang] = r['family id']
    FAMILY_COUNT[r['family id']] = int(count)
    FAMILIES[r['family id']] = {'model': 'family_' + r['family id'], 'starShape': shape_id(r['star shape']),
                                'formation': shape_id(r['bug formation'])}
CREST_OF = {n: r['crest'] for r in S72[0] for n in r['repos'].split(', ')}
CRESTS = {}
for r in S72[1]:
    h = hexes(r['colour'])
    CRESTS[r['crest']] = {'model': 'crest_' + r['crest'], 'color': h[0], 'accent': h[1] if len(h) > 1 else None}
GUN_OF, GUNS = {}, {}
for r in GUN_TAB:
    GUNS[r['family'].lower()] = {'color': hexes(r['trail colour'])[0]}
    for lang in r['languages'].split(', '):
        GUN_OF[lang] = r['family'].lower()

CONSTANTS, LIFTED = {}, {}
for r in S6[1]:
    keys, h = CONST_KEYS.get(r['thing']), hexes(r['colour'])
    if need(keys and len(keys) == len(h), 'design 6: unmapped constant colour row ' + r['thing']):
        CONSTANTS.update(zip(keys, h))
    if r['thing'] == 'mirror glass':
        CONSTANTS['mirrorGlassAlpha'] = nums(r['colour'])[0]
LIFTED['none'] = CONSTANTS['noneLanguage']
accents = next(v for k, v in PAL.items() if k.startswith('accents'))
for col in ERACOL.values():
    for name, h, extra in re.findall(r'([A-Za-z+]+(?: [a-z]+)*) `(#[0-9a-f]{6})`(?: \(([^)]*)\))?', accents[col]):
        lang = name.split()[0]
        if lang in GUN_OF or lang in FAMILY_OF:
            need(LIFTED.setdefault(lang, h) == h, 'design 6: two lifted colours for ' + lang)
        elif name == 'threads':
            CONSTANTS.update(threads=h, threadsEmissive=hexes(extra)[0], threadsEmissiveK=nums(HEX.sub('', extra))[-1])
        else:
            CONSTANTS[name] = h                                          # seal
hor4 = hexes(next(v for k, v in PAL.items() if k.startswith('horizon'))[ERACOL['IV']])
CONSTANTS['wallA'] = hor4[1]                                         # 'Wall A' on the Proof Coast horizon


def palette(era):
    """The era's palette, and for Proof Coast the tip values it lerps to (design 6)."""
    c = lambda key: next(v[ERACOL[era]] for k, v in PAL.items() if k.startswith(key))
    lerp = era == 'IV'
    sky, key, disc, hemi, fog = (c(k) for k in ('sky', 'key', 'sun disc', 'hemisphere', 'fog'))
    ground, road, dress, hor = (hexes(c(k)) for k in ('ground', 'road', 'dressing', 'horizon'))
    expo, low = nums(c('tone-mapping')), nums(c('ambience'))
    kn, hn = nums(key), nums(hemi)
    need(len(hexes(sky)) == (4 if lerp else 2) and len(kn) == (4 if lerp else 2) and len(ground) == 2
         and len(dress) == 2 and len(road) == 3, 'design 6: unexpected palette cell shape for era ' + era)
    p = {'skyTop': hexes(sky)[0], 'skyHorizon': hexes(sky)[1], 'key': hexes(key)[0],
         'keyElevation': kn[0], 'keyIntensity': kn[2 if lerp else 1], 'disc': hexes(disc)[0], 'discDeg': nums(disc)[0],
         'hemiSky': hexes(hemi)[0], 'hemiGround': hexes(hemi)[1], 'hemiIntensity': hn[0],
         'fog': hexes(fog)[0], 'fogNear': nums(fog)[0], 'fogFar': nums(fog)[1],
         'groundNear': ground[0], 'groundFar': ground[1], 'roadA': road[0], 'roadB': road[1],
         'rail': None if lerp else road[2], 'dressA': dress[0], 'dressB': dress[1], 'horizon': hor[0],
         'exposure': expo[0], 'lowpass': low[0]}
    if not lerp:
        return p, None
    tip = dict(p, skyTop=hexes(sky)[2], skyHorizon=hexes(sky)[3], keyElevation=kn[1], keyIntensity=kn[3],
               hemiIntensity=hn[1], fog=hexes(fog)[1], roadA=road[2], exposure=expo[1], lowpass=low[1])
    return p, tip


# ---- the timeline (5.1 to 5.4) --------------------------------------------

REPOS = DATA['repos']
POS = {r['name']: i for i, r in enumerate(REPOS)}                   # listing position
LISTING_DATE = re.search(r'read (\d{4}-\d\d-\d\d)', DATA['source'])[1]
day = datetime.date.fromisoformat


def started(r):
    if not r['fork']:
        return (r['firstCommit'], 'FC') if r['firstCommit'] else (r['updated'], 'LU')
    if r['name'] in OC:
        return OC[r['name']]['date'], 'OC'
    if r['name'] in MIRRORS and r['lastCommit']:
        return r['lastCommit'], 'FH'
    return r['updated'], 'LU'


ORDER = sorted(REPOS, key=lambda r: (started(r)[0], r['fork'], -POS[r['name']]))
ERAS = [dict(id=e['era'], name=e['name'], frm=e['dates'].split(' to ')[0], to=e['dates'].split(' to ')[1]) for e in ERA_TAB]
era_of = lambda date: next((e['id'] for e in ERAS if e['frm'] <= date <= e['to']), None)


def label(r, date, basis):
    if basis == 'FC':
        return 'first commit ' + date
    if basis == 'FH':
        return 'forked about %s (the fork\'s default branch ends at that upstream commit; approximate)' % date
    if basis == 'LU':
        return 'no commits; listed ' + date
    src = OC[r['name']]['from']
    own = re.search(r'codex: "([^"]+)"', src)
    return own[1] if own else 'his first dated commit here: %s (%s)' % (date, src)


def badge_count(b):
    m = re.fullmatch(r'(\d+)(?:/\d+| PRs \+ (\d+))?', b)
    return None if not m else int(m[1]) + int(m[2] or 0)


def research(r):
    return ' '.join(str(r[k] or '') for k in ('summary', 'detail', 'quote', 'firstCommit', 'lastCommit'))


WORDS = {1: ('one', 'single', 'only'), 2: ('two',), 3: ('three',)}
entries, t_cs, s, stars_before, prev = [], 0, 0.0, 0, None
for i, r in enumerate(ORDER):
    name, date, basis = r['name'], *started(r)
    era, v = era_of(date), 40 + 12 * i / 62
    kind = 'original' if not r['fork'] else 'patched' if name in OC else 'mirror'
    side = None
    if r['fork']:
        side = 'LR'[sum(1 for e in entries if e['fork']) % 2]
    original = kind == 'original'
    # the pieces before the slot: quiet stretch, era gate, year gate (the intro holds the first year gate)
    gap = era_gate = year_gate = reprise = 0.0
    if i:
        days = (day(date) - day(prev['timeline']['date'])).days
        if i >= QUIET_FROM and days >= QUIET_DAYS:
            gap = cs(min(2.0, max(0.5, 0.5 * math.log2(days / 60)))) / 100
        if era != prev['era']:                                        # the Reef gate holds rbm's reprise first
            reprise = REPRISE if prev['era'] == ERAS[0]['id'] else 0.0
            era_gate = ERA_GATE + reprise
        if date[:4] != prev['timeline']['date'][:4]:
            year_gate = FIRST_YEAR_GATE if int(date[:4]) == FIRST_YEAR else YEAR_GATE
    gates = {}
    for piece, sec in (('intro', INTRO if i == 0 else 0), ('gap', gap), ('era', era_gate), ('year', year_gate)):
        if sec:
            gates[piece] = (rhu(s, 2), rhu(s + sec * v, 2))
            s += sec * v
            t_cs += cs(sec)
    t0_cs, s0 = t_cs, s
    if name in HERO_SEC:
        sec, role = HERO_SEC[name], 'hero'
    elif name in OVERRIDE:
        sec, role = OVERRIDE[name], 'twist'
    else:
        sec, role = min(6.0, 3.5 + 0.35 * math.log2(1 + r['stars'] + r['forks'])), 'twist'
    sec_cs = cs(sec)
    t_cs += sec_cs
    s += sec_cs / 100 * v
    # facts and numbers (sections 4.3 to 4.5, 7, 8)
    badge = BADGES.get(name) if kind == 'patched' else None
    his = HOME_HIS if name == HOME else badge_count(badge) if badge else None
    c = 0 if kind == 'mirror' else his if kind == 'patched' or name == HOME else r['commitCount']
    motes = FIXED_MOTES if c is None else min(24, math.ceil(2 * math.log2(1 + c)))   # c None: mcp ("HEAD")
    bugs = rhu(3 + 2 * math.log2(r['stars'] + r['forks'] + 1))
    bugs = 0 if i < 2 or name == VACUOUS else rhu(0.6 * bugs) if era == 'I' else bugs
    lang = r['language'] or 'none'
    gun = None if not original or name == VACUOUS else {'family': GUN_OF.get(lang), 'level': 1 + math.floor(math.log2(r['stars'] + 1))}
    quote, summary, detail = r['quote'] or None, r['summary'], r['detail'] or None   # '' = none
    if name == 'percolator-cli':                                      # honesty override (design 8, 21)
        summary, quote, detail = summary.split(';')[0], None, None
        need(summary == CLI_CLAUSE, 'percolator-cli: first clause differs from design 8')
    if r['description']:
        card = {'line2': r['description'], 'line2Source': 'description'}
    elif quote:
        card = {'line2': quote, 'line2Source': 'quote'}
    else:
        card = {'line2': summary[:summary.index('. ') + 1] if '. ' in summary else summary, 'line2Source': 'fact'}
    updated_days = (day(LISTING_DATE) - day(r['updated'])).days
    e = {
        'n': i + 1, 'index': i, 'name': name, 'url': r['url'],
        'fork': r['fork'], 'forkedFrom': r['forkedFrom'], 'forkKind': kind, 'vineSide': side,
        'forkUrl': 'https://github.com/' + r['forkedFrom'] if r['forkedFrom'] else None,
        'hisCommits': his, 'moteCommits': c, 'badge': badge,
        'language': lang, 'languageColor': LIFTED.get(lang), 'family': FAMILY_OF.get(lang), 'crest': CREST_OF.get(name),
        'stars': r['stars'], 'forks': r['forks'], 'live': 0 <= updated_days <= LIVE_DAYS, 'proof': name in PROOF,
        'description': r['description'], 'descriptionTruncated': r['descriptionTruncated'],
        'quote': quote, 'summary': summary, 'detail': detail,
        'updated': r['updated'], 'firstCommit': r['firstCommit'], 'lastCommit': r['lastCommit'], 'commitCount': r['commitCount'],
        'timeline': {'date': date, 'basis': basis, 'label': label(r, date, basis)},
        'era': era, 'role': role, 'hero': name if role == 'hero' else None, 'twist': None,
        'slot': {'seconds': sec_cs / 100, 't0': (t0_cs + 5) // 10 / 10, 's0': rhu(s0), 't0Exact': t0_cs / 100,
                 's0Exact': rhu(s0, 2), 'v': rhu(v, 4), 'gapBefore': gap, 'yearGateBefore': year_gate,
                 'eraGateBefore': era_gate,
                 'yearGate': {'year': int(date[:4]), 's0': gates['year' if i else 'intro'][0],
                              's1': gates['year' if i else 'intro'][1]} if i == 0 or year_gate else None,
                 'eraGate': {'era': era, 's0': gates['era'][0], 's1': gates['era'][1], 'reprise': reprise}
                 if era_gate else None},
        'rings': {'count': 0 if name == VACUOUS else 1 + min(7, rhu(math.log2(1 + r['forks']))),
                  'radius': rhu(min(4.5, max(1.6, 1.6 + 0.5 * math.log2(1 + r['stars']))), 2),
                  'fixed': FIXED.get(name)},
        'gun': gun, 'motes': motes, 'bugs': bugs, 'starBase': stars_before, 'card': card, 'inGame': None,
    }
    stars_before += r['stars']
    entries.append(e)
    prev = e
tip_t_cs, tip_s = t_cs, s
end_t_cs, length = t_cs + cs(TIP), s + TIP * TIP_V

# ---- Table B: twist ids and in-game lines --------------------------------
for e, b in zip(entries, TB):
    need(b['repo'] == e['name'], 'Table B row %s is %s, timeline has %s' % (b['#'], b['repo'], e['name']))
    e['inGame'] = b['the twist, in one line, from its research fields']
    e['twist'] = None if b['twist id'] == 'hero' else b['twist id']
    need((b['twist id'] == 'hero') == (e['role'] == 'hero'), '%s twist id=%s role=%s' % (e['name'], b['twist id'], e['role']))

# ---- compare with Table A as displayed ------------------------------------


def show(e):
    g = e['gun']
    return {'#': e['n'], 'repo': e['name'], 'era': e['era'], 'started': e['timeline']['date'],
            'basis': e['timeline']['basis'], 'updated': e['updated'] + (' LIVE' if e['live'] else ''),
            'language': e['language'], 'family': e['family'], 'crest': e['crest'],
            'fork': 'orig' if e['forkKind'] == 'original' else '%s %s' % (e['forkKind'], e['vineSide']),
            'role': e['role'], 'gun': '%s %d' % (g['family'], g['level']) if g else '-', 'rings': e['rings']['count'],
            'R': e['rings']['radius'], 'stars': e['stars'], 'forks': e['forks'], 'motes': e['motes'],
            'bugs': e['bugs'], 'sec': e['slot']['seconds'], 't0': e['slot']['t0'], 's0': e['slot']['s0']}


MISMATCHES = []
need(len(TA) == len(entries), 'Table A has %d rows, repos.json %d' % (len(TA), len(entries)))
for row, e in zip(TA, entries):
    for col, val in show(e).items():
        cell = row.get(col, '')
        same = (abs(number(cell) - val) < 1e-9) if isinstance(val, (int, float)) and re.fullmatch(r'-?[\d,.]+', cell) else cell == str(val)
        if not same:
            MISMATCHES.append('%s %s table=%s computed=%s' % (row.get('repo'), col, cell, val))
PROBLEMS += MISMATCHES

# ---- the rest of the file --------------------------------------------------
eras_out = []
for era in ERAS:
    pal, tip = palette(era['id'])
    eras_out.append({'id': era['id'], 'name': era['name'], 'from': era['frm'], 'to': era['to'],
                     'count': sum(e['era'] == era['id'] for e in entries), 'palette': pal, 'tipPalette': tip})
languages = {lang: {'family': FAMILY_OF.get(lang), 'gun': GUN_OF.get(lang), 'color': LIFTED.get(lang),
                    'lifted': LIFTED.get(lang)} for lang in sorted({e['language'] for e in entries})}
tip_s0 = rhu(tip_s, 2)
game = {
    'version': 1, 'listingDate': LISTING_DATE, 'source': DATA['source'], 'notes': DATA['notes'],
    'profile': {'login': DATA['profile']['login'], 'url': 'https://github.com/' + DATA['profile']['login'],
                'bio': DATA['profile']['bio']},
    'disclaimer': DISCLAIMER,
    'totals': {'repos': len(entries), 'stars': sum(e['stars'] for e in entries), 'forks': sum(e['forks'] for e in entries)},
    'seed': SEED,
    'run': {'intro': INTRO, 'yearGate': YEAR_GATE, 'firstYearGate': FIRST_YEAR_GATE, 'eraGate': ERA_GATE,
            'reprise': REPRISE, 'tip': TIP, 'tipV': TIP_V, 'tipT': (tip_t_cs + 5) // 10 / 10,
            'endT': (end_t_cs + 5) // 10 / 10, 'tipS': rhu(tip_s), 'length': rhu(length),
            'tipTExact': tip_t_cs / 100, 'endTExact': end_t_cs / 100, 'tipSExact': tip_s0,
            'lengthExact': rhu(length, 2), 'wordGates': [rhu(tip_s + (WORD0 + WORDK * k) * TIP_V, 2) for k in range(WORDN)]},
    'eras': eras_out, 'languages': languages, 'families': FAMILIES, 'crests': CRESTS, 'guns': GUNS,
    'constants': CONSTANTS, 'repos': entries,
}

# ---- validation -------------------------------------------------------------
names_out = [e['name'] for e in entries]
need(len(set(names_out)) == len(names_out) == 63 == DATA['profile']['publicRepos'], 'not 63 unique repos')
for src, rows in (('repos.json', REPOS), ('repos-listing.json', LISTING['repos']), ('Table A', [{'name': r['repo']} for r in TA]),
                  ('Table B', [{'name': r['repo']} for r in TB])):
    need(sorted(r['name'] for r in rows) == sorted(names_out), 'names differ from ' + src)
for r in LISTING['repos']:                                           # the listing fields agree with repos.json
    for k, val in r.items():
        need(r['name'] in POS and REPOS[POS[r['name']]][k] == val, '%s %s: repos.json differs from the listing' % (r['name'], k))
need(game['listingDate'] == LIVE_REF and 'read ' + LISTING_DATE in MD[:600], 'listing date differs from the design')

S, I, B, N = str, int, bool, type(None)
F = (int, float)
REPO_TYPES = {'n': I, 'index': I, 'name': S, 'url': S, 'fork': B, 'forkedFrom': (S, N), 'forkUrl': (S, N),
              'forkKind': S, 'vineSide': (S, N), 'hisCommits': (I, N), 'moteCommits': (I, N), 'badge': (S, N),
              'language': S, 'languageColor': S, 'family': S, 'crest': S, 'stars': I, 'forks': I, 'live': B,
              'proof': B, 'description': (S, N), 'descriptionTruncated': B, 'quote': (S, N), 'summary': S,
              'detail': (S, N), 'updated': S, 'firstCommit': (S, N), 'lastCommit': (S, N), 'commitCount': (I, N),
              'timeline': dict, 'era': S, 'role': S, 'hero': (S, N), 'twist': (S, N), 'slot': dict, 'rings': dict,
              'gun': (dict, N), 'motes': I, 'bugs': I, 'starBase': I, 'card': dict, 'inGame': S}
SUB_TYPES = {'timeline': {'date': S, 'basis': S, 'label': S},
             'slot': {'seconds': F, 't0': F, 's0': I, 't0Exact': F, 's0Exact': F, 'v': F, 'gapBefore': F,
                      'yearGateBefore': F, 'eraGateBefore': F, 'yearGate': (dict, N), 'eraGate': (dict, N)},
             'rings': {'count': I, 'radius': F, 'fixed': (list, N)}, 'gun': {'family': S, 'level': I},
             'card': {'line2': S, 'line2Source': S}}
ENUMS = {'forkKind': ('original', 'mirror', 'patched'), 'vineSide': ('L', 'R', None), 'era': ('I', 'II', 'III', 'IV'),
         'role': ('hero', 'twist')}


def typed(val, t):
    """Exact type check (a bool is not an int); F accepts int or float."""
    return type(val) in (t if isinstance(t, tuple) else (t,))


TOP_TYPES = {'version': I, 'listingDate': S, 'source': S, 'notes': list, 'profile': dict, 'disclaimer': dict,
             'totals': dict, 'seed': I, 'run': dict, 'eras': list, 'languages': dict, 'families': dict,
             'crests': dict, 'guns': dict, 'constants': dict, 'repos': list}
need(set(game) == set(TOP_TYPES) and all(typed(game[k], t) for k, t in TOP_TYPES.items()), 'top-level fields or types')
need(all(type(x) is S for x in game['notes']) and all(type(v) is S for v in game['profile'].values())
     and all(type(v) is S for v in game['disclaimer'].values()) and all(type(v) is I for v in game['totals'].values())
     and all(typed(v, F) for k, v in game['run'].items() if k != 'wordGates')
     and len(game['run']['wordGates']) == WORDN == 8, 'notes, profile, disclaimer, totals or run types')
PAL_KEYS = set(game['eras'][0]['palette'])
for era in game['eras']:
    need(set(era) == {'id', 'name', 'from', 'to', 'count', 'palette', 'tipPalette'}
         and (era['tipPalette'] is not None) == (era['id'] == 'IV'), 'era %s fields' % era['id'])
    for p in filter(None, (era['palette'], era['tipPalette'])):
        need(set(p) == PAL_KEYS and len(p) == 23 and all(
            (k == 'rail' and v is None) or (HEX.fullmatch(v) if type(v) is S else typed(v, F)) for k, v in p.items()),
            'era %s palette keys or values' % era['id'])
for table, keys in ((game['languages'], ('family', 'gun', 'color', 'lifted')), (game['families'], ('model', 'starShape', 'formation')),
                    (game['guns'], ('color',)), (game['crests'], ('model', 'color'))):
    need(all(set(keys) <= set(val) and all(type(val[k]) is S for k in keys) for val in table.values()), 'fields of ' + str(keys))
need(all(typed(v, (S,) + F) for v in game['constants'].values()), 'constants types')
need(entries[-1]['starBase'] + entries[-1]['stars'] == 1177, 'star ids do not run 0 to 1,176')
need(cs(3.5 + 0.35 * math.log2(6)) == 440 and cs(3.5 + 0.35 * math.log2(3)) == 405, 'rounding (design 5.4 examples)')


for e in entries:
    need(set(e) == set(REPO_TYPES), '%s: fields %s' % (e['name'], sorted(set(e) ^ set(REPO_TYPES))))
    for k, t in REPO_TYPES.items():
        need(typed(e.get(k), t), '%s.%s has type %s' % (e['name'], k, type(e.get(k)).__name__))
    for k, sub in SUB_TYPES.items():
        if isinstance(e.get(k), dict):
            need(set(e[k]) == set(sub), '%s.%s fields %s' % (e['name'], k, sorted(e[k])))
            for kk, t in sub.items():
                need(typed(e[k].get(kk), t), '%s.%s.%s has type %s' % (e['name'], k, kk, type(e[k].get(kk)).__name__))
    for k, allowed in ENUMS.items():
        need(e[k] in allowed, '%s.%s=%r' % (e['name'], k, e[k]))
    need(e['timeline']['basis'] in ('FC', 'OC', 'FH', 'LU') and e['card']['line2Source'] in ('description', 'quote', 'fact'),
         e['name'] + ': basis or line2Source')
    for k in ('updated', 'firstCommit', 'lastCommit'):
        need(e[k] is None or re.fullmatch(r'\d{4}-\d\d-\d\d', e[k]), '%s.%s date' % (e['name'], k))
    need(e['url'] == 'https://github.com/aeyakovenko/' + e['name'], e['name'] + ': url')
    need(e['languageColor'] and e['family'] in FAMILIES and e['crest'] in CRESTS, e['name'] + ': colour, family or crest missing')
    need((e['forkKind'] == 'original') == (not e['fork']) and (e['vineSide'] is None) == (not e['fork']), e['name'] + ': fork kind')
    need(not e['gun'] or e['gun']['family'] in GUNS and 1 <= e['gun']['level'] <= 10, e['name'] + ': gun')
    need(e['card']['line2'] and (e['description'] or '') == (e['card']['line2'] if e['card']['line2Source'] == 'description' else ''),
         e['name'] + ': card')
    if e['forkKind'] == 'patched' and e['badge'] != 'HEAD':           # badge numbers are stated in the research
        for x in re.findall(r'\d+', e['badge']):
            text = research(REPOS[POS[e['name']]]).lower()
            need(re.search(r'\b%s\b' % x, text) or any(re.search(r'\b%s\b' % w, text) for w in WORDS.get(int(x), ())),
                 '%s: badge number %s not in the research' % (e['name'], x))
    if e['timeline']['basis'] == 'OC':                                # the OC date is stated in the research
        need(any(e['timeline']['date'] in research(r) for r in REPOS if r['name'] == e['name'] or e['name'] in research(r)),
             '%s: OC date %s not in repos.json' % (e['name'], e['timeline']['date']))
BY = {r['name']: r for r in REPOS}
need((BY.get('mcp', {}).get('lastCommitAuthor') or '').lower().startswith('anatoly') and BADGES.get('mcp') == 'HEAD', 'mcp HEAD badge')
need([e['name'] for e in entries if e['moteCommits'] is None] == [FIXED_MOTES_REPO], 'only %s has no mote count' % FIXED_MOTES_REPO)
need(re.search(r'\b%d of its \d+ commits are his' % HOME_HIS, BY.get(HOME, {}).get('summary', '')), 'homepage commit count')

# order, eras and dates are monotonic, and each era holds its dates (5.2, 5.3)
for a, b in zip(entries, entries[1:]):
    need(a['timeline']['date'] <= b['timeline']['date'], 'dates go back at ' + b['name'])
    need(a['slot']['t0Exact'] < b['slot']['t0Exact'] and a['slot']['s0Exact'] < b['slot']['s0Exact'], 'time goes back at ' + b['name'])
    need([x['id'] for x in ERAS].index(a['era']) <= [x['id'] for x in ERAS].index(b['era']), 'era goes back at ' + b['name'])
    need(b['starBase'] == a['starBase'] + a['stars'], 'starBase at ' + b['name'])
for x, y in zip(ERAS, ERAS[1:]):
    need(day(y['frm']) - day(x['to']) == datetime.timedelta(1), 'eras %s and %s are not contiguous' % (x['id'], y['id']))
need(ERAS[0]['frm'] == entries[0]['timeline']['date'] and ERAS[-1]['to'] == LISTING_DATE, 'era span')
for want in ('mesos-edsl scala', 'dcos-erlang-bootstrap tcp_metrics', 'percolator-match percolator-cli',
             'percolator-lean lean-svm', 'lean-svm-jit sbpf', 'svm-antt percolator-rattle'):
    a, b = want.split()
    need(a in names_out and b in names_out and names_out.index(a) + 1 == names_out.index(b), 'tie order: %s before %s' % (a, b))
need(names_out[-1] == TIP_AFTER, 'last repo is not ' + TIP_AFTER)

# totals and the design's own counts (8, 5.3, 5.4)
kinds = {k: sum(e['forkKind'] == k for e in entries) for k in ('original', 'mirror', 'patched')}
eras_n = [x['count'] for x in eras_out]
need(game['totals']['stars'] == sum(r['stars'] for r in REPOS) == 1177 and game['totals']['forks'] == sum(r['forks'] for r in REPOS) == 522,
     'stars or forks total')
need(kinds['original'] == sum(not r['fork'] for r in REPOS) and kinds['mirror'] + kinds['patched'] == sum(r['fork'] for r in REPOS),
     'originals or forks total')
need(eras_n == [13, 12, 20, 18] == [int(x['repos']) for x in ERA_TAB], 'era counts %s' % eras_n)
need(sum(e['live'] for e in entries) == LIVE_N == 13 and kinds['mirror'] == 13 and kinds['patched'] == 17, 'LIVE, mirror or patched count')
need(sorted(OC) == sorted(BADGES) and sorted(MIRRORS) == sorted(e['name'] for e in entries if e['forkKind'] == 'mirror'), 'fork lists')
need(sum(e['motes'] for e in entries) == MOTE_TOTAL == 498, 'motes total')
need(sum(e['bugs'] for e in entries) == BUG_TOTAL == 464, 'bugs total')
need(sum(e['rings']['count'] for e in entries) == 162, 'rings total')
need(sorted(CREST_OF) == sorted(names_out), 'crest table does not cover the 63')
need(all(FAMILY_COUNT[f] == sum(e['family'] == f for e in entries) for f in FAMILY_COUNT), 'family counts (7.1)')
need(sorted(HERO_SEC) == sorted(e['name'] for e in entries if e['role'] == 'hero') and len(HERO_SEC) == 12, 'heroes')
need(len({e['twist'] for e in entries if e['twist']}) == 51, 'twist ids not 51 unique')
need(sorted(PROOF) == sorted(e['name'] for e in entries if e['proof']) and len(PROOF) == 7, 'proof repos')
for x, e in zip(ERA_TAB, eras_out):
    mine = [en for en in entries if en['era'] == e['id']]
    for col, val in (('stars', sum(en['stars'] for en in mine)), ('motes', sum(en['motes'] for en in mine)),
                     ('bugs', sum(en['bugs'] for en in mine))):
        need(number(x[col]) == val, 'era %s %s table=%s computed=%s' % (e['id'], col, x[col], val))
    need(names(x['heroes']) == [en['name'] for en in mine if en['role'] == 'hero'], 'era %s heroes' % e['id'])
quiet = [e for e in entries if e['slot']['gapBefore']]
need([e['name'] for e in quiet] == QUIET_BEFORE and len(quiet) == QUIET_N and cs(sum(e['slot']['gapBefore'] for e in quiet)) == cs(QUIET_SUM),
     'quiet stretches')
need([tip_t_cs / 100, game['run']['tipT'], end_t_cs / 100, rhu(tip_s, 1), game['run']['tipS'], rhu(length, 1), game['run']['length']]
     == RESULT and game['run']['tipT'] == 441.7 and game['run']['tipS'] == 20547 and game['run']['length'] == 20963,
     'run result %s' % RESULT)
need(sorted(e['name'] for e in entries if e['card']['line2Source'] == 'fact' and e['name'] != 'percolator-cli') == sorted(FACT13),
     'fact cards differ from ARCHITECTURE 15')
need(FIXED.keys() == {'aeyakovenko.github.io', 'aws'}, 'fixed rings')


def strings(node, path):
    if isinstance(node, str):
        yield path, node
    elif isinstance(node, dict):
        for k, val in node.items():
            yield from strings(val, path + '.' + k)
    elif isinstance(node, list):
        for k, val in enumerate(node):
            yield from strings(val, path + '.' + (node[k]['name'] if isinstance(val, dict) and 'name' in val else str(k)))


EXEMPT = ('.repos.options.summary', '.repos.options.detail', '.repos.options.card.line2')   # options' own research facts
for path, text in strings(game, ''):
    need(not re.search(r'\$\d', text) or path in EXEMPT, 'money figure in ' + path)
    need(not any(w in text for w in ('$6,377', '$637', 'capture-the-flag')), 'percolator-cli prize text in ' + path)


# ---- the data contract: names and JSON types of the ARCHITECTURE 15 examples --------------------

def jtype(v):
    return ('null' if v is None else 'boolean' if isinstance(v, bool) else 'number' if isinstance(v, (int, float))
            else 'string' if isinstance(v, str) else 'array' if isinstance(v, list) else 'object')


def at(path, patterns):
    """path matches one of patterns, where * stands for one path segment."""
    return any(re.fullmatch(re.escape(p).replace(r'\*', r'[^.\[\]]+'), path) for p in patterns)


def conforms(example, value, path, maps=(), free=(), items=None):
    """Problems where value lacks a name the contract example shows, or has another JSON type there.

    null on either side is not typed: the contract writes null where a field does not apply. `maps` are
    the paths of objects keyed by data ids (languages, families, ...): the example's keys must be there
    and every entry must match the example entry of the same key, else the first one. `free` are the
    paths of objects whose keys and values are data (a model's tint and variants), checked elsewhere.
    `items` gives the example element of an array path when the contract shows it separately (a repo)."""
    items = items or {}
    if example is None or value is None:
        return []
    where = path or 'the top level'
    if jtype(example) != jtype(value):
        return ['%s is %s, the contract has %s' % (where, jtype(value), jtype(example))]
    out = []
    if isinstance(example, dict) and at(path, free):
        pass
    elif isinstance(example, dict) and at(path, maps):
        out += ['%s has no %s entry' % (where, k) for k in example if k not in value]
        first = next(iter(example.values()))
        for k, v in value.items():
            out += conforms(example.get(k, first), v, '%s.%s' % (path, k), maps, free, items)
    elif isinstance(example, dict):
        for k, ex in example.items():
            sub = '%s.%s' % (path, k)
            out += ['%s is missing' % sub] if k not in value else conforms(ex, value[k], sub, maps, free, items)
    elif isinstance(example, list) and example:
        ex = items.get(path, example[0])
        for i, v in enumerate(value):
            label = (v.get('name') or v.get('id')) if isinstance(v, dict) else None
            out += conforms(ex, v, '%s[%s]' % (path, label or i), maps, free, items)
    return out


GAME_EX, REPO_EX = examples('15. ')[:2]                       # the third is credits.json (build-credits.py)
PROBLEMS += ['contract (ARCHITECTURE 15): ' + p for p in
             conforms(GAME_EX, game, '', maps=('.languages', '.families', '.crests', '.guns'), items={'.repos': REPO_EX})]

# The family star shapes and bug formations are ids of PF.layout.shapes (ARCHITECTURE 7.3; GAME_DESIGN 10).
# GAME_DESIGN 7.1 lays bugs out in two star-shape figures that 7.3's formation list omits (go: ring,
# tex: lines), and GAME_DESIGN 10 has the cloud star shape (erlang's twin clusters) that 7.3 omits, so a
# formation may also be a star-shape id.
A73 = section('7.3 ', 'ARCHITECTURE.md')
words = lambda s: [w.strip() for w in re.sub(r'\([^)]*\)|\bor ', '', s).split(',')]
STAR_IDS = set(words(find(r'shape: ([\w, ]+)$', A73, 'star shapes', 'ARCHITECTURE.md')[1]))
STAR_IDS |= set(words(find(r'Places the stars as (.+?) \(digits', section('10. '), 'star shapes')[1]))
BUG_IDS = set(words(find(r'formation: ([\w, ]+)$', A73, 'bug formations', 'ARCHITECTURE.md')[1]))
BUG_IDS |= set(words(find(r'Bugs as (.+?)\. \|', section('10. '), 'bug formations')[1]))
for f, val in FAMILIES.items():
    need(val['starShape'] in STAR_IDS, 'family %s: star shape %s is not a PF.layout.shapes.stars id' % (f, val['starShape']))
    need(val['formation'] in BUG_IDS | STAR_IDS, 'family %s: formation %s is not a shapes id' % (f, val['formation']))

# ---- data/hashchain.json (GAME_DESIGN 9.4, ARCHITECTURE 10 and 15) ------------------------------------
S94, A15 = section('9.4 '), section('15. ', 'ARCHITECTURE.md')
CHAIN_REPO = find(r'^### 9\.4 (\S+) ', MD, 'the 9.4 repo')[1]
CHAIN_SEED = find(r"seeded with the 64-byte block '([^']+)' written twice", S94, 'genesis seed')[1]
m = find(r'h0 = SHA-256\(seed64\), h\(i\+1\) = SHA-256\(the 32 raw bytes of h\(i\)\), ([\d,]+) entries, one per (\d+) m row of hash '
         r'tiles from here to the tip \(about ([\d,]+) rows; ARCHITECTURE 10\)\. It is labelled "([^"]+)"', S94, 'the hash chain')
CHAIN_N, CHAIN_ROW_M, CHAIN_ROWS, CHAIN_LABEL = number(m[1]), number(m[2]), number(m[3]), m[4]
m = find(r'`\{seed, algo: "([^"]+)", note: "([^"]+)", hex: \[(\d+) strings of (\d+) hex chars\]\}`, where seed is `([^`]+)` '
         r'\((\d+) ASCII bytes, so seed x2 is (\d+) bytes\).*?Check value: `hex\[0\]` is `([0-9a-f]+)`', A15,
         'the hashchain.json shape', 'ARCHITECTURE.md')
ALGO, NOTE, CHAIN_N2, CHARS, SEED2, SEED_BYTES, SEED2_BYTES, CHECK = m[1], m[2], int(m[3]), int(m[4]), m[5], int(m[6]), int(m[7]), m[8]
m = find(r"Hash tiles come in rows every (\d+) m of s, starting with row 0 at (\S+)'s genesis tile \(\S+ \+([\d.]+) s\)",
         section('10. ', 'ARCHITECTURE.md'), 'the hash tile rows', 'ARCHITECTURE.md')
ROW_M, ROW_REPO, GENESIS_SEC = int(m[1]), m[2], float(m[3])
need(CHAIN_SEED == SEED2 and len(CHAIN_SEED.encode('ascii')) == SEED_BYTES == 32 and SEED2_BYTES == 2 * SEED_BYTES == 64,
     'hash chain seed: design 9.4 %r, ARCHITECTURE 15 %r (%d ASCII bytes)' % (CHAIN_SEED, SEED2, len(CHAIN_SEED)))
need(CHAIN_N == CHAIN_N2 == 2600 and CHARS == 16, 'hash chain length: design 9.4 %s, ARCHITECTURE 15 %s' % (CHAIN_N, CHAIN_N2))
chain, h = [], hashlib.sha256((CHAIN_SEED * 2).encode('ascii')).digest()      # h0 = SHA-256(seed x2, 64 bytes)
for _ in range(CHAIN_N2):
    chain.append(h.hex()[:CHARS])
    h = hashlib.sha256(h).digest()                                             # h[i+1] = SHA-256(raw 32 bytes of h[i])
need(chain[0] == CHECK == '8aa42f67bbb975fb', 'hash chain hex[0] is %s, ARCHITECTURE 15 check value %s' % (chain[0], CHECK))
need(len(chain) == 2600 and len(set(chain)) == len(chain) and all(re.fullmatch(r'[0-9a-f]{16}', x) for x in chain),
     'hash chain: not 2,600 distinct 16-hex strings')
need(CHAIN_REPO == ROW_REPO == 'loom-1' and CHAIN_ROW_M == ROW_M, 'hash tiles: design 9.4 and ARCHITECTURE 10 differ')
loom = next((e['slot'] for e in entries if e['name'] == ROW_REPO), {'s0Exact': 0.0, 'v': 0.0})
need(loom['v'] > 0, 'hash tiles: no slot for ' + ROW_REPO)
genesis_s = loom['s0Exact'] + GENESIS_SEC * loom['v']                           # row 0, loom-1 +1.0 s
rows = math.floor((game['run']['lengthExact'] - genesis_s) / ROW_M) + 1        # rows 0..k up to the end of the road
need(rows <= len(chain) and abs(rows - CHAIN_ROWS) <= 1,
     'hash tiles: %d rows from s %.2f to the road end; the chain has %d, the design says about %d'
     % (rows, genesis_s, len(chain), CHAIN_ROWS))
HASHCHAIN = {'seed': CHAIN_SEED, 'algo': ALGO, 'note': NOTE, 'label': CHAIN_LABEL, 'hex': chain}

# ---- data/models.json: WORLD's manifest against ARCHITECTURE 16 and the ids of ASSETS.md 11 ---------
A16 = section('16. ', 'ARCHITECTURE.md')
MODELS_EX = examples('16. ')[0]
LOADS = re.findall(r"'(\w+)'", find(r"\*\*`load`:\*\* (.+?) load in the background", A16, 'load groups', 'ARCHITECTURE.md')[1])
SHADINGS = re.findall(r'`(\w+)`', find(r'\*\*`shading`:\*\* (.+?), per ASSETS', A16, 'shadings', 'ARCHITECTURE.md')[1])
TINT_VALUES = re.findall(r'`(\w+)`', find(r'Values: (.+?), or a hex string', A16, 'tint values', 'ARCHITECTURE.md')[1])
TINT_VALUES = [v for v in TINT_VALUES if v != 'setColorAt']
SPARE_IDS = re.findall(r'unless WORLD lists `(\w+)` in the manifest', ARCH)        # ARCHITECTURE 3: hex_tile may be listed
NODE = re.compile(r'[a-z][a-z0-9_]*')
CREST_IDS = [r['id'].strip('`') for r in tables(section('7. ', 'ASSETS.md'))[1]]
ASSET_IDS = {}
for r in tables(section('11. ', 'ASSETS.md'))[0]:
    ids = CREST_IDS if '...' in r['id'] else [r['id']]
    need(ids[0] == r['id'].split()[0] and ids[-1] == r['id'].split()[-1], 'ASSETS 11 row ' + r['id'])
    cell = r['instanced (max)']
    count = re.search(r'up to (\d+)', cell) or re.search(r'(\d+)', cell)
    keys = [k.strip(' `') for clause in r['tint'].split(';') if ':' in clause for k in clause.split(':')[0].split(',')]
    for i in ids:
        ASSET_IDS[i] = {'kind': r['kind'], 'load': r['load'], 'shading': r['shading'], 'tint': keys,
                        'instanced': cell.startswith('yes') or 'instanced set' in cell, 'maxInstances': int(count[1])}
ID_COUNT = int(find(r'That is (\d+) model ids', section('11. ', 'ASSETS.md'), 'the id count', 'ASSETS.md')[1])
PROCEDURAL = re.findall(r'`(\w+)` \([^)]*\) stays \*\*procedural\*\*', section('6. ', 'ASSETS.md'))
need(len(ASSET_IDS) == ID_COUNT == 43, 'ASSETS 11: %d ids, the text says %d' % (len(ASSET_IDS), ID_COUNT))
try:
    MANIFEST = json.loads(read('data', 'models.json'))
except (OSError, ValueError) as err:
    MANIFEST = {}
    need(False, 'data/models.json: missing or not JSON (%s)' % err)
MM = MANIFEST.get('models') if isinstance(MANIFEST.get('models'), dict) else {}
PROBLEMS += ['models.json (ARCHITECTURE 16): ' + p for p in
             conforms(MODELS_EX, MANIFEST, '', maps=('.models',), free=('.models.*.tint', '.models.*.variants'))]
need(MANIFEST.get('version') == MODELS_EX['version'] and MANIFEST.get('base') == MODELS_EX['base'], 'models.json: version or base')
need(set(ASSET_IDS) <= set(MM) <= set(ASSET_IDS) | set(SPARE_IDS),
     'models.json ids: missing %s, not in ASSETS 11 %s'
     % (sorted(set(ASSET_IDS) - set(MM)), sorted(set(MM) - set(ASSET_IDS) - set(SPARE_IDS))))
modelled = []
for mid, mo in MM.items():
    if not isinstance(mo, dict):
        continue                                                     # reported by conforms()
    want = ASSET_IDS.get(mid, {})
    for k in ('kind', 'load', 'shading', 'instanced', 'maxInstances'):
        need(k not in want or mo.get(k) == want[k], 'models.json %s.%s=%r, ASSETS 11 says %r' % (mid, k, mo.get(k), want.get(k)))
    need(mo.get('kind') in ('hero', 'prop') and mo.get('load') in LOADS and mo.get('shading') in SHADINGS,
         'models.json %s: kind, load or shading' % mid)
    need(mo.get('origin') in ('center', 'base', 'top') and mo.get('front') == '-Z' and jtype(mo.get('scale')) == 'number'
         and mo['scale'] > 0 and type(mo.get('maxInstances')) is int and mo['maxInstances'] >= 1,
         'models.json %s: origin, front, scale or maxInstances' % mid)
    nodes = mo.get('nodes') if isinstance(mo.get('nodes'), dict) else {}
    req, opt = nodes.get('required') or [], nodes.get('optional') or []
    named = req + opt
    need(all(type(n) is str and NODE.fullmatch(n) for n in named) and len(set(named)) == len(named),
         'models.json %s: node names (lowercase snake_case, each once)' % mid)
    tint = mo.get('tint') if isinstance(mo.get('tint'), dict) else {}
    tint_ok = lambda v: type(v) is str and (v in TINT_VALUES or bool(HEX.fullmatch(v)))
    need(set(want.get('tint', [])) <= set(tint) and all(tint_ok(v) for v in tint.values()),
         'models.json %s: tint %s (ASSETS 11 keys %s; values %s or a hex)' % (mid, tint, want.get('tint'), TINT_VALUES))
    variants = mo.get('variants') if isinstance(mo.get('variants'), dict) else {}
    var_mats = set()                                                  # variant keys: material names, or the three flags
    for vname, var in variants.items():
        if not need(isinstance(var, dict), 'models.json %s.variants.%s is not an object' % (mid, vname)):
            continue
        for k, v in var.items():
            ok = (type(v) is int and v >= 1 if k == 'maxInstances' else type(v) is bool if k == 'badge'
                  else type(v) is list and set(v) <= set(named) if k == 'hide' else tint_ok(v))
            need(ok, 'models.json %s.variants.%s.%s=%r' % (mid, vname, k, v))
            var_mats |= set() if k in ('maxInstances', 'badge', 'hide') else {k}
    need(type(mo.get('fallback')) is str and NODE.fullmatch(mo['fallback']), 'models.json %s: no procgen fallback id' % mid)
    fname = mo.get('file')
    if fname is None:
        continue                                                     # not modelled yet: the loader requests nothing
    fpath = os.path.join(ROOT, MANIFEST.get('base', ''), fname) if type(fname) is str else ''
    if not need(type(fname) is str and re.fullmatch(r'[a-z0-9_]+\.gltf', fname) and os.path.isfile(fpath),
                'models.json %s: file %r is not a .gltf in %s' % (mid, fname, MANIFEST.get('base'))):
        continue
    try:
        gltf = json.loads(read(MANIFEST['base'], fname))
    except ValueError as err:
        need(False, 'models.json %s: %s is not JSON (%s)' % (mid, fname, err))
        continue
    have = {n.get('name') for n in gltf.get('nodes', [])}
    mats = {x.get('name') for x in gltf.get('materials', [])}
    need(set(req) <= have, 'models.json %s: %s lacks required nodes %s' % (mid, fname, sorted(set(req) - have)))
    tint_mats = set(want.get('tint', [])) | var_mats
    need(tint_mats <= mats, 'models.json %s: %s lacks tint materials %s' % (mid, fname, sorted(tint_mats - mats)))
    modelled.append(mid)
for f, val in FAMILIES.items():                                      # game-data's model ids exist (or stay procedural)
    need(val['model'] in MM or val['model'] in PROCEDURAL, 'family %s: model %s is not in models.json' % (f, val['model']))
for c, val in CRESTS.items():
    need(val['model'] in MM, 'crest %s: model %s is not in models.json' % (c, val['model']))

# ---- report -----------------------------------------------------------------
print('repos %d (originals %d, forks %d: mirror %d, patched %d), stars %d, forks %d, LIVE %d'
      % (len(entries), kinds['original'], kinds['mirror'] + kinds['patched'], kinds['mirror'], kinds['patched'],
         game['totals']['stars'], game['totals']['forks'], sum(e['live'] for e in entries)))
print('repos.json: %d repos, stars %d, forks %d, originals %d, forks %d'
      % (len(REPOS), sum(r['stars'] for r in REPOS), sum(r['forks'] for r in REPOS), sum(not r['fork'] for r in REPOS),
         sum(r['fork'] for r in REPOS)))
print('rings %d, motes %d, bugs %d; heroes %d, twists %d; quiet stretches %d (%.2f s)'
      % (sum(e['rings']['count'] for e in entries), sum(e['motes'] for e in entries), sum(e['bugs'] for e in entries),
         len(HERO_SEC), sum(1 for e in entries if e['twist']), len(quiet), sum(e['slot']['gapBefore'] for e in quiet)))
for e in eras_out:
    mine = [en for en in entries if en['era'] == e['id']]
    print('era %-3s %-14s %s..%s  repos %2d  stars %4d  motes %3d  bugs %3d  t0 %5.1f..%5.1f  first %s, last %s'
          % (e['id'], e['name'], e['from'], e['to'], e['count'], sum(x['stars'] for x in mine), sum(x['motes'] for x in mine),
             sum(x['bugs'] for x in mine), mine[0]['slot']['t0'], mine[-1]['slot']['t0'], mine[0]['name'], mine[-1]['name']))
print('run: tip t %.2f (%.1f) s %.2f (%d), end t %.2f (%.1f), road %.2f m (%d)'
      % (tip_t_cs / 100, game['run']['tipT'], tip_s, game['run']['tipS'], end_t_cs / 100, game['run']['endT'], length,
         game['run']['length']))
print('hash chain: %d x %d hex from %r x2, hex[0] %s; hash tile rows %d (s %.2f to %.2f, every %d m)'
      % (len(chain), CHARS, CHAIN_SEED, chain[0], rows, genesis_s, game['run']['lengthExact'], ROW_M))
print('models.json: %d ids (ASSETS 11: %d), %d with a model file, %d on their procgen fallback'
      % (len(MM), len(ASSET_IDS), len(modelled), len(MM) - len(modelled)))
if PROBLEMS:
    print('\n'.join(PROBLEMS))
    print('FAILED: %d problem(s); %s and %s not written' % (len(PROBLEMS), os.path.relpath(OUT, ROOT), os.path.relpath(HASH_OUT, ROOT)))
    sys.exit(1)
print('validated: 63 unique names (repos.json, listing, Tables A and B), Table A matches every column, '
      'fields typed, dates and eras monotonic, totals match repos.json, honesty checks pass, '
      'names and types follow ARCHITECTURE 15, hash chain checked, models.json follows ARCHITECTURE 16 and ASSETS 11')
if '--check' not in sys.argv[1:]:
    for path, doc in ((OUT, game), (HASH_OUT, HASHCHAIN)):
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(doc, f, indent=1, sort_keys=True, ensure_ascii=False)
            f.write('\n')
        print('wrote %s (%d bytes)' % (os.path.relpath(path, ROOT), os.path.getsize(path)))
