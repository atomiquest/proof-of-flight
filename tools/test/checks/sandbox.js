/* Proof of Flight · tools/test/checks/sandbox.js · owner CORE · static scan of index.html and js/** for host-forbidden calls (GAME_DESIGN 22 item 16) · public API: check module */
'use strict';

// The scan is literal: the forbidden tokens may not appear in comments either. The one exception to
// '<script src="http': the two three.js CDN tags of lib.THREE_CDN in index.html (the CDN decision).
const fs = require('fs');
const path = require('path');
const lib = require('../lib');

const call = (fn) => new RegExp('(?:^|[^\\w$.])' + fn + '\\s*\\(|\\b(?:window|self|globalThis|top|parent|frames)\\s*\\.\\s*' + fn + '\\s*\\(');
const RULES = [
  ['alert(', call('alert')],
  ['confirm(', call('confirm')],
  ['prompt(', call('prompt')],
  ['window.open', /\bwindow\s*\.\s*open\b/],
  ['navigator.clipboard', /\bnavigator\s*\.\s*clipboard\b/],
  ['requestPointerLock', /requestPointerLock/],
  ['download=', /\bdownload\s*=|setAttribute\(\s*['"]download['"]/],
  ['target="_blank"', /['"]_blank['"]|target\s*=\s*_blank\b/],
  ['<script src="http', /<script[^>]*\bsrc\s*=\s*["']?(?:https?:)?\/\//i],
  ['eval(', call('eval')],
  ['new Function(', /\bnew\s+Function\s*\(/],
  ['document.write', /\bdocument\s*\.\s*write(?:ln)?\s*\(/],
  ['insertAdjacentHTML', /\binsertAdjacentHTML\s*\(/],
  ['outerHTML=', /\.outerHTML\s*=/],
];

function walk(dir, out) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

function lineOf(text, index) { return text.slice(0, index).split('\n').length; }

// The tag that starts at index is one of index.html's two three.js CDN tags, exactly
function allowedCdnTag(text, index, rel) {
  if (rel !== 'index.html') return false;
  const tag = /^<script\b[^>]*>/i.exec(text.slice(index));
  const src = tag && /\bsrc="([^"]+)"/.exec(tag[0]);
  return !!(src && lib.THREE_CDN[src[1]]);
}

// innerHTML may only be assigned one string literal (a static template with no data and no ${}).
function innerHtmlIssues(text) {
  const issues = [];
  const re = /\.innerHTML\s*(\+?=)(?!=)\s*/g;
  let m;
  while ((m = re.exec(text))) {
    const rest = text.slice(re.lastIndex);
    const lit = /^(?:'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\$]|\$(?!\{))*`)\s*(?:[;,)}\n]|$)/.exec(rest);
    if (m[1] === '+=' || !lit) issues.push({ index: m.index, msg: 'innerHTML is assigned something other than one string literal' });
  }
  return issues;
}

module.exports = {
  name: 'sandbox',
  viewports: null,
  run({ root }) {
    const files = [path.join(root, 'index.html')].concat(walk(path.join(root, 'js'), []));
    const failures = [];
    let mathRandom = 0;
    for (const file of files) {
      if (!fs.existsSync(file)) { failures.push('missing ' + path.relative(root, file)); continue; }
      const rel = path.relative(root, file);
      const text = fs.readFileSync(file, 'utf8');
      for (const [name, re] of RULES) {
        const g = new RegExp(re.source, re.flags.indexOf('g') >= 0 ? re.flags : re.flags + 'g');
        let m;
        while ((m = g.exec(text))) {
          if (name === '<script src="http' && allowedCdnTag(text, m.index, rel)) continue;
          failures.push(rel + ':' + lineOf(text, m.index) + ' ' + name + ': ' + text.slice(m.index, m.index + 60).split('\n')[0].trim());
          if (m[0] === '') g.lastIndex++;
        }
      }
      for (const i of innerHtmlIssues(text)) failures.push(rel + ':' + lineOf(text, i.index) + ' ' + i.msg);
      if (rel !== path.join('js', 'save.js') && /\blocalStorage\b/.test(text)) {
        failures.push(rel + ':' + lineOf(text, text.search(/\blocalStorage\b/)) + ' localStorage outside js/save.js (only PF.save may touch it)');
      }
      mathRandom += (text.match(/\bMath\.random\s*\(/g) || []).length;
    }
    return { failures, notes: { files: files.length, mathRandom } };
  },
};
