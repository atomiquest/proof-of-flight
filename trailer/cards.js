#!/usr/bin/env node
/* Proof of Flight · trailer/cards.js · renders the trailer's text cards as 1280x720 PNGs (Playwright, local fonts)
 *   node trailer/cards.js [outDir]
 * Fonts: Inter and JetBrains Mono from the system (fc-list); no web fonts are fetched.
 * The plane mark is the title screen's own SVG (index.html); the skyline is the title's 63-bar language skyline,
 * computed the same way as js/ui/menus.js from data/game-data.json.
 */
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const REPO = process.env.PF_REPO || path.resolve(__dirname, '..');
const OUT = process.argv[2] || path.join(__dirname, 'cards');
fs.mkdirSync(OUT, { recursive: true });

const d = JSON.parse(fs.readFileSync(path.join(REPO, 'data/game-data.json'), 'utf8'));
function skyline(ink) {
  const n = d.repos.length, W = n * 4;
  const bars = d.repos.map((r, i) => {
    const lang = d.languages[r.language] || null;
    const color = (lang && lang.lifted) || r.languageColor || (d.constants && d.constants.noneLanguage) || '#9aa3a8';
    const h = Math.min(38, 5 + 3.6 * Math.log2(1 + r.stars));
    return `<rect x="${i * 4 + 0.6}" y="${40 - h}" width="2.8" height="${h}" rx="0.6" fill="${color}"${r.forkKind === 'mirror' ? ' fill-opacity="0.45"' : ''}/>`;
  }).join('');
  return `<svg class="sky" viewBox="0 0 ${W} 40" preserveAspectRatio="none">${bars}</svg>`;
}
function mark(ink, wing, keel, trail) {
  return `<svg class="mark" viewBox="0 0 160 44"><path d="M4 39C30 41 52 33 76 25S110 14 121 15" fill="none" stroke="${trail}" stroke-width="2" stroke-dasharray="5 6" stroke-linecap="round"/>` +
    `<path d="M157 7 133 15 125 31Z" fill="${keel}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>` +
    `<path d="M157 7 116 3 133 15Z" fill="${wing}" stroke="${ink}" stroke-width="2.2" stroke-linejoin="round"/>` +
    `<path d="M157 7 133 15" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round"/></svg>`;
}

const PAPER = { bg: '#f7f7f4', ink: '#1f2328', ink2: '#59636e', wing: '#fdfdfb', keel: '#c9ccc6' };
const DARK = { bg: '#1b2024', ink: '#ecebe7', ink2: '#b4b6b2', wing: '#39424a', keel: '#22292e' };

// name, theme, html body
const cards = [
  ['card-repos', PAPER, `<div class="big">63 public repositories</div><div class="sub">of github.com/aeyakovenko, one landmark each</div>`],
  ['card-years', DARK, `<div class="big">2013 to 2026</div><div class="sub">in the order they were started</div>`],
  ['card-stars', PAPER, `<div class="big">1,177 real stars</div><div class="sub">one pickup per star</div>`],
  ['card-sorry', DARK, `<div class="big">Every hit is a <span class="mono">sorry</span></div><div class="sub">a clean run ends in QED</div>`],
  ['card-end', PAPER, `<div class="endwrap">${mark(PAPER.ink, PAPER.wing, PAPER.keel, PAPER.ink2)}<div class="title">Proof of Flight</div>${skyline(PAPER.ink)}</div>`],   // the title and skyline only (no play line, link or disclaimer line)
];

function page(theme, body) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;width:1280px;height:720px;background:${theme.bg};color:${theme.ink};font-family:'Inter',sans-serif;
    -webkit-font-smoothing:antialiased;}
  body{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;}
  .big{font-size:76px;font-weight:700;letter-spacing:-0.02em;line-height:1.1;}
  .sub{margin-top:22px;font-size:32px;font-weight:500;color:${theme.ink2};letter-spacing:-0.005em;}
  .mono{font-family:'JetBrains Mono',monospace;font-weight:700;font-size:0.92em;letter-spacing:0;}
  .endwrap{display:flex;flex-direction:column;align-items:center;}
  .mark{width:150px;height:41px;margin-bottom:14px;}
  .title{font-size:112px;font-weight:700;letter-spacing:-0.035em;line-height:1;}
  .sky{display:block;width:560px;height:30px;margin-top:22px;border-bottom:2px solid ${theme.ink};}
  .play{margin-top:44px;font-size:34px;font-weight:600;}
  .url{margin-top:10px;font-size:30px;font-weight:500;color:${theme.ink2};font-family:'JetBrains Mono',monospace;}
  .disc{margin-top:58px;font-size:19px;font-weight:400;color:${theme.ink2};}
  </style></head><body>${body}</body></html>`;
}

(async () => {
  const browser = await chromium.launch();
  const pg = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  for (const [name, theme, body] of cards) {
    await pg.setContent(page(theme, body));
    await pg.evaluate(() => document.fonts.ready);
    await pg.screenshot({ path: path.join(OUT, name + '.png') });
    console.log('card', name);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
