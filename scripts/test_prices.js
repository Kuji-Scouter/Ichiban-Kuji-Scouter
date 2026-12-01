// Tests for the site's price maths, run on every push (GitHub Actions, Node)
// and locally with:  node scripts/test_prices.js
// (on a Mac without Node:  /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc scripts/test_prices.js)
//
// Part 1 pins down each price rule with small hand-made examples.
// Part 2 recomputes every figure's eBay and Mercari price with the site's own
// code (site.js) and compares it with tests/expected-prices.json, which the
// separate Python price tools write after each refresh. If the two ever
// disagree, one of them changed behaviour and the push is flagged.
'use strict';
const read = (typeof require === 'function')
  ? (p => require('fs').readFileSync(require('path').join(__dirname, '..', p), 'utf8'))
  : (p => readFile(p));                      // jsc, run from the repo root
const out = (typeof console !== 'undefined' && console.log) ? (s => console.log(s)) : (s => print(s));

// ── Load the price functions straight out of site.js ──────────────────────
const SRC = read('site.js');
function grabFunction(name){
  const start = SRC.indexOf('function ' + name + '(');
  if(start < 0) throw new Error('site.js no longer has function ' + name);
  let i = SRC.indexOf('{', start), depth = 0;
  for(; i < SRC.length; i++){
    if(SRC[i] === '{') depth++;
    else if(SRC[i] === '}' && --depth === 0) return SRC.slice(start, i + 1);
  }
  throw new Error('could not read function ' + name);
}
function grabConst(name){
  const m = SRC.match(new RegExp('const ' + name + '\\s*=\\s*[^;]+;'));
  if(!m) throw new Error('site.js no longer has const ' + name);
  return m[0];
}
const code = ['PRICE_FLOOR_DATE', 'PRICE_RECENT_START', 'PRICE_YEAR_START', 'PRICE_FRESH_DAYS', 'PRICE_MIN_SALES'].map(grabConst).join('\n')
  + '\n' + grabFunction('typicalNewPrice') + '\n' + grabFunction('trailing3moAvg')
  + '\nreturn {typicalNewPrice, trailing3moAvg};';
const {typicalNewPrice, trailing3moAvg} = new Function(code)();

let failures = 0, passes = 0;
function check(label, got, want){
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if(g === w) passes++;
  else { failures++; out('FAIL  ' + label + '\n      expected ' + w + '\n      got      ' + g); }
}
const sale = (date, price, extra) => Object.assign({date, price, condition: 'new'}, extra || {});
const pick = r => r && {price: r.price, n: r.n, window: r.window, low: r.low};

// ── Part 1: the rules ────────────────────────────────────────────────────
const A = '2026-11-30';
check('5 recent sales from 3+ listings use the last 3 months',
  pick(typicalNewPrice([sale('2026-10-01', 100), sale('2026-10-10', 110), sale('2026-11-01', 120), sale('2026-11-10', 130), sale('2026-11-20', 140), sale('2026-03-01', 999)], A)),
  {price: 120, n: 5, window: '3mo', low: false});
check('median of an even count is the average of the middle two',
  typicalNewPrice([sale('2026-09-10', 100), sale('2026-09-20', 110), sale('2026-10-01', 120), sale('2026-11-01', 130), sale('2026-11-02', 140), sale('2026-11-03', 150)], A).price,
  125);
check('one freak sale does not move the median',
  typicalNewPrice([sale('2026-10-01', 100), sale('2026-10-02', 105), sale('2026-10-03', 110), sale('2026-10-04', 108), sale('2026-10-05', 5000)], A).price,
  108);
check('too few recent sales fall back to this year',
  pick(typicalNewPrice([sale('2026-02-01', 50), sale('2026-05-01', 60), sale('2026-11-01', 70)], A)),
  {price: 60, n: 3, window: 'ytd', low: false});
check('falls back to sales since 2025',
  pick(typicalNewPrice([sale('2025-03-01', 40), sale('2025-06-01', 44), sale('2026-04-01', 48)], A)),
  {price: 44, n: 3, window: 'y25', low: false});
check('rare figures reach back to 2024 only when that makes a solid price',
  pick(typicalNewPrice([sale('2024-03-01', 300), sale('2024-08-01', 320), sale('2025-07-01', 340)], A)),
  {price: 320, n: 3, window: 'y24', low: false});
check('sales before 2024 are ignored',
  typicalNewPrice([sale('2023-12-31', 999)], A),
  null);
check('used / unverified sales are ignored',
  typicalNewPrice([Object.assign(sale('2026-11-01', 80), {condition: 'used'}), sale('2026-11-02', 100)], A).price,
  100);
check('fewer than 3 sales is low confidence',
  pick(typicalNewPrice([sale('2026-11-01', 90), sale('2026-11-05', 110)], A)),
  {price: 100, n: 2, window: 'y25', low: true});
check('one listing counts as at most 3 sales',
  typicalNewPrice([sale('2026-11-01', 200, {qty: 10})], A).n,
  3);
check('a single seller alone is low confidence',
  typicalNewPrice([sale('2026-11-01', 200, {qty: 3})], A).low,
  true);
check('bad dates and missing prices are skipped',
  typicalNewPrice([sale('not a date', 1), {date: '2026-11-01', price: null, condition: 'new'}, sale('2026-11-01', 75)], A).price,
  75);
check('price is rounded to cents',
  typicalNewPrice([sale('2026-11-01', 10.005), sale('2026-11-02', 10.006)], A).price,
  10.01);
check('older trailing average still works for figures without confirmed-new sales',
  trailing3moAvg([{date: '2026-01-01', price: 10}, {date: '2026-11-01', price: 20}, {date: '2026-11-20', price: 40}]),
  30);

// ── Part 2: every figure, site code vs the Python price tools ───────────
const expected = JSON.parse(read('tests/expected-prices.json'));
const E = JSON.parse(read('data/ebay-prices.json'));
const M = JSON.parse(read('data/mercari-prices.json'));
const keys = new Set(Object.keys(expected));
let compared = 0;
function compare(key, market, got){
  const want = (expected[key] || {})[market] || null;
  const g = got && {price: got.price, n: got.n, lo: got.lo, hi: got.hi, window: got.window, low: got.low};
  compared++;
  check(market + ' price for ' + key, g, want);
}
Object.entries(E).forEach(([k, v]) => {
  if(!v || !Array.isArray(v.ebayHistory) || !v.ebayHistory.length) return;
  compare(k, 'ebay', typicalNewPrice(v.ebayHistory, v.ebayUpdated)); keys.delete(k);
});
Object.entries(M).forEach(([k, v]) => {
  if(!v || !Array.isArray(v.mercariHistory) || !v.mercariHistory.length) return;
  const rows = v.mercariHistory.map(r => ({date: r.date, price: r.price, condition: 'new'}));
  compare(k, 'mercari', typicalNewPrice(rows, v.mercariUpdated)); keys.delete(k);
});
keys.forEach(k => check('figure in expected-prices.json has sales on file: ' + k, false, true));

out('Price tests: ' + passes + ' passed, ' + failures + ' failed (' + compared + ' figure prices compared).');
if(failures){
  out('If prices were just refreshed on purpose, regenerate tests/expected-prices.json with the price tools (audit/expected_prices.py).');
  if(typeof process !== 'undefined') process.exit(1); else throw new Error('price tests failed');
}
