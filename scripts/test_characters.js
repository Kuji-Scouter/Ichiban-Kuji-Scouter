// Every figure must belong to at least one character in the Character box
// (CHARACTER_DEFS in site.js), or it could never be found by picking one.
// Runs on every push; locally: node scripts/test_characters.js
// (Mac without Node: jsc scripts/test_characters.js from the repo root).
'use strict';
const read = (typeof require === 'function')
  ? (p => require('fs').readFileSync(require('path').join(__dirname, '..', p), 'utf8'))
  : (p => readFile(p));
const out = (typeof console !== 'undefined' && console.log) ? (s => console.log(s)) : (s => print(s));
const site = read('site.js');
const a = site.indexOf('const CHARACTER_DEFS'), b = site.indexOf('const FORM_SHORTHAND');
if(a < 0 || b < 0) throw new Error('site.js no longer has CHARACTER_DEFS / FORM_SHORTHAND');
const defs = new Function(site.slice(a, b) + '\nreturn {CHARACTER_DEFS, FORM_DEFS};')();
const RAW_SETS = new Function(read('data/raw-sets.js') + '\nreturn RAW_SETS;')();
const missing = [];
let n = 0;
RAW_SETS.forEach(s => s.prizes.forEach(p => {
  n++;
  const name = String(p[1] || '').toLowerCase();
  if(!defs.CHARACTER_DEFS.some(([, t]) => t(name))) missing.push(s.set + ' | ' + p[0] + ' | ' + p[1]);
}));
if(missing.length){
  out('These figures match no character (add a line to CHARACTER_DEFS in site.js):');
  missing.forEach(m => out('  ' + m));
  if(typeof process !== 'undefined') process.exit(1); else throw new Error('character test failed');
}
out('Character test: all ' + n + ' figures belong to at least one character.');
