/* ===== ICHIBAN KUJI SCOUTER — DATA + APP =====
 * Prize tuple format:
 *   [prize, character, mfcId|null, bbtsUsd|null, mercariJpy|null, ebayUsd|null,
 *    sagaOverride|null, animeOverride|null, bbtsLink|null, dbKujiImg|null,
 *    priceMeta|null]
 * Each set has a default `saga` and `anime` that propagate to its prizes
 * unless the prize tuple supplies an override at index 6/7.
 * `dbKujiImg` is a per-prize hotlinked image URL (Google / YouTube / etc.).
 * Each set may also define `setImg`, used as a fallback for prizes that lack
 * their own dbKujiImg. If neither is present, the prize renders with an empty
 * placeholder thumb (no letter, no MFC reference).
 *
 * Each set may optionally define `setNameJP` — the set name in Japanese as
 * it appears on its MyFigureCollection listing (e.g. on the set's MFC page,
 * the kanji/kana title shown alongside the romaji). When set, this string
 * is used to build Mercari Japan search URLs ("一番くじ <setNameJP>"),
 * which dramatically improves match recall on the JP marketplace where
 * listings are titled in Japanese, not English. Leaving it null falls back
 * to the original query "一番くじ ドラゴンボール <character>". eBay search
 * stays English-only by design.
 *
 * Example:
 *   {set:"Strong Chains!!", setNameJP:"一番くじ ドラゴンボール STRONG CHAINS!!", ...}
 *
 * To populate: open the set's MFC page, copy the Japanese title (above or
 * beside the English one), paste it into setNameJP. Or pull from
 * https://db-kuji.com — most listings carry the JP title.
 *
 * `priceMeta` (optional, slot 10) is an object describing per-site refresh
 * timestamps and recent sales history. Shape:
 *   {
 *     mercariUpdated: 'YYYY-MM-DD' | null,  // last time mercari avg was refreshed
 *     ebayUpdated:    'YYYY-MM-DD' | null,  // last time ebay    avg was refreshed
 *     mercariHistory: [{date:'YYYY-MM-DD', price:Number}, ...] | null,
 *     ebayHistory:    [{date:'YYYY-MM-DD', price:Number}, ...] | null
 *   }
 * Each site's fields update independently — bump only the site you refreshed.
 * History samples should cover the trailing ~3 months; older samples are
 * harmless but ignored by the trend calculation.
 * Local user edits stored in `userEdits` do NOT update these timestamps —
 * `priceMeta` reflects the canonical scraped/source value only.
 *
 * SAGAS list (display order):
 *   Dragon Ball Saga, 21st Tenkaichi Budokai Saga, Red Ribbon Army Saga,
 *   Fortuneteller Baba Saga, 22nd Tenkaichi Budokai Saga, King Piccolo Saga,
 *   23rd Tenkaichi Budokai, Saiyan Saga, Namek Saga, Android Saga, Buu Saga,
 *   Beerus Saga, Resurrection F Saga, Universe 6 Saga, Future Saga,
 *   Tournament of Power Saga, Movies Saga, Daima Saga,
 *   Blackstar Dragon Ball Saga, Baby Saga, Super 17 Saga, Shadow Dragon Saga,
 *   Galactic Patrol Saga
 * ANIME list:
 *   Dragon Ball, Dragon Ball Z, Dragon Ball GT, Super Dragon Ball Heroes,
 *   Dragon Ball Super, Dragon Ball Daima
 */
 

 
const MONTH_IDX = {January:0,February:1,March:2,April:3,May:4,June:5,July:6,August:7,September:8,October:9,November:10,December:11};
// A figure whose set has not come out yet has no sales to show; say so plainly
// instead of an empty price with an "average" caption.
// The Last One Prize mark: the same red "LAST ONE" badge as the LOP filter button.
// Prize names as Bandai prints them: "Prize A" … and the last ticket's prize
// as "Last One Prize" (ラストワン賞), in the same plain style. (The data keeps
// the short code "LOP".)
const prizeName = d => d && d.prize === 'LOP' ? 'Last One Prize' : (d ? d.prize : '');
const MON_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function isUnreleased(d){
  if(!d || !d.year) return false;
  const now = new Date();
  return d.year > now.getFullYear() || (d.year === now.getFullYear() && (d.monthIdx || 0) > now.getMonth());
}
function noPriceNoteHtml(d){
  return isUnreleased(d)
    ? '<span class="price-none" title="This set has not come out yet, so there are no sales to price it from">Out ' + MON_SHORT[d.monthIdx || 0] + ' ' + d.year + '</span>'
    : '<span class="price-none" title="No confirmed brand-new sales found on this marketplace yet">No sales yet</span>';
}

// ── Chunk 1 helpers — grail glyph + saga→slug for set-header data attr ─
// The grail glyph (DBZ "Z" logo) marks every grail figure in the table /
// cards / lightbox / set-detail. Inlined once here so the geometry +
// fallback live in one place; the .grail-mark CSS rule gives it the red
// glow and pulse. onerror hides the img if dbz-z.png is missing so the
// row still reads without a broken-image placeholder.
const GRAIL_MARK_HTML =
  '<span class="grail-mark" aria-label="grail figure" title="Grail figure">'
  + '<img src="img/dbz-z.png" alt="" onerror="this.style.display=\'none\'">'
  + '</span>';


// Fixed JPY -> USD conversion rate used only for ranking-by-value calculations.
// The on-page price columns still display each marketplace in its native
// currency (Mercari ¥, eBay $); this constant exists purely so figures whose
// only price signal is a Mercari JP yen average can be compared against
// figures with an eBay USD average. Update this single number to refresh the
// conversion across the whole app.
const JPY_PER_USD = 158;

// Returns the figure's "value in USD" used for ranking, or null if no price
// signal exists. Prefers the eBay USD average; falls back to the Mercari JP
// yen average converted at JPY_PER_USD. The second return value indicates the
// source ('ebay' | 'mercari' | null) so callers can label or format the value
// appropriately (e.g. show '$X' vs '~$X (¥Y)').
// Yen → USD at the same rate the price columns use (the live rate once it
// has loaded, JPY_PER_USD until then), so a figure never shows one dollar
// amount in the table and a slightly different one in the Top 10, the
// "Most valuable" tile or the profile.
function yenToUsd(yen){
  let rate = JPY_PER_USD;
  try{ if(fxRates && fxRates.JPY > 0) rate = fxRates.JPY; }catch(e){ /* rates not set up yet */ }
  return yen / rate;
}
function figureValueUsd(d){
  if(d && d.ebay)    return {usd: d.ebay,                source: 'ebay'};
  if(d && d.mercari) return {usd: yenToUsd(d.mercari),   source: 'mercari'};
  return {usd: null, source: null};
}
// What a figure counts for in YOUR collection (power level, collection
// value, cost to finish a set). Rule agreed 2026-11-29: if a shop has the
// figure in stock or open for pre-order, it counts at that shop's price;
// otherwise at the resale price above. Shop prices come from
// data/retail-prices.json (d.retail). The prices shown in the table are not
// affected.
function ownValueUsd(d){
  const r = d && d.retail;
  if(r && r.inStock && +r.usd > 0) return {usd: +r.usd, source: 'retail', store: r.store || ''};
  return figureValueUsd(d);
}

 
// Tag constants for terse override syntax. "?" suffix = uncertain mapping.

 
// Helpers for tuple terseness

// ── Grail figures ──────────────────────────────────────────────────────
// Lookup: data set-name → list of grail prize tokens. Each list entry is
// either:
//   • a short letter — "A".."G" or "LOP" — for sets whose prizes follow
//     the standard "Prize A" / "LOP" naming convention, OR
//   • a full prize-name string — used for SMSP sets and any other set
//     whose prize names aren't lettered (e.g. "01 The Brush",
//     "1.5 Original II"). Full-name entries are matched verbatim.
// Sources are matched at DATA-build time, so any set name here MUST be
// exactly the value used in RAW_SETS[i].set (note the two name-variants
// the user spec used differ from the canonical data names: "Strong Chains"
// → "Strong Chains!!", and "Dragon Ball vs Omnibus" — the original set
// with no suffix — → "Dragon Ball VS Omnibus"). Every other entry below
// matches its data-set name verbatim.

// Resolve a prize-tuple's prize-name string to its short letter token, so
// it can be looked up against GRAIL_FIGURES. "LOP" passes through; "Prize
// X" → "X"; anything else (Collab Prize, SMSP themed-version names, etc.)
// returns null and is therefore handled by the full-name branch below.
function _grailLetter(prizeName){
  if(prizeName === 'LOP') return 'LOP';
  const m = /^Prize ([A-Z])$/.exec(prizeName);
  return m ? m[1] : null;
}
function isGrailFigure(setName, prizeName){
  const entries = GRAIL_FIGURES[setName];
  if(!entries) return false;
  // Direct full-name match — SMSP and other non-lettered sets fall through
  // to this branch since _grailLetter() returns null for their prize names.
  if(entries.indexOf(prizeName) !== -1) return true;
  // Lettered fallback for sets that follow the "Prize X" / "LOP" scheme.
  const letter = _grailLetter(prizeName);
  return letter !== null && entries.indexOf(letter) !== -1;
}
 

 
// Sort sets chronologically (descending — newest first)

 
 
// User edits store (Mercari JP / eBay / MSRP overrides — local only)
const userEdits = {}; // {id: {mercari:'', ebay:'', bbts:''}}

// Build slug → set lookup for hash routing (2.2). Also expose the inverse
// so we can produce hash URLs from set names.
function slugifySetName(name){
  return String(name).toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-+|-+$/g,'')
    .slice(0,80);
}

// ── State ──────────────────────────────────────────────────────────────
let sortCol = null;
let sortDir = 'asc';
// Order of the Kuji sets when the list is grouped (Sort capsule): 'newest' | 'oldest' | 'az'
let setOrderMode = 'newest';
let lopOnly = false;
let grailOnly = false;
// Per-set collapse state. Each entry is a set name (matches d.set on a
// figure). renderTable hides the data rows belonging to a collapsed set
// and adds a `.collapsed` class to its set-header. Session-only — every
// page load starts with all sets expanded; collapses are intentionally
// not persisted to localStorage.
let collapsedSets = new Set();
// Drop any prior persisted value left over from a previous version.
try{ localStorage.removeItem('kuji.collapsedSets.v1'); }catch(e){}
// 2.1/2.9 View mode — 'all' | 'watchlist' | 'collection' ('set' is no longer used: no set page)
let viewMode = 'all';
let activeSet = null;        // when viewMode==='set' this is the set name
// 1.3 URL-state machinery — set to true while we're WRITING the URL so the
// hashchange/popstate listener doesn't loop back into another render.
let suppressUrlSync = false;
// 2.6 Currency state — selected display currency + last-known fx rates.
// Mercari (¥) is the canonical secondary-market price, eBay ($) is canonical
// USD; we convert TO the selected currency on the fly when rendering.
let displayCurrency = 'USD';
let fxRates = null;          // {USD:1, JPY:..., EUR:..., GBP:..., AUD:...} (per 1 USD)
let fxRatesUpdated = null;   // ISO date string when rates were last refreshed
const FX_CACHE_KEY = 'kuji.fxRates.v1';
const FX_TTL_MS = 24*60*60*1000;  // refresh once per 24h
// JPY fallback rate — same JPY_PER_USD constant used elsewhere in the file
// is the source of truth when the live FX fetch fails.
const FX_FALLBACK = {USD:1, JPY:JPY_PER_USD, EUR:0.92, GBP:0.78, AUD:1.52};

// 2.1/2.9 Watchlist + Collection — persisted in localStorage as JSON
// arrays of *stable string keys* (set|prize|character) so the data
// survives RAW_SETS reorderings and additions across site updates.
// We keep them as Sets in memory for O(1) lookups, and serialise to
// arrays of strings before writing back to storage.
// Deferred legacy migrations. Pre-v2 storage held numeric DATA ids that must
// be mapped through KEY_BY_ID — but KEY_BY_ID is declared thousands of lines
// below, so reading it during load threw a ReferenceError that loadFigureSet's
// own catch swallowed, returning an empty Set and silently wiping the user's
// saved wishlist/collection. loadFigureSet now records the ids here instead,
// and _flushPendingIdMigrations() completes the work once KEY_BY_ID exists.
//
// This array must be declared ABOVE the loadFigureSet() calls below: `const`
// is not initialised until its declaration is evaluated, so declaring it next
// to the function (which hoists) would reintroduce the very same bug.
const _PENDING_ID_MIGRATIONS = [];

const WATCHLIST_KEY = 'kuji.watchlist.v1';
const COLLECTION_KEY = 'kuji.collection.v1';

// One-time downgrade from a prior build's "v2" wishlist (which carried
// priority + target metadata). The priority/target feature was reverted;
// this preserves any wishlist keys saved during testing by copying them
// back into the v1 store, unioned with whatever v1 already has, then
// removes the orphaned v2 key. Self-deletes after running once.
(function _downgradeV2WatchlistIfPresent(){
  try{
    const v2 = localStorage.getItem('kuji.watchlist.v2');
    if(!v2) return;
    const arr = JSON.parse(v2);
    if(!Array.isArray(arr)){ localStorage.removeItem('kuji.watchlist.v2'); return; }
    const merged = new Set();
    const v1raw = localStorage.getItem(WATCHLIST_KEY);
    if(v1raw){
      try{
        const v1arr = JSON.parse(v1raw);
        if(Array.isArray(v1arr)) v1arr.forEach(k => { if(typeof k === 'string') merged.add(k); });
      }catch(e){}
    }
    arr.forEach(e => { if(e && typeof e.key === 'string') merged.add(e.key); });
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify([...merged]));
    localStorage.removeItem('kuji.watchlist.v2');
  }catch(e){}
})();

// ── Figure renames ──
// A figure's saved key is "set|prize|character". When a label is corrected
// the key changes, so KEY_RENAMES maps old key → new key and everyone's
// Wishlist, Collection (with copy counts) and Compare move to the new name the
// next time they visit. Add entries; never remove them (a visitor may come back
// a year later). Chains (a → b, b → c) are followed.
const KEY_RENAMES = {
// renames:begin
"Saiyajin, Koko ni Kiwamareri|Prize A|UI Goku": "Saiyajin, Koko ni Kiwamareri|Prize A|Ultra Instinct Goku",
"Saiyajin, Koko ni Kiwamareri|Prize E|Super Saiyan 'Rose' Goku Black": "Saiyajin, Koko ni Kiwamareri|Prize E|Super Saiyan Rose Goku Black",
"Battle of World|Prize B|Super Saiyan / Super Saiyan 2 Gohan": "Battle of World|Prize B|Super Saiyan 2 Gohan",
"Battle of World|Prize D|UI Goku": "Battle of World|Prize D|Ultra Instinct Goku",
"The 20th Film|Prize A|Super Saiyan Broly": "The 20th Film|Prize A|Super Saiyan Broly (Full Power)",
"The 20th Film|LOP|Super Saiyan Broly": "The 20th Film|LOP|Super Saiyan Broly (Full Power)",
"Super Dragon Ball Heroes|Prize B|UI Goku": "Super Dragon Ball Heroes|Prize B|Ultra Instinct Goku",
"The Greatest Saiyan|LOP|Golden Great Ape (Oozaru)": "The Greatest Saiyan|LOP|Golden Great Ape Goku",
"Extreme Saiyan|Prize A|UI Goku": "Extreme Saiyan|Prize A|Ultra Instinct Goku",
"Extreme Saiyan|LOP|UI \"Sign\" Goku": "Extreme Saiyan|LOP|Ultra Instinct Sign Goku",
"History of Rivals|LOP|Yamcha with Puar": "History of Rivals|LOP|Yamcha & Puar",
"Ultimate Variation|Prize B|UI Goku": "Ultimate Variation|Prize B|Ultra Instinct Goku",
"Ultimate Variation|Prize C|Super Saiyan Broly": "Ultimate Variation|Prize C|Super Saiyan Broly (Full Power)",
"Ultimate Variation|Prize E|UI \"Sign\" Goku": "Ultimate Variation|Prize E|Ultra Instinct Sign Goku",
"Ultimate Variation|Prize F|Super Saiyan Blue Vegeta": "Ultimate Variation|Prize F|Super Saiyan Blue Evolved Vegeta",
"Strong Chains!!|LOP|Krillin & Gohan": "Strong Chains!!|LOP|Krillin & Kid Gohan",
"Dragon Ball VS Omnibus|Prize A|UI Goku": "Dragon Ball VS Omnibus|Prize A|Ultra Instinct Goku",
"Super Dragon Ball Heroes Saga|Prize A|Super Saiyan 4 Broly": "Super Dragon Ball Heroes Saga|Prize A|Super Saiyan 4 Broly (Full Power)",
"Super Dragon Ball Heroes Saga|Prize E|UI Goku": "Super Dragon Ball Heroes Saga|Prize E|Ultra Instinct Goku",
"Dragon Ball vs Omnibus Z|Prize B|Super Saiyan Broly": "Dragon Ball vs Omnibus Z|Prize B|Super Saiyan Broly (Full Power)",
"Dragon Ball vs Omnibus Z|Prize F|Dende": "Dragon Ball vs Omnibus Z|Prize F|Dende & Dragon Balls",
"Back to the Film|Prize A|Super Saiyan Broly": "Back to the Film|Prize A|Super Saiyan Broly (Full Power)",
"Back to the Film|LOP|Super Saiyan Broly": "Back to the Film|LOP|Super Saiyan Broly (Full Power)",
"Super Dragon Ball Heroes: 3rd Mission|Prize B|Super Saiyan 4 Xeno Vegito": "Super Dragon Ball Heroes: 3rd Mission|Prize B|Super Full Power Saiyan 4 Limit Breaker Xeno Vegito",
"Super Dragon Ball Heroes: 3rd Mission|Prize E|Super Saiyan 4 Xeno Goku": "Super Dragon Ball Heroes: 3rd Mission|Prize E|Super Full Power Saiyan 4 Limit Breaker Xeno Goku",
"Super Dragon Ball Heroes: 3rd Mission|LOP|Super Saiyan 4 Broly": "Super Dragon Ball Heroes: 3rd Mission|LOP|Super Full Power Saiyan 4 Limit Breaker Broly",
"Dragon Ball vs Omnibus Super|Prize A|Super Saiyan Blue Goku & Vegeta": "Dragon Ball vs Omnibus Super|Prize A|Super Saiyan Blue Goku & Super Saiyan Blue Vegeta",
"EX: Mystical Adventure|Prize A|Goku": "EX: Mystical Adventure|Prize A|Kid Goku",
"EX: Mystical Adventure|Prize B|Piccolo Daimao": "EX: Mystical Adventure|Prize B|King Piccolo",
"EX: Fear of Androids|Prize A|Android #16": "EX: Fear of Androids|Prize A|Android 16",
"EX: Fear of Androids|Prize B|Android #17": "EX: Fear of Androids|Prize B|Android 17",
"EX: Fear of Androids|Prize C|Android #18": "EX: Fear of Androids|Prize C|Android 18",
"EX: Fear of Androids|Prize D|Android #19": "EX: Fear of Androids|Prize D|Android 19",
"EX: Fear of Androids|Prize E|Android #20": "EX: Fear of Androids|Prize E|Android 20",
"EX: Fear of Androids|LOP|Android #16": "EX: Fear of Androids|LOP|Android 16",
"History of the Film|Prize E|Janemba": "History of the Film|Prize E|Super Janemba",
"History of the Film|LOP|Super Saiyan Broly": "History of the Film|LOP|Legendary Super Saiyan Broly",
"Dragon Ball vs Omnibus Ultra|Prize B|Ultimate Piccolo": "Dragon Ball vs Omnibus Ultra|Prize B|Piccolo (Potential Unleashed)",
"Super Dragon Ball Heroes: 4th Mission|Prize C|Super Saiyan 4 Xeno Goku": "Super Dragon Ball Heroes: 4th Mission|Prize C|Super Full Power Saiyan 4 Limit Breaker Xeno Goku",
"Super Dragon Ball Heroes: 4th Mission|Prize D|Super Saiyan 4 Xeno Vegeta": "Super Dragon Ball Heroes: 4th Mission|Prize D|Super Full Power Saiyan 4 Limit Breaker Xeno Vegeta",
"Super Dragon Ball Heroes: 4th Mission|LOP|Super Saiyan 4 Xeno Gogeta": "Super Dragon Ball Heroes: 4th Mission|LOP|Super Full Power Saiyan 4 Limit Breaker Xeno Gogeta",
"Dragon Ball vs Omnibus Great|Prize B|Ultimate Piccolo": "Dragon Ball vs Omnibus Great|Prize B|Piccolo (Potential Unleashed)",
"Dragon Ball vs Omnibus Great|Prize C|Super Goku": "Dragon Ball vs Omnibus Great|Prize C|Super Saiyan Goku (Ultra Super Saiyan)",
"Dragon Ball vs Omnibus Great|LOP|Cell (Complete)": "Dragon Ball vs Omnibus Great|LOP|Perfect Cell",
"EX: The Fierce Men of Turtle Hermit School|Prize A|Goku": "EX: The Fierce Men of Turtle Hermit School|Prize A|Kid Goku",
"EX: The Fierce Men of Turtle Hermit School|LOP|Goku": "EX: The Fierce Men of Turtle Hermit School|LOP|Kid Goku",
"EX: Fierce Fighting!! World Tournament|Prize C|Piccolo": "EX: Fierce Fighting!! World Tournament|Prize C|Piccolo Jr.",
"Duel to the Future|Prize C|Future Super Saiyan Gohan": "Duel to the Future|Prize C|Super Saiyan Future Gohan",
"Dragon Ball vs Omnibus Amazing|LOP|Semi-perfect Cell": "Dragon Ball vs Omnibus Amazing|LOP|Semi-Perfect Cell",
"EX: Temple Above the Clouds|Prize A|Goku & Korin": "EX: Temple Above the Clouds|Prize A|Kid Goku & Korin",
"Dragon Ball Daima|Prize A|Goku mini & Supreme Kai Shin": "Dragon Ball Daima|Prize A|Goku (Mini) & Supreme Kai (Mini)",
"Dragon Ball Daima|LOP|Shenron": "Dragon Ball Daima|LOP|Shenron (Special Color Ver.)",
"Dragon Ball vs Omnibus Ultimate|Prize A|Super Saiyan 3 Goku": "Dragon Ball vs Omnibus Ultimate|Prize A|Super Saiyan 3 Goku (GT)",
"Dragon Ball vs Omnibus Ultimate|Prize D|Super Majin Buu": "Dragon Ball vs Omnibus Ultimate|Prize D|Super Buu (Gohan Absorbed)",
"Dragon Ball vs Omnibus Ultimate|Prize F|Kakarot": "Dragon Ball vs Omnibus Ultimate|Prize F|Kakarot (Baby Goku in Saiyan Pod)",
"Dragon Ball vs Omnibus Ultimate|LOP|Golden Oozaru Goku": "Dragon Ball vs Omnibus Ultimate|LOP|Golden Great Ape Goku",
"EX: Goku Training Edition|Prize A|Goku & Krillin": "EX: Goku Training Edition|Prize A|Kid Goku & Krillin",
"Dragon Ball Daima 2|Prize D|Gomah": "Dragon Ball Daima 2|Prize D|Giant Gomah",
"Dragon Ball Daima 2|Prize E|Sky Seed Figure": "Dragon Ball Daima 2|Prize E|Goku (Mini), Supreme Kai (Mini) & Glorio — Sky Seed",
"Dragon Ball vs Omnibus Cross|LOP|Cell Explosion": "Dragon Ball vs Omnibus Cross|LOP|Cell (Self-Destruct)",
"Dragon Ball GT|Prize C|Son Goku GT": "Dragon Ball GT|Prize C|Kid Goku GT",
"EX: Showdown! Red Ribbon Army|Prize A|Son Goku": "EX: Showdown! Red Ribbon Army|Prize A|Kid Goku",
"EX: Showdown! Red Ribbon Army|Prize D|Son Goku, Bulma & Krillin Submarine": "EX: Showdown! Red Ribbon Army|Prize D|Kid Goku, Bulma & Krillin (Submarine)",
"EX: Showdown! Red Ribbon Army|LOP|Android 8 & Son Goku": "EX: Showdown! Red Ribbon Army|LOP|Android 8 & Kid Goku",
"Spectacle Battle|Prize A|Son Goku": "Spectacle Battle|Prize A|Goku",
"Spectacle Battle|Prize B|Son Gohan": "Spectacle Battle|Prize B|Gohan",
"Spectacle Battle|Prize E|Super Saiyan Son Goku & Super Saiyan 2 Son Gohan": "Spectacle Battle|Prize E|Super Saiyan Goku & Super Saiyan 2 Gohan",
"Spectacle Battle|LOP|Super Saiyan Son Goku": "Spectacle Battle|LOP|Super Saiyan Goku",
"Masterlise Outside|Prize A|Ultra Instinct Son Goku & Son Gohan Beast": "Masterlise Outside|Prize A|Ultra Instinct Goku & Beast Gohan",
"Spirit of the Saiyan|Prize A|Son Goku": "Spirit of the Saiyan|Prize A|Goku",
"Spirit of the Saiyan|Prize C|Son Goten": "Spirit of the Saiyan|Prize C|Goten",
"Spirit of the Saiyan|LOP|Son Goku & Son Gohan": "Spirit of the Saiyan|LOP|Goku & Kid Gohan",
"Dragonball Snap Collection|Prize A|Son Goku (Snap Figure)": "Dragonball Snap Collection|Prize A|Goku (Snap Figure)",
"Dragonball Snap Collection|Prize B|Son Gohan (Snap Figure)": "Dragonball Snap Collection|Prize B|Gohan (Snap Figure)",
"Dragonball Snap Collection|LOP|Gohan Childhood Ver. — Shounen Ki (Snap Figure)": "Dragonball Snap Collection|LOP|Kid Gohan (Snap Figure)",
"Dragon Ball Fantastic Adventure|Prize A|Son Goku & Bulma on Bike": "Dragon Ball Fantastic Adventure|Prize A|Kid Goku & Bulma (Bike)",
"Dragon Ball Fantastic Adventure|LOP|Son Goku": "Dragon Ball Fantastic Adventure|LOP|Kid Goku",
"Dragon Ball Dragon History|Prize A|Revible Moment — Goku vs Piccolo (Ma Junior)": "Dragon Ball Dragon History|Prize A|Revible Moment — Goku vs Piccolo Jr.",
"Dragon Ball Dragon History II|Prize A|Revible Moment — Son Goku": "Dragon Ball Dragon History II|Prize A|Revible Moment — Kid Goku",
"Dragon Ball Dragon History II|Prize D|Super Saiyan Gotenks & Ghost Revible Moment": "Dragon Ball Dragon History II|Prize D|Revible Moment — Super Saiyan Gotenks & Ghosts",
"Dragon Ball Fantastic Adventure 2|Prize A|Son Goku & Krillin (Milk Delivery)": "Dragon Ball Fantastic Adventure 2|Prize A|Kid Goku & Krillin (Milk Delivery)",
"Dragon Ball Fantastic Adventure 2|LOP|Son Goku & Chi-Chi": "Dragon Ball Fantastic Adventure 2|LOP|Kid Goku & Chi-Chi",
"Dragon Ball Fantastic Adventure 3|Prize A|Son Goku, Bulma & Oolong (Ox-King's Car)": "Dragon Ball Fantastic Adventure 3|Prize A|Kid Goku, Bulma & Oolong (Ox-King's Car)",
"Dragon Ball Fantastic Adventure 3|LOP|Son Goku & Bulma": "Dragon Ball Fantastic Adventure 3|LOP|Kid Goku & Bulma",
"Dragonball Snap Collection 2|Prize A|Son Goku & Chi-Chi (Snap Figure)": "Dragonball Snap Collection 2|Prize A|Goku & Chi-Chi (Snap Figure)",
"Dragonball Snap Collection 2|Prize B|Son Goku (Snap Figure)": "Dragonball Snap Collection 2|Prize B|Kid Goku (Snap Figure)",
"Dragonball Snap Collection 2|Prize D|Son Gohan (Snap Figure)": "Dragonball Snap Collection 2|Prize D|Kid Gohan (Snap Figure)",
"Dragonball Snap Collection 2|LOP|Son Gohan & Videl (Snap Figure)": "Dragonball Snap Collection 2|LOP|Gohan & Videl (Snap Figure)",
"Dragonball Snap Collection 3|Prize A|Bulma & Son Goku (Snap Figure)": "Dragonball Snap Collection 3|Prize A|Bulma & Kid Goku (Snap Figure)",
"Dragonball Snap Collection 3|Prize B|Trunks, Bulma & Baby Trunks (Snap Figure)": "Dragonball Snap Collection 3|Prize B|Future Trunks, Bulma & Baby Trunks (Snap Figure)",
"Dragonball Snap Collection 3|LOP|Son Goku & Bulma (Snap Figure)": "Dragonball Snap Collection 3|LOP|Kid Goku & Bulma (Snap Figure)",
"Dragon Ball ASSEMBLE COLLECTION|Prize A|Son Goku (Red Gi)": "Dragon Ball ASSEMBLE COLLECTION|Prize A|Kid Goku (Turtle School Gi)",
"Dragon Ball ASSEMBLE COLLECTION|Prize A|Son Goku (Blue Gi)": "Dragon Ball ASSEMBLE COLLECTION|Prize A|Kid Goku (Blue Gi)",
"Dragon Ball ASSEMBLE COLLECTION|Prize C|Lunch (Blue Hair)": "Dragon Ball ASSEMBLE COLLECTION|Prize C|Launch (Blue Hair)",
"Dragon Ball ASSEMBLE COLLECTION|Prize C|Lunch (Blonde Hair)": "Dragon Ball ASSEMBLE COLLECTION|Prize C|Launch (Blonde Hair)",
"Dragon Ball ASSEMBLE COLLECTION|Prize D|Krillin (Red Gi)": "Dragon Ball ASSEMBLE COLLECTION|Prize D|Krillin (Turtle School Gi)",
"Dragon Ball ASSEMBLE COLLECTION|Prize E|Tenshinhan": "Dragon Ball ASSEMBLE COLLECTION|Prize E|Tien",
"Dragon Ball ASSEMBLE COLLECTION|Prize E|Chaozu": "Dragon Ball ASSEMBLE COLLECTION|Prize E|Chiaotzu",
"Dragon Ball ASSEMBLE COLLECTION|Prize G|Karin": "Dragon Ball ASSEMBLE COLLECTION|Prize G|Korin",
"Dragon Ball Genkidamatsuri|Vegeta SSJ|Vegeta SSJ": "Dragon Ball Genkidamatsuri|Vegeta SSJ|Super Saiyan Vegeta",
"SMSP — The Vegeta|01 The Brush|Vegeta SSJ": "SMSP — The Vegeta|01 The Brush|Super Saiyan Vegeta",
"SMSP — The Vegeta|02 The Original|Vegeta SSJ": "SMSP — The Vegeta|02 The Original|Super Saiyan Vegeta",
"SMSP — The Vegeta|03 The Tones|Vegeta SSJ": "SMSP — The Vegeta|03 The Tones|Super Saiyan Vegeta",
"SMSP — The Vegeta|04 Two Dimensions|Vegeta SSJ": "SMSP — The Vegeta|04 Two Dimensions|Super Saiyan Vegeta",
"SMSP — The Gogeta (Broly Movie)|01 The Brush|Super Saiyan Gogeta": "SMSP — The Gogeta (Broly Movie)|01 The Brush|Super Saiyan Blue Gogeta",
"SMSP — The Gogeta (Broly Movie)|03 The Tones|Super Saiyan Gogeta": "SMSP — The Gogeta (Broly Movie)|03 The Tones|Super Saiyan Blue Gogeta",
"SMSP — The Gogeta (Broly Movie)|04 Two Dimensions|Super Saiyan Gogeta": "SMSP — The Gogeta (Broly Movie)|04 Two Dimensions|Super Saiyan Blue Gogeta",
"BWFC 10th — Tenkaichi Budokai 3 SMSP: Son Goku|01 The Brush|Super Saiyan Goku": "BWFC 10th — Tenkaichi Budokai 3 SMSP: Son Goku|01 The Brush|Goku",
"BWFC 10th — Tenkaichi Budokai 3 SMSP: Son Goku|02 The Original|Super Saiyan Goku": "BWFC 10th — Tenkaichi Budokai 3 SMSP: Son Goku|02 The Original|Goku",
"BWFC 10th — Tenkaichi Budokai 3 SMSP: Son Goku|03 The Tones|Super Saiyan Goku": "BWFC 10th — Tenkaichi Budokai 3 SMSP: Son Goku|03 The Tones|Goku",
"BWFC 10th — Tenkaichi Budokai 3 SMSP: Son Goku|04 Two Dimensions|Super Saiyan Goku": "BWFC 10th — Tenkaichi Budokai 3 SMSP: Son Goku|04 Two Dimensions|Goku",
"BWFC 10th — Tenkaichi Budokai 3 SMSP: Son Goku|Daimatsuri Ver.|Super Saiyan Goku": "BWFC 10th — Tenkaichi Budokai 3 SMSP: Son Goku|Daimatsuri Ver.|Goku",
"BWFC 10th — Tenkaichi Budokai 3 SMSP: Gogeta SSGSS|01 The Brush|Gogeta SSGSS": "BWFC 10th — Tenkaichi Budokai 3 SMSP: Gogeta SSGSS|01 The Brush|Super Saiyan Blue Gogeta",
"BWFC 10th — Tenkaichi Budokai 3 SMSP: Gogeta SSGSS|02 The Original|Gogeta SSGSS": "BWFC 10th — Tenkaichi Budokai 3 SMSP: Gogeta SSGSS|02 The Original|Super Saiyan Blue Gogeta",
"BWFC 10th — Tenkaichi Budokai 3 SMSP: Gogeta SSGSS|03 The Tones|Gogeta SSGSS": "BWFC 10th — Tenkaichi Budokai 3 SMSP: Gogeta SSGSS|03 The Tones|Super Saiyan Blue Gogeta",
"BWFC 10th — Tenkaichi Budokai 3 SMSP: Gogeta SSGSS|04 Two Dimensions|Gogeta SSGSS": "BWFC 10th — Tenkaichi Budokai 3 SMSP: Gogeta SSGSS|04 Two Dimensions|Super Saiyan Blue Gogeta",
"Ichiban Kuji DRAGON BALL 40th — Part 1|Prize A|Volume 1 Comics Vignette (Goku as a kid)": "Ichiban Kuji DRAGON BALL 40th — Part 1|Prize A|Kid Goku & Shenron (Volume 1 Comics Vignette)",
"Ichiban Kuji DRAGON BALL 40th — Part 1|Prize B|Son Goku & Majin Buu": "Ichiban Kuji DRAGON BALL 40th — Part 1|Prize B|Goku & Majin Buu (Volume 42 Comics Vignette)",
"Ichiban Kuji DRAGON BALL 40th — Part 1|LOP|SSJ Goku Giga Manga Structure (Last One Ver.)": "Ichiban Kuji DRAGON BALL 40th — Part 1|LOP|Super Saiyan Goku Giga Manga Structure",
// renames:end
};
function renamedKey(k){
  let n = k, guard = 0;
  while(typeof n === 'string' && KEY_RENAMES[n] && guard++ < 10) n = KEY_RENAMES[n];
  return n;
}
(function _applyKeyRenames(){
  if(!Object.keys(KEY_RENAMES).length) return;
  const fixList = (store, key) => {
    try{
      const raw = store.getItem(key); if(!raw) return;
      const arr = JSON.parse(raw); if(!Array.isArray(arr)) return;
      let changed = false; const out = [];
      arr.forEach(k => { const n = renamedKey(k); if(n !== k) changed = true; if(!out.includes(n)) out.push(n); });
      if(changed) store.setItem(key, JSON.stringify(out));
    }catch(e){}
  };
  fixList(localStorage, WATCHLIST_KEY);
  fixList(localStorage, COLLECTION_KEY);
  fixList(sessionStorage, 'kuji.compare.v1');
  try{
    const raw = localStorage.getItem('kuji.collection.counts.v1');
    if(raw){
      const obj = JSON.parse(raw); let changed = false; const out = {};
      Object.keys(obj || {}).forEach(k => { const n = renamedKey(k); if(n !== k) changed = true; out[n] = Math.max(out[n] || 0, obj[k]); });
      if(changed) localStorage.setItem('kuji.collection.counts.v1', JSON.stringify(out));
    }
  }catch(e){}
})();

const watchlist = loadFigureSet(WATCHLIST_KEY);
const collection = loadFigureSet(COLLECTION_KEY);

// ── Multi-copy collection counts ──────────────────────────────────────
// Some collectors own >1 of the same figure (doubles bought for trade,
// open vs sealed pairs, etc.). `collectionCounts` mirrors `collection`
// with a per-figure quantity ≥ 1. Any key NOT in this Map but present
// in `collection` is treated as count 1 — keeps the storage backward-
// compatible with everyone whose history is "I own each thing once".
const COLLECTION_COUNTS_KEY = 'kuji.collection.counts.v1';
const collectionCounts = (() => {
  try {
    const raw = localStorage.getItem(COLLECTION_COUNTS_KEY);
    if (!raw) return new Map();
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return new Map();
    const m = new Map();
    Object.entries(obj).forEach(([k, v]) => {
      const n = Math.max(1, Math.floor(+v) || 1);
      if (typeof k === 'string' && n > 1) m.set(k, n);
    });
    return m;
  } catch (e) { return new Map(); }
})();
function saveCollectionCounts() {
  try {
    const obj = {};
    collectionCounts.forEach((n, k) => { if (n > 1) obj[k] = n; });
    localStorage.setItem(COLLECTION_COUNTS_KEY, JSON.stringify(obj));
  } catch (e) {}
}
function getOwnedCount(key) {
  if (!collection.has(key)) return 0;
  return collectionCounts.get(key) || 1;
}
function setOwnedCount(key, n) {
  n = Math.max(0, Math.floor(n) || 0);
  const wasOwned = collection.has(key);
  const prevCount = wasOwned ? getOwnedCount(key) : 0;
  const setName = key.split('|')[0];
  // Same trigger detection as toggleOwn. Set-completion triggers
  // fire only on the 0→positive transition; milestone triggers fire
  // whenever the global figure-count / worth crosses a threshold
  // (which can happen even on a multi-copy bump like 2 → 5).
  const beforeSet = (!wasOwned && n > 0 && typeof _ownedInSet === 'function')
    ? _ownedInSet(setName) : null;
  const beforeStats = (n > prevCount && typeof _globalCollectionStats === 'function')
    ? _globalCollectionStats() : null;
  if (n === 0) {
    collection.delete(key);
    collectionCounts.delete(key);
  } else {
    if(!wasOwned) _lastOwnedFig = DATA.find(d => d.key === key) || null;
    collection.add(key);
    if (n > 1) collectionCounts.set(key, n);
    else collectionCounts.delete(key);
  }
  saveFigureSet(COLLECTION_KEY, collection);
  saveCollectionCounts();
  if(beforeSet){
    const afterSet = _ownedInSet(setName);
    _checkSetTriggers(setName, beforeSet.count, afterSet.count, afterSet.total);
  }
  refreshSetBalls(setName);
  if(!wasOwned && n > 0) ownFx(DATA.find(d => d.key === key));
  if(beforeStats){
    const _afterStats = _globalCollectionStats();
    _checkRankUp(beforeStats, _afterStats);
    _checkMilestoneTriggers(beforeStats, _afterStats);
  }
}

function loadFigureSet(storeKey){
  try{
    const raw = localStorage.getItem(storeKey);
    if(!raw) return new Set();
    const arr = JSON.parse(raw);
    if(!Array.isArray(arr)) return new Set();
    if(arr.length > 0 && typeof arr[0] === 'number'){
      // Hand back an empty Set *now* and fill it in place later. Storage is
      // left untouched until the mapping actually succeeds, so no failure
      // on this path can destroy saved data.
      const target = new Set();
      _PENDING_ID_MIGRATIONS.push({
        storeKey,
        ids: arr.filter(n => typeof n === 'number'),
        target
      });
      return target;
    }
    return new Set(arr.filter(x => typeof x === 'string'));
  }catch(e){ return new Set(); }
}

// Finish any deferred numeric-id migrations. Called once KEY_BY_ID is built.
// Populates the same Set objects already referenced by `watchlist` and
// `collection`, then writes storage back — but only if something resolved,
// so an unrecognised id list is preserved for a future fix rather than lost.
function _flushPendingIdMigrations(){
  if(!_PENDING_ID_MIGRATIONS.length) return;
  _PENDING_ID_MIGRATIONS.forEach(({storeKey, ids, target}) => {
    try{
      ids.forEach(n => { const k = KEY_BY_ID[n]; if(k) target.add(k); });
      if(target.size) saveFigureSet(storeKey, target);
    }catch(e){}
  });
  _PENDING_ID_MIGRATIONS.length = 0;
}
function saveFigureSet(storeKey, set){
  try{ localStorage.setItem(storeKey, JSON.stringify([...set])); }catch(e){}
}

// ── Helpers ────────────────────────────────────────────────────────────
function esc(str){
  if(str===null||str===undefined) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function mfcUrl(d){
  if(d.mfcId) return 'https://myfigurecollection.net/item/'+d.mfcId;
  const q = 'ichiban kuji '+d.set+' '+d.character;
  return 'https://myfigurecollection.net/browse.v4.php?rootId=21&keywords='+encodeURIComponent(q);
}
function mercariJpSearchUrl(d){
  // Mercari Japan listings are titled in Japanese, so an English-only
  // query like "ichiban kuji <Set> <Character>" routinely misses
  // matches. Strategy:
  //   • If the set carries a Japanese title (setNameJP, scraped from
  //     MFC's "Original name" field), query that title PLUS the
  //     character's romaji name. The JP title gives high recall on
  //     the set; the character name narrows the result to the
  //     specific figure rather than every prize in the set. The
  //     scraped JP titles already start with "一番くじ" (or
  //     "アミューズメント一番くじ" for SMSP sets), so we don't
  //     prepend our own prefix.
  //   • Otherwise, fall back to "一番くじ ドラゴンボール <character>"
  //     so figures whose set still lacks a JP name keep working.
  // Parenthetical disambiguators on the character name (e.g. "(SS4)")
  // are stripped before sending — they tend to be MFC-internal and
  // rarely appear in Mercari listing titles.
  const character = d.character.replace(/\s*\(.*?\)\s*/g,' ').trim();
  let q;
  if(d.setNameJP){
    q = d.setNameJP + ' ' + character;
  } else {
    q = '一番くじ ドラゴンボール ' + character;
  }
  return 'https://jp.mercari.com/search/?keyword='+encodeURIComponent(q);
}
function ebaySearchUrl(d){
  // User-spec format: filtered to Sold + Complete listings
  const q = 'ichiban kuji '+d.set+' '+d.character.replace(/\s*\(.*?\)\s*/g,' ').trim();
  return 'https://www.ebay.com/sch/i.html?_nkw='+encodeURIComponent(q)+'&LH_Sold=1&LH_Complete=1';
}
function buyeeMercariUrl(d){
  // Buyee proxies Mercari Japan listings for buyers outside of Japan. Use the
  // same JP-title-when-available strategy as mercariJpSearchUrl so we hit the
  // same listings, just via Buyee's checkout.
  const character = d.character.replace(/\s*\(.*?\)\s*/g,' ').trim();
  const q = d.setNameJP ? (d.setNameJP + ' ' + character)
                        : ('一番くじ ドラゴンボール ' + character);
  return 'https://buyee.jp/mercari/search?keyword='+encodeURIComponent(q);
}
function mercariUsaSearchUrl(d){
  // Mercari USA is English-only, so the romanised set name + character works.
  const q = 'ichiban kuji '+d.set+' '+d.character.replace(/\s*\(.*?\)\s*/g,' ').trim();
  return 'https://www.mercari.com/search/?keyword='+encodeURIComponent(q);
}

// ── 2.6 Currency conversion ───────────────────────────────────────────
// fxRates is per-1-USD: rates.JPY = 157, rates.EUR = 0.92, etc. Mercari
// values are JPY, eBay values are USD; we go to USD first then to display.
const CURRENCY_SYMBOLS = {USD:'$', JPY:'¥', EUR:'€', GBP:'£', AUD:'A$'};
const CURRENCY_DECIMALS = {USD:0, JPY:0, EUR:0, GBP:0, AUD:0};
// Currencies whose symbol conventionally goes AFTER the number (with a
// space). EUR is the obvious one — most European locales render
// "100 €" rather than "€100". USD / JPY / GBP / AUD all keep the
// symbol on the left ("$100", "¥100", "£100", "A$100").
const CURRENCY_SYMBOL_AFTER = {EUR: true};

function loadCachedFx(){
  try{
    const raw = localStorage.getItem(FX_CACHE_KEY);
    if(!raw) return null;
    const obj = JSON.parse(raw);
    if(!obj || !obj.rates || !obj.fetchedAt) return null;
    if(Date.now() - obj.fetchedAt > FX_TTL_MS) return null;
    return obj;
  }catch(e){ return null; }
}
function saveCachedFx(rates){
  try{
    localStorage.setItem(FX_CACHE_KEY, JSON.stringify({rates, fetchedAt: Date.now()}));
  }catch(e){}
}

// Tries to refresh FX rates from a free public API (no key needed). Falls
// back silently to FX_FALLBACK constants if the network is offline / API
// is down. Called once on init and cached for 24h.
async function refreshFxRates(){
  // Try cached first
  const cached = loadCachedFx();
  if(cached){
    fxRates = cached.rates;
    fxRatesUpdated = new Date(cached.fetchedAt).toISOString().slice(0,10);
    return;
  }
  // Default to fallback before the network call so the first paint is
  // never blocked on the API.
  fxRates = FX_FALLBACK;
  try{
    // open.er-api.com is a free/no-key endpoint backed by the same data
    // exchangerate-api.com offers. No CORS issues from GitHub Pages.
    const res = await fetch('https://open.er-api.com/v6/latest/USD');
    if(!res.ok) throw new Error('fx fetch failed');
    const data = await res.json();
    if(data && data.result === 'success' && data.rates){
      const rates = {};
      ['USD','JPY','EUR','GBP','AUD'].forEach(c => {
        rates[c] = data.rates[c] != null ? data.rates[c] : FX_FALLBACK[c];
      });
      fxRates = rates;
      fxRatesUpdated = new Date().toISOString().slice(0,10);
      saveCachedFx(rates);
      // Re-render so visible prices reflect the now-live rates.
      renderTable();
      renderStats();
      renderTop10();
    }
  }catch(e){
    // Stick with FX_FALLBACK, but surface in the console so a prolonged
    // open.er-api.com outage is noticeable rather than silently distorting prices.
    console.warn('FX rate fetch failed; using fallback rates.', e);
  }
}

// Convert a value from `from` currency to the display currency.
function convertFromTo(value, from, to){
  if(value == null || isNaN(value)) return null;
  if(!fxRates) fxRates = FX_FALLBACK;
  const rates = fxRates;
  // Convert to USD first (canonical), then to target.
  const usd = from === 'USD' ? value : value / (rates[from] || 1);
  if(to === 'USD') return usd;
  return usd * (rates[to] || 1);
}
function formatCurrency(value, currency){
  if(value == null || !isFinite(value)) return '—';
  const sym = CURRENCY_SYMBOLS[currency] || '$';
  const dec = CURRENCY_DECIMALS[currency] || 0;
  const num = Number(value).toLocaleString(undefined, {minimumFractionDigits:dec, maximumFractionDigits:dec});
  // Per CURRENCY_SYMBOL_AFTER: EUR renders as "100 €", everything else
  // sticks the symbol on the left ("$100", "¥100", "£100", "A$100").
  return CURRENCY_SYMBOL_AFTER[currency] ? num + ' ' + sym : sym + num;
}

// ── 1.3 URL state persistence ────────────────────────────────────────
// Round-trips a small subset of UI state (search, filters, sort, view,
// expanded set) through location.search + location.hash. Reading runs on
// load and on popstate; writing runs after every filter/sort change.
const URL_FIELDS = [
  ['search-input','q'], ['character-input','c'], ['filter-year','y'],
  ['filter-set','s'], ['filter-type','t'], ['filter-saga','sg'],
  ['filter-anime','an'],
  ['min-secondary','minSec'], ['max-secondary','maxSec'],
];

function readUrlState(){
  const params = new URLSearchParams(location.search);
  // saga names renamed on 2026-11-30: old shared links still open the right saga
  const SAGA_RENAMED = {"Dragon Ball Saga": "Emperor Pilaf Saga", "Piccolo Daimao Saga": "King Piccolo Saga", "23rd Tenkaichi Budokai": "23rd Tenkaichi Budokai Saga"};
  if(SAGA_RENAMED[params.get('sg')]) params.set('sg', SAGA_RENAMED[params.get('sg')]);
  URL_FIELDS.forEach(([id, key])=>{
    const el = document.getElementById(id);
    if(!el) return;
    if(params.has(key)) el.value = params.get(key);
  });
  if(params.get('lop')==='1'){
    lopOnly = true;
    document.getElementById('lop-toggle')?.classList.add('active');
    document.getElementById('lop-toggle')?.setAttribute('aria-pressed','true');
  }
  if(params.get('grail')==='1'){
    grailOnly = true;
    document.getElementById('grail-toggle')?.classList.add('active');
    document.getElementById('grail-toggle')?.setAttribute('aria-pressed','true');
  }
  if(params.get('order') === 'oldest' || params.get('order') === 'az') setOrderMode = params.get('order');
  if(params.get('sort')){
    sortCol = params.get('sort');
    sortDir = params.get('dir') === 'desc' ? 'desc' : 'asc';
  }
  if(params.get('cur')){
    const c = params.get('cur').toUpperCase();
    if(CURRENCY_SYMBOLS[c]){
      displayCurrency = c;
      const sel = document.getElementById('currency-select');
      if(sel) sel.value = c;
    }
  }
  // Tab view (?view=watchlist / collection)
  const v = params.get('view');
  if(v === 'watchlist' || v === 'collection') {
    viewMode = v;
    setActiveTab(v);
  }
  // Hash-routed set detail view (#/sets/:slug)
  applyHashRoute();
}

function writeUrlState(){
  if(suppressUrlSync) return;
  const params = new URLSearchParams();
  URL_FIELDS.forEach(([id, key])=>{
    const el = document.getElementById(id);
    const v = el && el.value ? el.value.trim() : '';
    if(v) params.set(key, v);
  });
  if(lopOnly) params.set('lop','1');
  if(grailOnly) params.set('grail','1');
  if(sortCol){ params.set('sort', sortCol); params.set('dir', sortDir); }
  else if(setOrderMode !== 'newest') params.set('order', setOrderMode);
  if(displayCurrency && displayCurrency !== 'USD') params.set('cur', displayCurrency);
  if(viewMode === 'watchlist' || viewMode === 'collection') params.set('view', viewMode);
  const qs = params.toString();
  const newUrl = location.pathname + (qs ? '?'+qs : '') + (location.hash || '');
  // Only push when something actually changed — avoids cluttering history.
  if(newUrl !== location.pathname + location.search + location.hash){
    history.replaceState(null, '', newUrl);
  }
}

// ── Set links (#/sets/<slug>) ─────────────────────────────────────────
// There is no separate set page any more (removed 2026-11-30: it repeated the
// rows and its "value per ticket" ignored real kuji odds). Set links, old ones
// shared on Discord / YouTube included, open the main list filtered to that
// set, unfolded, and scroll to its heading. The hash is swapped for ?s=…
// ── Figure links (2026-12-01) ─────────────────────────────────────────
// Every figure has a stable address: #/f/<set slug>/<prize slug>, plus the
// character when two prizes in a set share a prize name.
const _slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
let _figSlugs = null;
function _buildFigSlugs(){
  _figSlugs = {byId: {}, bySlug: {}};
  const seen = {};
  DATA.forEach(d => { const k = d.set + '|' + d.prize; seen[k] = (seen[k] || 0) + 1; });
  DATA.forEach(d => {
    const base = (SLUG_BY_SET[d.set] || slugifySetName(d.set)) + '/' + _slug(d.prize);
    const sl = seen[d.set + '|' + d.prize] > 1 ? base + '-' + _slug(d.character) : base;
    _figSlugs.byId[d.id] = sl; _figSlugs.bySlug[sl] = d;
  });
}
function figureSlug(d){ if(!_figSlugs) _buildFigSlugs(); return _figSlugs.byId[d.id]; }
function figureBySlug(sl){ if(!_figSlugs) _buildFigSlugs(); return _figSlugs.bySlug[sl] || null; }
function figureLink(d){ return location.origin + location.pathname + '#/f/' + figureSlug(d); }
function applyHashRoute(){
  // Figure links (#/f/<set>/<prize>, 2026-12-01): open that figure's pop-up.
  const fm = /^#\/f\/([a-z0-9-]+\/[a-z0-9-]+)/i.exec(location.hash || '');
  if(fm){
    const d = figureBySlug(fm[1].toLowerCase());
    if(d) setTimeout(() => openFigure(d.id), 300);
    return false;
  }
  // Move-collection links (#/move/<data>): offer to add them on this device.
  const mv = /^#\/move\/([A-Za-z0-9_-]+)/.exec(location.hash || '');
  if(mv){ setTimeout(() => offerMovedCollection(mv[1]), 600); return false; }
  const m = /^#\/sets\/([a-z0-9-]+)/i.exec(location.hash || '');
  if(!m) return false;
  const setName = SET_BY_SLUG[m[1].toLowerCase()];
  suppressUrlSync = true;
  history.replaceState(null, '', location.pathname + location.search);
  suppressUrlSync = false;
  if(!setName) return false;
  if(viewMode !== 'all'){ viewMode = 'all'; setActiveTab('all'); }
  collapsedSets.delete(setName);
  const sel = document.getElementById('filter-set');
  if(sel){ sel.value = setName; sel.dispatchEvent(new Event('change', {bubbles: true})); }
  setTimeout(() => {
    const h = [...document.querySelectorAll('tr.set-header, .card-set-header')]
      .find(el => el.dataset.setName === setName && el.offsetParent !== null);
    if(h) window.scrollTo({top: h.getBoundingClientRect().top + window.scrollY - 70, behavior: 'smooth'});
  }, 250);
  return true;
}

// ── 2.1 / 2.9 Watchlist + Collection helpers ────────────────────────
// All callers pass the figure's numeric `id` (used in data-fig-id on
// rows/cards/lightbox buttons). We resolve that to the stable storage
// key via KEY_BY_ID so the in-memory Set + localStorage payload are
// always keyed consistently.
function isWatching(id){
  const k = KEY_BY_ID[+id]; return !!k && watchlist.has(k);
}
function isOwned(id){
  const k = KEY_BY_ID[+id]; return !!k && collection.has(k);
}
function toggleWatch(id){
  const k = KEY_BY_ID[+id]; if(!k) return;
  if(watchlist.has(k)) watchlist.delete(k); else { watchlist.add(k); radarPing(); }
  saveFigureSet(WATCHLIST_KEY, watchlist);
  updateViewCounts();
}
function toggleOwn(id){
  const k = KEY_BY_ID[+id]; if(!k) return;
  const wasOwned = collection.has(k);
  const setName = k.split('|')[0];
  // Snapshot BEFORE the mutation: per-set counts (for one-away /
  // complete triggers) AND global stats (for milestone triggers).
  const beforeSet = wasOwned ? null : _ownedInSet(setName);
  const beforeStats = wasOwned ? null : _globalCollectionStats();
  if(wasOwned) {
    // Fully remove — drop count too so the next "Own" click starts at 1.
    collection.delete(k);
    collectionCounts.delete(k);
  } else {
    collection.add(k);
    _lastOwnedFig = DATA.find(d => d.key === k) || null;
  }
  saveFigureSet(COLLECTION_KEY, collection);
  saveCollectionCounts();
  updateViewCounts();
  // Chunk 2: set completion progress depends on the collection.
  if(typeof renderSetCompletion === 'function') renderSetCompletion();
  // Achievement triggers — only fire on increment direction so the
  // toasts never play when the user un-toggles a figure.
  if(!wasOwned && beforeSet){
    const afterSet = _ownedInSet(setName);
    _checkSetTriggers(setName, beforeSet.count, afterSet.count, afterSet.total);
  }
  if(!wasOwned && beforeStats){
    const afterStats = _globalCollectionStats();
    _checkMilestoneTriggers(beforeStats, afterStats);
    _checkRankUp(beforeStats, afterStats);
  }
  refreshSetBalls(setName);
  if(!wasOwned) ownFx(DATA.find(d => d.key === k));
}

// Set-completion achievement helpers — used by toggleOwn() and
// setOwnedCount() to detect when the user crosses N-1 / N thresholds
// in any single set and to fire the matching toast.
// ── Shenron is summoned ──────────────────────────────────────────────────
// Two halves, joined (2026-11-29):
//  1. The opening, the way the show does it: the page goes dark from the top
//     with clouds and lightning, a pillar of light erupts, and the camera
//     travels up the dragon's body to his head in one continuous move over
//     the tall painting the anime pans across (img/shenron-rise.jpg). All
//     CSS, on #shenron-sky.
//  2. Then the twenty-frame anime shot (img/shenron-01…20.jpg) takes over
//     from the burst of light: the dragon uncoils frame by frame, each frame
//     smearing into the next while the camera keeps moving, he holds (alive,
//     two frames cross-fading) while the message is up, and he lunges at the
//     camera into a white-out. On #shenron-summon.
// Click, tap or Esc skips it. Resolves true when it played, false when it
// was skipped up front (reduced motion, pictures failed to load).
const SHENRON_FILE = n => 'img/shenron-' + String(n).padStart(2, '0') + '.jpg';
// file numbers in playing order: 1 = the seven balls, then S1…S19 of the shot
const SHENRON_ORDER = [1, 2, 3, 11, 4, 12, 5, 13, 6, 14, 7, 15, 8, 16, 9, 17, 10, 18, 19, 20];
let _shenronBusy = false;
function summonShenron(title, sub){
  return new Promise(resolve => {
    if(_shenronBusy || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return resolve(false);
    _shenronBusy = true;
    const imgs = SHENRON_ORDER.map(n => { const im = new Image(); im.decoding = 'async'; im.src = SHENRON_FILE(n); return im; });
    const rise = new Image(); rise.decoding = 'async'; rise.src = 'img/shenron-rise.jpg';
    const ready = Promise.all(imgs.concat(rise).map(im => im.decode ? im.decode().catch(() => { throw 0; }) : new Promise((ok, no) => { im.onload = ok; im.onerror = no; })));
    const giveUp = new Promise((_, no) => setTimeout(no, 6000));
    Promise.race([ready, giveUp]).then(() => {
      // ── first half: sky, pillar of light, the climb up the painting ──
      const sky = document.createElement('div');
      sky.id = 'shenron-sky';
      sky.setAttribute('role', 'status');
      sky.innerHTML = '<div class="sz-dark"></div><div class="sz-clouds"></div>'
        + '<div class="sz-rise"><img src="img/shenron-rise.jpg" alt=""><div class="sz-glow"></div></div>'
        + '<div class="sz-beam"></div><div class="sz-bolt"></div><div class="sz-skip">Tap to skip</div>';
      document.body.appendChild(sky);
      // ── second half, built now and kept invisible until its cue ──
      const ov = document.createElement('div');
      ov.id = 'shenron-summon';
      ov.innerHTML = '<div class="ss-cam"><div class="ss-stage">'
        + imgs.map((im, i) => '<img class="ss-f" data-i="' + i + '" src="' + im.src + '" alt=""/>').join('')
        + '</div></div>'
        + '<i class="ss-rays"></i>'
        + '<svg class="ss-bolts" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true"><polyline/><polyline/><polyline/></svg>'
        + '<i class="ss-embers">' + Array.from({length: 18}, (_, i) => '<b style="left:' + (4 + i * 5.4 + Math.random() * 3).toFixed(1) + '%;animation-delay:' + (-Math.random() * 4).toFixed(2) + 's;animation-duration:' + (3 + Math.random() * 3).toFixed(2) + 's"></b>').join('') + '</i>'
        + '<i class="ss-vig"></i><i class="ss-flash"></i>'
        + '<div class="ss-text"><b>' + esc(title) + '</b><span>' + esc(sub || '') + '</span></div>'
        + '<small class="ss-skip">Tap to skip</small>';
      ov.style.pointerEvents = 'none';
      document.body.appendChild(ov);
      const frames = [...ov.querySelectorAll('.ss-f')], flash = ov.querySelector('.ss-flash'), bolts = ov.querySelectorAll('.ss-bolts polyline');
      const timers = []; let z = 1, cur = -1, loop = 0, over = false;
      // bring frame i in on top of whatever is showing; drop the one two back
      const show = (i, slow) => {
        const f = frames[i]; if(!f) return;
        f.style.zIndex = ++z;
        f.classList.remove('on', 'slow'); void f.offsetWidth;
        f.classList.add('on'); if(slow) f.classList.add('slow');
        const prev = cur; cur = i;
        // a frame is only dropped once the one above it has finished fading in
        const myZ = z;
        setTimeout(() => { frames.forEach(g => { if(g !== f && (+g.style.zIndex || 0) < myZ) g.classList.remove('on', 'slow'); }); }, slow ? 830 : 360);
      };
      const bolt = strong => {
        bolts.forEach(pl => {
          let x = 80 + Math.random() * 840, y = -10, pts = [];
          for(let k = 0; k < 8; k++){ pts.push(x.toFixed(0) + ',' + y.toFixed(0)); x += (Math.random() - .5) * 150; y += 40 + Math.random() * 60; }
          pl.setAttribute('points', pts.join(' '));
          pl.style.opacity = Math.random() > .3 ? 1 : 0;
        });
        setTimeout(() => bolts.forEach(pl => { pl.style.opacity = 0; }), 120);
      };
      const at = (ms, fn) => timers.push(setTimeout(fn, ms));
      const finish = () => {
        if(over) return; over = true;
        timers.forEach(clearTimeout); clearInterval(loop);
        ov.classList.add('out'); sky.classList.add('out');
        document.removeEventListener('keydown', onKey, true);
        setTimeout(() => { ov.remove(); sky.remove(); _shenronBusy = false; resolve(true); }, 720);
      };
      const onKey = e => { if(e.key === 'Escape'){ e.stopPropagation(); finish(); } };
      sky.addEventListener('click', finish);
      ov.addEventListener('click', finish);
      document.addEventListener('keydown', onKey, true);
      // The climb reaches his head at about 5.1 s; the anime shot takes over there.
      const T = 5100;
      at(T, () => { ov.style.pointerEvents = ''; ov.classList.add('in', 'p-burst'); show(1); });
      at(T + 230, () => show(2));
      at(T + 1100, () => sky.remove());
      // the dragon uncoils: S3 … S14, one every 150 ms, each blending into
      // the next while the camera eases back
      at(T + 450, () => { ov.classList.remove('p-burst'); ov.classList.add('p-rise'); });
      for(let k = 0; k < 12; k++) at(T + 450 + k * 150, () => show(3 + k));
      at(T + 1300, () => bolt(false));
      // he is out: hold, alive (S15 ⇄ S16), message lands
      at(T + 2250, () => {
        ov.classList.remove('p-rise'); ov.classList.add('p-hold'); show(15, true);
        let flip = 0;
        loop = setInterval(() => { flip ^= 1; show(flip ? 16 : 15, true); if(Math.random() > .7) bolt(false); }, 1100);
      });
      // he dips his head and comes toward the camera as the picture fades away
      at(T + 5300, () => { clearInterval(loop); ov.classList.remove('p-hold'); ov.classList.add('p-lunge'); show(17, true); });
      at(T + 5650, () => show(18, true));
      at(T + 6000, () => show(19, true));
      at(T + 6250, finish);
    }).catch(() => { _shenronBusy = false; resolve(false); });
  });
}
// ── Celebrations take turns ──
// Full-screen moments (the Shenron summon for a completed set, the rank-up
// screen) play one after another, never on top of each other, with a short
// pause between. The small achievement pop-ups wait until no full-screen
// moment is playing (see the showAchievement wrapper further down).
// Shenron is summoned for the FIRST set completed on each visit only; later
// completions on the same visit get the pop-up and the lit dragon balls.
let _fxQueued = 0, _shenronSeenThisVisit = false;   // full-screen moments waiting or playing
function queueTakeover(play){
  _fxQueued++;
  window._fxChain = (window._fxChain || Promise.resolve())
    .then(() => Promise.resolve().then(play).catch(() => false))
    .then(r => new Promise(ok => setTimeout(() => { _fxQueued--; ok(r); }, 350)));
  return window._fxChain;
}
function fxIdle(){ return (window._fxChain || Promise.resolve()).then(() => {}, () => {}); }
function celebrateSetComplete(setName){
  const done = Object.values(DATA.reduce((m, d) => { const s = m[d.set] || (m[d.set] = {o: 0, t: 0}); s.t++; if(collection.has(d.key)) s.o++; return m; }, {})).filter(s => s.o === s.t).length;
  const toast = () => window.showAchievement && window.showAchievement({
    label: 'Set complete',
    title: 'Set complete!',
    what: 'Every figure in <b>' + esc(setName) + '</b> collected.',
    next: done > 1 ? done + ' sets complete in all.' : 'Your first complete set.',
    art: 'img/empty-wishlist-shenron.jpg', progress: 1,   // all seven gathered: Shenron
  });
  if(_shenronSeenThisVisit){ toast(); return; }
  _shenronSeenThisVisit = true;
  // The dragon is summoned first; the usual pop-up follows (or stands in
  // for it when motion is reduced or the frames could not be loaded).
  queueTakeover(() => summonShenron('Set complete!', setName)).then(toast);
}
function _ownedInSet(setName){
  let count = 0, total = 0;
  for(const d of DATA){
    if(d.set !== setName) continue;
    total++;
    if(collection.has(d.key)) count++;
  }
  return {count, total};
}
function _checkSetTriggers(setName, prev, now, total){
  if(total < 2) return; // single-figure sets can't have a one-away state
  if(prev === total - 2 && now === total - 1){
    const miss = DATA.find(d => d.set === setName && !collection.has(d.key));
    window.showAchievement && window.showAchievement({
      label: 'Almost there',
      title: '1 figure to go',
      what: now + ' of ' + total + ' owned in <b>' + esc(setName) + '</b>.',
      next: miss ? 'Missing: ' + esc(prizeName(miss)) + ' · ' + esc(miss.character) : '',
      art: 'img/art-reaching-for-grail.jpg', progress: now / total,   // Goku reaching for the last ball
    });
  } else if(prev === total - 1 && now === total){
    celebrateSetComplete(setName);
  }
}

// ── Milestone achievement triggers ───────────────────────────────────
// T3 — figure-count milestones (10/25/50/100 figures owned).
// T5 — collection-value milestones ($500/$1k/$5k total worth in USD).
//
// Each milestone fires AT MOST ONCE per browser (persisted to
// localStorage under kuji.achievements.fired.v1). Threshold checks
// run on every increment-direction collection mutation. Value
// thresholds are compared in USD (canonical) so currency switches
// don't accidentally re-fire.

const ACHIEVEMENTS_KEY = 'kuji.achievements.fired.v1';
const FIG_MILESTONES = [
  // Each milestone has its own scene, chosen for what it means (2026-12-01):
  { n: 10,  art: 'img/empty-collection-capsules.jpg' }, // Bulma's capsule case: a collection begins
  { n: 25,  art: 'img/empty-search-radar.jpg' },        // the Dragon Radar: on the hunt for more
  { n: 50,  art: 'img/art-z-fighters-lineup.jpg' },     // a whole line-up of fighters
  { n: 100, art: 'img/art-toriyama-59.jpg' },           // the entire cast together
];
const WORTH_MILESTONES = [
  // Value = power level, so each is a scouter reading (Cole's picks, 2026-12-01):
  { n: 1000,  art: 'img/scouter-bg-kid-goku.jpg' }, // Gohan's hidden power: the scouter reads 1,307
  { n: 5000,  art: 'img/scouter-bg-vegeta.jpg' },   // Vegeta in the scouter's sights
  // Nappa: "What!? 9000!?" -- at $9,001 so it lines up with the "over 9000" rank.
  { n: 9001,  art: 'img/scouter-nappa-9000.jpg', label: 'Over $9,000', pos: '50% 6%' },
  { n: 20000, art: 'img/scouter-recoome-shock.jpg', pos: '50% 35%' }, // Recoome's scouter reading, shocked (Namek arc; Dragon Ball Wiki screenshot)
];

// Profile milestones (redesigned 2026-12-01): two rows of picture tiles,
// figures on top and collection worth below, each using the scene its pop-up
// shows. Reached = full colour, gold border and a tick; not reached = faint
// grey teaser with how far to go; the next one in each row gets a progress bar.
// Tiles load small copies from img/opt/ms/ and fall back to the full picture.
function _milestoneListHtml(figs, worthUsd){
  const fired = _loadFiredMilestones();
  const day = iso => { try{ return new Date(iso).toLocaleDateString('en-US', {month: 'short', day: 'numeric'}); }catch(e){ return ''; } };
  const row = (list, kind, have) => {
    let nextShown = false;
    return '<div class="msg-row msg-n' + list.length + '">' + list.map((m, i) => {
      const id = kind + '-' + m.n, left = m.n - have, got = left <= 0; // what you have now, not what you once had
      const label = kind === 'figs' ? m.n + ' figures' : (m.label || _usd0(m.n) + ' worth');
      const small = 'img/opt/ms/' + m.art.replace(/^img\//, '').replace(/\.jpg$/, '.webp');
      let cls = got ? 'is-got' : '', bar = '', sub;
      if(got) sub = fired[id] ? 'Reached ' + day(fired[id]) : 'Reached';
      else {
        sub = (kind === 'figs' ? left : _usd0(left)) + ' to go';
        if(!nextShown){
          nextShown = true; cls = 'is-next';
          const from = i ? list[i - 1].n : 0, pct = Math.max(0, Math.min(100, (have - from) / (m.n - from) * 100));
          bar = '<span class="msg-bar"><i style="width:' + pct.toFixed(0) + '%"></i></span>';
        }
      }
      return '<div class="msg ' + cls + '" title="' + esc(label) + ' · ' + esc(sub) + '"><span class="msg-pic"><img loading="lazy" decoding="async" src="' + small + '"' + (m.pos ? ' style="object-position:' + m.pos + '"' : '') + ' onerror="this.onerror=null;this.src=\'' + m.art + '\'" alt=""><b>' + esc(label) + '</b></span>'
        + bar + '<small>' + esc(sub) + '</small></div>';
    }).join('') + '</div>';
  };
  return '<div class="ams-title">Milestones</div><div class="msg-wrap">' + row(FIG_MILESTONES, 'figs', figs) + row(WORTH_MILESTONES, 'worth', worthUsd) + '</div>';
}
function _loadFiredMilestones(){
  try{
    return JSON.parse(localStorage.getItem(ACHIEVEMENTS_KEY) || '{}') || {};
  }catch{ return {}; }
}
function _markMilestoneFired(id){
  try{
    const fired = _loadFiredMilestones();
    fired[id] = new Date().toISOString();
    localStorage.setItem(ACHIEVEMENTS_KEY, JSON.stringify(fired));
  }catch{}
}
function _globalCollectionStats(){
  let figs = 0, worthUsd = 0;
  for(const d of DATA){
    if(!collection.has(d.key)) continue;
    const n = getOwnedCount(d.key);
    figs += n;
    const v = ownValueUsd(d);
    if(v && v.usd) worthUsd += v.usd * n;
  }
  return { figs, worthUsd };
}
// The figure that triggered a pop-up, named in its text (2026-12-01).
let _lastOwnedFig = null;
function _usd0(n){ return '$' + Math.round(n).toLocaleString('en-US'); }
function _checkMilestoneTriggers(prev, now){
  if(!window.showAchievement) return;
  const fired = _loadFiredMilestones();
  // Figure-count milestones: fire when a threshold is first crossed.
  FIG_MILESTONES.forEach((m, i) => {
    const id = `figs-${m.n}`;
    if(prev.figs < m.n && now.figs >= m.n && !fired[id]){
      _markMilestoneFired(id);
      const f = _lastOwnedFig, nx = FIG_MILESTONES[i + 1];
      window.showAchievement({
        label: 'Milestone reached',
        title: m.n + ' figures collected',
        what: 'You now own ' + now.figs + ' figures.' + (f ? ' Latest: <b>' + esc(f.character) + '</b>, ' + esc(f.set) + '.' : ''),
        next: nx ? 'Next milestone: ' + nx.n + ' figures (' + (nx.n - now.figs) + ' to go)' : 'Top figure milestone reached.',
        art: m.art,
        progress: nx ? now.figs / nx.n : 1,
      });
    }
  });
  // Value milestones, in US dollars (the power level), so switching currency never re-fires them.
  WORTH_MILESTONES.forEach((m, i) => {
    const id = `worth-${m.n}`;
    if(prev.worthUsd < m.n && now.worthUsd >= m.n && !fired[id]){
      _markMilestoneFired(id);
      const nx = WORTH_MILESTONES[i + 1];
      window.showAchievement({
        label: 'Power level milestone',
        title: 'Collection worth ' + (m.label ? m.label.toLowerCase() : _usd0(m.n)),
        what: 'Your figures are now worth ' + (m.label ? m.label.toLowerCase().replace(/\$[\d,]+/, '<b>$&</b>') : 'over <b>' + _usd0(m.n) + '</b>') + ' (power level ' + Math.round(now.worthUsd).toLocaleString('en-US') + ').',
        next: nx ? 'Next: ' + (nx.label || _usd0(nx.n)) + ' (' + _usd0(nx.n - now.worthUsd) + ' to go)' : 'Top value milestone reached.',
        art: m.art,
        progress: nx ? now.worthUsd / nx.n : 1,
      });
    }
  });
}

// Delegated handler for the multi-copy +/- buttons. Lives at body
// scope so it survives every renderTable / renderMobileCards /
// openLightbox pass without per-call rebinding. Click on +/- adjusts
// the count for the given figure id; if the user owns 0 the cluster
// is hidden anyway so + is unreachable until they tap "Own".
document.body.addEventListener('click', e => {
  const btn = e.target.closest && e.target.closest('.own-plus, .own-minus');
  if(!btn) return;
  e.preventDefault();
  e.stopPropagation();
  const id = +btn.dataset.figId;
  const k = KEY_BY_ID[id]; if(!k) return;
  const current = getOwnedCount(k);
  if(btn.classList.contains('own-plus')){
    // First click on + when count is 0 should also mark the figure as
    // owned (some users may discover + without first toggling Own).
    if(current === 0) setOwnedCount(k, 1);
    else setOwnedCount(k, current + 1);
  } else {
    // Minus only fires when count ≥ 2 (button is hidden otherwise),
    // so decrement is safe. Floors at 1 — to fully remove the figure,
    // the user toggles the Own button.
    if(current <= 1) return;
    setOwnedCount(k, current - 1);
  }
  updateViewCounts();
  if(typeof renderSetCompletion === 'function') renderSetCompletion();
  refreshOwnExtras(id);
});

// ── Multi-copy controls ─────────────────────────────────────────────
// Renders a tiny `+` / count-badge / `-` cluster that lives next to
// the Own button. When the user owns exactly one (the default), only
// a faint `+` shows so the UI stays uncluttered. When they own 2+,
// the count appears as a chip and the `-` button shows.
function ownershipExtrasHtml(id){
  const k = KEY_BY_ID[+id];
  const n = k ? getOwnedCount(k) : 0;
  const ownedClass = n > 0 ? 'is-owned-extras' : '';
  const countLabel = n >= 2 ? ('×' + n) : '';
  const showMinus = n >= 2;
  return (
    '<span class="own-extras ' + ownedClass + '" data-fig-id="' + id + '">'
  +   '<button type="button" class="own-minus" data-act="dec" data-fig-id="' + id + '"'
  +     (showMinus ? '' : ' hidden') + ' aria-label="Owned one fewer">−</button>'
  +   '<span class="own-count"' + (countLabel ? '' : ' hidden') + '>' + countLabel + '</span>'
  +   '<button type="button" class="own-plus" data-act="inc" data-fig-id="' + id + '" aria-label="Owned one more">+</button>'
  + '</span>'
  );
}
// Called after any +/- click: refreshes every .own-extras for this id
// and updates the dependent surfaces (Collection Value, Set Completion).
function refreshOwnExtras(id){
  const k = KEY_BY_ID[+id]; if(!k) return;
  const n = getOwnedCount(k);
  document.querySelectorAll('.own-extras[data-fig-id="' + id + '"]').forEach(node => {
    node.classList.toggle('is-owned-extras', n > 0);
    const minus = node.querySelector('.own-minus');
    const count = node.querySelector('.own-count');
    if (minus) minus.hidden = (n < 2);
    if (count) {
      if (n >= 2) { count.hidden = false; count.textContent = '×' + n; }
      else { count.hidden = true; count.textContent = ''; }
    }
  });
}
function updateViewCounts(){
  // Wishlist and Collection counts were removed from the view tabs to
  // make room for the radar + dragon-ball icons. Only the "All" count
  // remains.
  const el = document.getElementById('count-all');   // the "All" button is gone (2026-11-30)
  if(el) el.textContent = DATA.length.toLocaleString();
}
function setActiveTab(name){
  document.querySelectorAll('.view-tab').forEach(t =>
    t.classList.toggle('active', t.dataset.view === name));
}

// ── Backup: export + import the user's Wishlist / Collection ────────
// Format is a small JSON object with stable string keys (the same
// "set|prize|character" form used in localStorage), versioned for
// future migrations. Import is a UNION merge — saved figures from the
// imported file are added on top of whatever's already in this
// browser. To replace instead of merge, the user can clear site data
// for this origin first, then import. Re-importing the same file is
// a no-op since localStorage already has those keys.
const BACKUP_VERSION = 1;
function exportBackupData(){
  const payload = {
    version: BACKUP_VERSION,
    source: 'Ichiban Kuji Scouter',
    exportedAt: new Date().toISOString(),
    watchlist: [...watchlist],
    collection: [...collection],
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'kuji-scouter-backup-' + new Date().toISOString().slice(0,10) + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function exportCollectionCsv(){
  // Spreadsheet-friendly snapshot of the user's Wishlist + Collection.
  // Unlike the JSON backup, this is one-way: it's meant for
  // import into Sheets / Excel / Numbers, not for re-import here.
  const rows = [];
  const seen = new Set();
  const push = (d, status) => {
    if(!d) return;
    const k = d.key + '|' + status;
    if(seen.has(k)) return;
    seen.add(k);
    const owned = (collectionCounts && typeof collectionCounts.get === 'function')
      ? (collectionCounts.get(d.key) || (collection.has(d.key) ? 1 : 0))
      : (collection.has(d.key) ? 1 : 0);
    rows.push([
      status,
      owned,
      d.set || '',
      d.prize || '',
      d.character || '',
      d.saga || '',
      d.anime || '',
      d.year || '',
      d.bbts == null ? '' : d.bbts,         // MSRP list price (USD)
      d.mercari == null ? '' : d.mercari,   // Mercari Japan 3-mo avg (JPY)
      d.ebay == null ? '' : d.ebay,         // eBay 3-mo avg sold (USD)
      d.id != null ? d.id : '',
    ]);
  };
  // Order: Owned first, then Wishlist, so the spreadsheet reads as
  // "what I have" → "what I want".
  collection.forEach(key => push(DATA.find(x => x.key === key), 'Owned'));
  watchlist.forEach(key => push(DATA.find(x => x.key === key), 'Wishlist'));

  const header = ['Status','Owned Qty','Set','Prize','Character','Saga','Anime','Year','MSRP (USD)','Mercari avg (JPY)','eBay avg (USD)','ID'];
  const escape = v => {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s;
  };
  // BOM keeps Excel from mangling non-ASCII characters in titles.
  const csv = '﻿' + [header, ...rows].map(r => r.map(escape).join(',')).join('\r\n');
  const blob = new Blob([csv], {type:'text/csv;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'kuji-scouter-collection-' + new Date().toISOString().slice(0,10) + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function importBackupData(file){
  if(!file) return;
  // Chunk 2: defensive 1 MB cap so an oversized JSON can't freeze the tab.
  if(file.size > 1_000_000){
    alert('Backup file is too large (>1 MB). Try again with the file you exported from this site.');
    return;
  }
  const reader = new FileReader();
  reader.onerror = () => alert('Could not read that file. Try again, or pick a different backup.');
  reader.onload = e => {
    let obj;
    try { obj = JSON.parse(e.target.result); }
    catch(err){ alert('Import failed — that file is not valid JSON.'); return; }
    if(!obj || obj.version !== BACKUP_VERSION){
      alert('Import failed — backup-file format not recognised. Expected version ' + BACKUP_VERSION + '.');
      return;
    }
    const wlAdd  = (Array.isArray(obj.watchlist)  ? obj.watchlist  : []).filter(k => typeof k === 'string');
    const colAdd = (Array.isArray(obj.collection) ? obj.collection : []).filter(k => typeof k === 'string');
    let wlNew = 0, colNew = 0;
    wlAdd.forEach(k => { if(!watchlist.has(k))  { watchlist.add(k);  wlNew++;  } });
    colAdd.forEach(k => { if(!collection.has(k)){ collection.add(k); colNew++; } });
    saveFigureSet(WATCHLIST_KEY, watchlist);
    saveFigureSet(COLLECTION_KEY, collection);
    updateViewCounts();
    renderTable();
    if(typeof renderSetCompletion === 'function') renderSetCompletion();
    alert('Imported successfully — added ' + wlNew + ' to Wishlist and ' + colNew + ' to Collection. (Items already saved on this browser were left alone.)');
  };
  reader.readAsText(file);
}

// Format an ISO date (YYYY-MM-DD) as a short, locale-aware label, e.g.
// "Nov 3, 2025". Returns null for falsy/invalid inputs so callers can
// fall back to the neutral state.
function formatUpdatedDate(iso){
  if(!iso) return null;
  const d = new Date(iso);
  if(isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-US', {year:'numeric', month:'short', day:'numeric'});
}
 
// Trend direction for one marketplace ('ebay' or 'mercari'): 'up', 'down'
// or 'neutral'. Uses the same confirmed brand-new sales as the price and
// the chart: the median of the last 90 days against the median of the 90
// days before. Medians rather than means because the data is sparse and
// one outlier in a small sample would otherwise flip the arrow.
// (Windows and thresholds live with salesTrend(), further down.)
function computeTrend(d, market){
  const tr = salesTrend(d, market);
  return !tr || tr.dir === 'flat' ? 'neutral' : tr.dir;
}
 
// HTML for the directional arrow that sits immediately to the LEFT of the
// price. Always rendered (even in the neutral case) so columns stay
// aligned across the whole table.
function trendArrowHtml(d, market){
  const t = computeTrend(d, market);
  if(t === 'up')   return '<span class="price-trend price-trend-up"   aria-label="trending up"  title="Typical price over the last 3 months is higher than in the 3 months before">▲</span>';
  if(t === 'down') return '<span class="price-trend price-trend-down" aria-label="trending down" title="Typical price over the last 3 months is lower than in the 3 months before">▼</span>';
  return             '<span class="price-trend price-trend-neutral" aria-label="no clear trend" title="Steady, or not enough recent sales to call a trend">—</span>';
}
 
// Caption under the eBay price. Figures priced from confirmed-new sales
// (d.ebayStats, set when data/ebay-prices.json is merged) say so and show
// how many sales and the low-high range; fewer than 3 sales gets a
// "Low confidence" tag. Everything else keeps the older caption.
function priceStatsNoteHtml(st, fromCurrency, fallbackLabel, extra){
  if(!st) return `<span class="price-avg-note">${fallbackLabel}</span>`;
  const money = v => formatCurrency(convertFromTo(v, fromCurrency, displayCurrency), displayCurrency);
  const span = st.window === '3mo' ? 'last 3 mo' : st.window === 'ytd' ? 'since Jan 2026' : st.window === 'y24' ? 'since 2024' : 'since 2025';
  const range = st.n > 1 && st.hi > st.lo ? ` · ${esc(money(st.lo))}–${esc(money(st.hi))}` : '';
  const low = st.low ? '<span class="price-lowconf" title="Fewer than 3 confirmed-new sales, or only one seller. Treat this price as a rough guide.">Low confidence</span>' : '';
  // Two lines (2026-12-01, slimmer rows): sales + period, then range + the
  // native-currency price. "Typical new" is in the column heading.
  const rng = st.n > 1 && st.hi > st.lo ? `${esc(money(st.lo))}–${esc(money(st.hi))}` : '';
  const line2 = [rng, extra || ''].filter(Boolean).join(' · ');
  return `<span class="price-avg-note">${st.n} new sale${st.n === 1 ? '' : 's'} · ${span}</span>`
       + (line2 ? `<span class="price-updated-note">${line2}</span>` : '') + low;
}
// Phone-card version of the caption: sale count and window on one short
// line, plus the same "Low confidence" tag the table shows.
function cardStatsNoteHtml(st){
  if(!st) return '';
  const span = st.window === '3mo' ? 'last 3 mo' : st.window === 'ytd' ? 'in 2026' : st.window === 'y24' ? 'since 2024' : 'since 2025';
  const low = st.low ? '<span class="price-lowconf" title="Fewer than 3 confirmed-new sales, or only one seller. Treat this price as a rough guide.">Low confidence</span>' : '';
  return `<span class="fc-note">${st.n} sale${st.n === 1 ? '' : 's'} · ${span}</span>${low}`;
}
function ebayStatsNoteHtml(d, extra){
  return priceStatsNoteHtml(d && d.ebayStats, 'USD', 'Last 3-mo avg (eBay)', extra);
}
function mercariStatsNoteHtml(d, extra){
  return priceStatsNoteHtml(d && d.mercariStats, 'JPY', 'Last 3-mo avg (Mercari JP)', extra);
}

// ── Stats ──────────────────────────────────────────────────────────────
// Tick a number up (or down) to its new value instead of swapping it.
// `text` is the finished label ("408", "~$1,912"); only its number part
// moves, the rest stays put. Calling it again with the same text does
// nothing, so re-renders never restart the count; a new value counts on
// from whatever is showing. Reduced-motion visitors get the value at once.
// ── Scouter card (2026-12-01): a picture of your Profile to post on Discord ──
// 1080×1350, drawn on a canvas from the same numbers the Profile shows. Phones
// open the share menu; computers download the picture.
function _cardImg(src){
  return new Promise(res => { if(!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
}
function _rr(x, X, Y, W, H, R){ x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + H, R); x.arcTo(X + W, Y + H, X, Y + H, R); x.arcTo(X, Y + H, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath(); }
async function makeScouterCard(c){
  const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  try{ await Promise.all(['400 150px "Bebas Neue"', '800 22px Nunito', '400 54px "Saiyan Sans"'].map(f => document.fonts.load(f))); }catch(e){}
  const [art, ...figs] = await Promise.all([_cardImg(c.rankImg), ...c.top.map(t => _cardImg(t.img))]);
  // background + scouter scan lines
  let g = x.createRadialGradient(W / 2, 0, 0, W / 2, 0, H); g.addColorStop(0, '#1f2a1f'); g.addColorStop(.55, '#0b0f0b'); g.addColorStop(1, '#07070b');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(60,220,110,.05)'; for(let y = 0; y < H; y += 6) x.fillRect(0, y, W, 1);
  // title
  x.textBaseline = 'alphabetic'; x.font = '400 54px "Saiyan Sans", "Bebas Neue"';
  x.fillStyle = '#b8320a'; x.fillText('ICHIBAN KUJI', 56, 104); x.fillStyle = '#ffd21f'; x.fillText('ICHIBAN KUJI', 56, 100);
  const tw = x.measureText('ICHIBAN KUJI ').width;
  x.fillStyle = '#7a1a05'; x.fillText('SCOUTER', 56 + tw, 104); x.fillStyle = '#ff5a1f'; x.fillText('SCOUTER', 56 + tw, 100);
  x.font = '800 22px Nunito'; x.fillStyle = '#a9f5c0'; x.textAlign = 'right'; x.fillText('SCOUTER READING', W - 56, 92); x.textAlign = 'left';
  // rank art
  const AX = 56, AY = 134, AW = W - 112, AH = 470;
  x.save(); x.shadowColor = 'rgba(60,220,110,.45)'; x.shadowBlur = 40; _rr(x, AX, AY, AW, AH, 22); x.fillStyle = '#0b0f0b'; x.fill(); x.restore();
  if(art){ x.save(); _rr(x, AX, AY, AW, AH, 22); x.clip();
    const s = Math.max(AW / art.width, AH / art.height), dw = art.width * s, dh = art.height * s;
    x.drawImage(art, AX + (AW - dw) / 2, AY + (AH - dh) * .25, dw, dh); x.restore(); }
  _rr(x, AX, AY, AW, AH, 22); x.lineWidth = 4; x.strokeStyle = '#3cc266'; x.stroke();
  // power level
  const PW = 380, PX = (W - PW) / 2, PY = 535, PH = 210;
  x.save(); x.shadowColor = 'rgba(60,220,110,.5)'; x.shadowBlur = 30; _rr(x, PX, PY, PW, PH, 18);
  g = x.createLinearGradient(0, PY, 0, PY + PH); g.addColorStop(0, 'rgba(20,70,35,.97)'); g.addColorStop(1, 'rgba(8,30,15,.98)'); x.fillStyle = g; x.fill(); x.restore();
  _rr(x, PX, PY, PW, PH, 18); x.lineWidth = 3; x.strokeStyle = '#3cc266'; x.stroke();
  x.textAlign = 'center'; x.font = '800 22px Nunito'; x.fillStyle = '#a9f5c0'; x.fillText('P O W E R   L E V E L', W / 2, PY + 44);
  const pv = c.power.toLocaleString('en-US');
  let ps = 150; x.font = '400 ' + ps + 'px "Bebas Neue"'; while(x.measureText(pv).width > PW - 40 && ps > 70){ ps -= 6; x.font = '400 ' + ps + 'px "Bebas Neue"'; }
  x.save(); x.shadowColor = 'rgba(255,240,110,.75)'; x.shadowBlur = 22; x.fillStyle = '#fff36b'; x.fillText(pv, W / 2, PY + 180); x.restore();
  // rank line
  x.font = '400 56px "Bebas Neue"'; const r1 = 'RANK ' + c.rankNo + ' OF ' + c.rankOf + ' · ', r2 = c.rankName.replace(/ \(.*\)$/, '').toUpperCase();
  const w1 = x.measureText(r1).width, w2 = x.measureText(r2).width; x.textAlign = 'left';
  x.fillStyle = '#fff'; x.fillText(r1, (W - w1 - w2) / 2, 812); x.fillStyle = '#ffd21f'; x.fillText(r2, (W - w1 - w2) / 2 + w1, 812);
  // three counts
  const stats = [[c.figs, 'FIGURES'], [c.grails, 'GRAILS'], [c.complete, 'SETS COMPLETE']], SW = 210, SG = 22, SX = (W - (SW * 3 + SG * 2)) / 2;
  stats.forEach(([n, l], i) => { const sx = SX + i * (SW + SG);
    _rr(x, sx, 846, SW, 110, 14); x.fillStyle = '#12121a'; x.fill(); x.lineWidth = 2; x.strokeStyle = '#2a2a3a'; x.stroke();
    x.textAlign = 'center'; x.font = '400 54px "Bebas Neue"'; x.fillStyle = '#ffd21f'; x.fillText(String(n), sx + SW / 2, 906);
    x.font = '800 18px Nunito'; x.fillStyle = '#a9a9b8'; x.fillText(l, sx + SW / 2, 938); });
  // most valuable pieces
  if(c.top.length){
    x.textAlign = 'left'; x.font = '800 20px Nunito'; x.fillStyle = '#a9a9b8'; x.fillText('MOST VALUABLE PIECES', 56, 1004);
    const FW = (W - 112 - 36) / 3;
    c.top.forEach((t, i) => { const fx = 56 + i * (FW + 18), fy = 1024;
      _rr(x, fx, fy, FW, 122, 14); x.fillStyle = '#12121a'; x.fill(); x.lineWidth = 2; x.strokeStyle = '#2a2a3a'; x.stroke();
      _rr(x, fx + 12, fy + 13, 96, 96, 10); x.fillStyle = '#fff'; x.fill();
      const im = figs[i]; if(im){ const s = Math.min(96 / im.width, 96 / im.height), dw = im.width * s, dh = im.height * s; x.drawImage(im, fx + 12 + (96 - dw) / 2, fy + 13 + (96 - dh) / 2, dw, dh); }
      x.font = '800 20px Nunito'; x.fillStyle = '#fff';
      const words = t.name.split(' '), lines = []; let ln = '';
      words.forEach(w => { const tryL = ln ? ln + ' ' + w : w; if(x.measureText(tryL).width > FW - 134 && ln){ lines.push(ln); ln = w; } else ln = tryL; }); lines.push(ln);
      if(lines.length > 2){ lines.length = 2; while(x.measureText(lines[1] + '…').width > FW - 134) lines[1] = lines[1].slice(0, -1); lines[1] += '…'; }
      lines.forEach((l, k) => x.fillText(l, fx + 122, fy + 40 + k * 24));
      x.font = '400 40px "Bebas Neue"'; x.fillStyle = '#ffd21f'; x.fillText(t.price, fx + 122, fy + 40 + lines.length * 24 + 32); });
  }
  // footer
  x.textAlign = 'left'; x.font = '800 20px Nunito'; x.fillStyle = '#a9a9b8'; const f1 = 'Track your Ichiban Kuji figures · ';
  x.fillText(f1, 56, 1305); x.fillStyle = '#fff'; x.fillText('kuji-scouter.github.io/Ichiban-Kuji-Scouter', 56 + x.measureText(f1).width, 1305);
  x.textAlign = 'right'; x.fillStyle = '#a9a9b8'; x.fillText(new Date().toLocaleDateString('en-US', {month: 'short', year: 'numeric'}), W - 56, 1305);
  return new Promise(res => cv.toBlob(res, 'image/png'));
}
async function shareScouterCard(c, btn){
  const label = btn.textContent; btn.disabled = true; btn.textContent = 'Making your card…';
  try{
    const blob = await makeScouterCard(c);
    const file = new File([blob], 'scouter-card.png', {type: 'image/png'});
    const touch = window.matchMedia('(pointer:coarse)').matches;
    if(touch && navigator.canShare && navigator.canShare({files: [file]})){
      try{ await navigator.share({files: [file], title: 'My Scouter reading', text: 'kuji-scouter.github.io/Ichiban-Kuji-Scouter'}); }catch(e){}
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'scouter-card.png';
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    }
  } finally { btn.disabled = false; btn.textContent = label; }
}
function countUpText(el, text, ms){
  if(!el) return;
  text = String(text);
  if(el.dataset.countFinal === text) return;
  el.dataset.countFinal = text;
  if(el._countRaf){ cancelAnimationFrame(el._countRaf); el._countRaf = 0; }
  const m = text.match(/^(.*?)(\d[\d,]*(?:\.\d+)?)(.*)$/);
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(!m || still || document.hidden){ el.textContent = text; el._countShown = m ? parseFloat(m[2].replace(/,/g, '')) : 0; return; }
  const to = parseFloat(m[2].replace(/,/g, ''));
  const from = typeof el._countShown === 'number' ? el._countShown : 0;
  const dec = (m[2].split('.')[1] || '').length;
  const grouped = m[2].indexOf(',') !== -1;
  const dur = ms || 900, t0 = performance.now();
  const fmt = v => grouped ? v.toLocaleString('en-US', {minimumFractionDigits: dec, maximumFractionDigits: dec}) : v.toFixed(dec);
  const step = now => {
    const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
    const v = from + (to - from) * e;
    el._countShown = v;
    if(k < 1){ el.textContent = m[1] + fmt(v) + m[3]; el._countRaf = requestAnimationFrame(step); }
    else { el.textContent = text; el._countShown = to; el._countRaf = 0; }
  };
  el._countRaf = requestAnimationFrame(step);
}
// The three most valuable figures, shown as picture tiles where the four
// stat tiles used to be. The tiles are rebuilt only when the top three
// change; a price or currency change just ticks the number.
function renderTop3Tiles(ranked){
  const host = document.getElementById('top3-tiles');
  if(!host) return;
  const ids = ranked.map(x => x.d.id).join(',');
  if(host.dataset.ids !== ids){
    host.dataset.ids = ids;
    const LABELS = ['Most valuable', 'Second', 'Third'];
    host.innerHTML = ranked.map((x, i) => {
      const d = x.d, img = d.dbKujiImg || d.setImg || '';
      return '<button type="button" class="top3-tile top3-r' + (i + 1) + '" data-fig-id="' + d.id + '">'
        + '<span class="top3-rank">#' + (i + 1) + '</span>'
        + '<span class="top3-pic">' + (img ? '<img decoding="async" src="' + esc(img) + '" alt="" onerror="this.style.display=\'none\'"/>' : '') + '</span>'
        + '<span class="top3-text">'
        +   '<span class="top3-label">' + LABELS[i] + '</span>'
        +   '<span class="top3-name">' + (d.isGrail ? GRAIL_MARK_HTML : '') + esc(d.character) + '</span>'
        +   '<span class="top3-meta">' + esc(d.set) + ' · ' + esc(prizeName(d)) + '</span>'
        +   '<span class="top3-price"></span>'
        +   '<span class="top3-basis"></span>'
        + '</span></button>';
    }).join('');
    if(!host._wired){
      host._wired = true;
      host.addEventListener('click', e => {
        const t = e.target.closest('.top3-tile');
        if(t) openFigure(t.dataset.figId);
      });
    }
  }
  ranked.forEach((x, i) => {
    const tile = host.children[i];
    if(!tile) return;
    const d = x.d;
    const display = (x.source === 'mercari' ? '~' : '') + formatCurrency(convertFromTo(x.usd, 'USD', displayCurrency), displayCurrency);
    const st = x.source === 'ebay' ? d.ebayStats : d.mercariStats;
    const where = x.source === 'ebay' ? 'eBay' : 'Mercari JP, converted';
    const basis = st ? where + ' · ' + st.n + ' new sale' + (st.n === 1 ? '' : 's') + (st.low ? ' · low confidence' : '') : where + ' · older average';
    const priceEl = tile.querySelector('.top3-price'), basisEl = tile.querySelector('.top3-basis');
    basisEl.textContent = basis;
    priceEl.textContent = display;            // prices always show their real number, no count-up
    priceEl.dataset.countFinal = display;
    tile.setAttribute('aria-label', 'Number ' + (i + 1) + ' most valuable: ' + d.character + ', ' + display + '. Open details');
  });
}
function renderStats(){
  const sets = new Set(DATA.map(d=>d.set));
  const total = DATA.length;
  // Rank by value-in-USD so figures with only a Mercari JP price are eligible.
  // figureValueUsd() returns {usd, source}: 'ebay' for native USD, 'mercari'
  // for converted yen, null when neither marketplace has a price.
  const ranked = DATA
    .map(d => { const v = figureValueUsd(d); return v.usd === null ? null : {d, usd: v.usd, source: v.source}; })
    .filter(Boolean)
    .sort((x, y) => y.usd - x.usd)
    .slice(0, 3);
  renderTop3Tiles(ranked);
  countUpText(document.getElementById('stat-sets'), sets.size);
  countUpText(document.getElementById('stat-figs'), total);
  // "prices checked": the most recent refresh date on any figure.
  let checked = '';
  DATA.forEach(d => { [d.ebayUpdated, d.mercariUpdated].forEach(v => { if(typeof v === 'string' && v > checked) checked = v; }); });
  const chkWrap = document.getElementById('stat-checked-wrap'), chk = document.getElementById('stat-checked');
  if(chkWrap && chk && /^\d{4}-\d{2}-\d{2}/.test(checked)){
    chk.textContent = new Date(checked.slice(0, 10) + 'T00:00:00').toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'});
    chkWrap.hidden = false;
  }
  // Total Grails — count of figures matching the GRAIL_FIGURES table.
  // Computed off the static dataset (not the filtered view) so the card
  // stays a stable "this many grails exist" headline rather than fluctuating
  // with whatever filter the user currently has on.
  const grailCount = DATA.reduce((n,d)=>n + (d.isGrail?1:0), 0);
  countUpText(document.getElementById('stat-grails'), grailCount);

  // ── Chunk 1: One-shot scouter "scan-in" animation on first paint ──
  // Adds .scan-in to every stat-value / stat-sub element exactly once
  // (subsequent currency switches and FX refreshes don't re-trigger).
  // Reduced-motion users get the final state immediately via the
  // @media (prefers-reduced-motion: reduce) override in <style>.
  if(!renderStats._scannedIn){
    renderStats._scannedIn = true;
    document.querySelectorAll('#stats-bar .stat-value, #stats-bar .stat-sub')
      .forEach(el => {
        // Reset triggers a reflow so the animation actually fires when
        // the page hydrates from a server-rendered "—" placeholder.
        el.classList.remove('scan-in');
        // eslint-disable-next-line no-unused-expressions
        void el.offsetWidth;
        el.classList.add('scan-in');
      });
  }
}
 
// ── Top 10 ─────────────────────────────────────────────────────────────
// Open any figure's pop-up (picture, prices, sales chart) by id, from
// places that aren't a table row: Top 10 cards, the compare window.
function openFigure(id){
  const d = DATA.find(x => x.id === +id);
  if(!d) return;
  const box = document.createElement('div');
  box.dataset.figId = d.id;
  const img = d.dbKujiImg || d.setImg || '';
  if(img) box.dataset.large = img;
  openLightbox({currentTarget: box});
}
function renderTop10(){
  // Build (figure, value-in-USD, source) triples. Figures with neither an
  // eBay USD nor a Mercari JP price are excluded. eBay wins ties because
  // figureValueUsd() prefers eBay when both are present (current behaviour).
  const ranked = DATA
    .map(d => {
      const {usd, source} = figureValueUsd(d);
      return usd === null ? null : {item: d, usd, source};
    })
    .filter(Boolean)
    .sort((a,b) => b.usd - a.usd)
    .slice(0,10);
  const card = ({item, usd, source}, i) => {
    // Canonical USD → display currency. Mercari-derived values are a yen
    // conversion, flagged with "~"; eBay-backed values are exact.
    const display = (source === 'mercari' ? '~' : '') + formatCurrency(convertFromTo(usd, 'USD', displayCurrency), displayCurrency);
    const st = source === 'ebay' ? item.ebayStats : item.mercariStats;
    const where = source === 'ebay' ? 'eBay' : 'Mercari JP, converted';
    const basis = st ? `${where} · ${st.n} new sale${st.n === 1 ? '' : 's'}${st.low ? ' · low confidence' : ''}` : `${where} · older average`;
    const img = item.dbKujiImg || item.setImg || null;
    return `
    <button type="button" class="t10-card t10-rank-${i+1}${i<3?' t10-podium':''}" data-fig-id="${item.id}" aria-label="Number ${i+1}: ${esc(item.character)}, ${esc(display)}. Open details">
      <span class="t10-rank">${i+1}</span>
      <span class="t10-img">${img ? `<img loading="lazy" decoding="async" src="${esc(img)}" alt="" onerror="this.style.display='none'"/>` : ''}</span>
      <span class="t10-body">
        <span class="t10-name">${item.isGrail?GRAIL_MARK_HTML:''}${esc(item.character)}</span>
        <span class="t10-meta">${esc(item.set)} · ${esc(prizeName(item))}</span>
        <span class="t10-price">${esc(display)}</span>
        <span class="t10-basis">${esc(basis)}</span>
      </span>
    </button>`;
  };
  const list = document.getElementById('top10-list');
  // #1 to #3 live in the tiles above the table (renderTop3Tiles), so the
  // dropdown carries on from #4 instead of repeating them.
  list.innerHTML = `<div class="t10-rest">${ranked.slice(3).map((r, i) => card(r, i + 3)).join('')}</div>`;
}
document.getElementById('top10-list').addEventListener('click', e => {
  const c = e.target.closest('.t10-card');
  if(c) openFigure(c.dataset.figId);
});
document.getElementById('top10-toggle').addEventListener('click',function(){
  const opened = this.classList.toggle('open');
  document.getElementById('top10-body').classList.toggle('visible');
  this.setAttribute('aria-expanded', opened);
});
 
// ── Populate filters ───────────────────────────────────────────────────
function populateFilters(){
  const years = [...new Set(DATA.map(d=>d.year))].sort((a,b)=>a-b);
  const yearSel = document.getElementById('filter-year');
  years.forEach(y=>{const o=document.createElement('option');o.value=y;o.textContent=y;yearSel.appendChild(o);});
 
  const setSel = document.getElementById('filter-set');
  const setNames = [];
  RAW_SETS.forEach(s=>{if(!setNames.includes(s.set))setNames.push(s.set);});
  setNames.forEach(sn=>{const o=document.createElement('option');o.value=sn;o.textContent=sn;setSel.appendChild(o);});
 
  // Saga filter — preserve user-specified order
  const sagaSel = document.getElementById('filter-saga');
  // Only sagas that have at least one figure get an option, so no choice leads to an empty table.
  const _sagasWithFigures = new Set(DATA.map(d => d.saga));
  SAGAS.filter(sg => _sagasWithFigures.has(sg)).forEach(sg=>{const o=document.createElement('option');o.value=sg;o.textContent=sg;sagaSel.appendChild(o);});
 
  // Anime filter
  const animeSel = document.getElementById('filter-anime');
  ANIMES.forEach(an=>{const o=document.createElement('option');o.value=an;o.textContent=an;animeSel.appendChild(o);});
}
 
// Character search: plain text match, except that "Gohan" means Goku's son,
// never Grandpa Gohan (a different character). Typing "grandpa" finds him.
function characterMatches(name, q){
  const n = String(name || '').toLowerCase();
  if(!q || !n.includes(q)) return !q;
  if(q.includes('gohan') && !q.includes('grandpa') && n.includes('grandpa gohan')){
    return n.split('grandpa gohan').join(' ').includes(q);
  }
  return true;
}
// How much a figure trades: confirmed brand-new sales on eBay and Mercari in
// the last 12 months. Used to put the most collected figures first.
function figurePopularity(d){
  const since = Date.now() - 365 * 864e5;
  let n = 0;
  (d.ebayHistory || []).forEach(r => { if(r && r.condition === 'new' && Date.parse(r.date) >= since) n += Math.max(1, Math.min(3, Math.round(+r.qty || 1))); });
  (d.mercariHistory || []).forEach(r => { if(r && Date.parse(r.date) >= since) n++; });
  return n;
}

// ── Characters and forms (character search) ──
// Every figure is sorted into the characters it shows (a duo counts for both)
// and the forms it shows, so the Character box can suggest only what exists,
// with counts. Typing community shorthand (SSJ3, SSB, UI …) works too.
const CHARACTER_DEFS = [
  ['Goku', n => /\bgoku\b|kakarot/.test(n.replace(/goku black|in goku's body/g, ''))],
  ['Goku Black', n => /goku black/.test(n)],
  ['Vegeta', n => /vegeta/.test(n)],
  ['Gohan', n => /gohan|great saiyaman/.test(n.replace(/grandpa gohan/g, ''))],
  ['Grandpa Gohan', n => /grandpa gohan/.test(n)],
  ['Goten', n => /goten(?!ks)/.test(n)],
  ['Trunks', n => /trunks/.test(n)],
  ['Future Trunks', n => /future trunks/.test(n)],
  ['Gotenks', n => /gotenks/.test(n)],
  ['Gogeta', n => /gogeta/.test(n)],
  ['Vegito', n => /vegito/.test(n)],
  ['Piccolo', n => /piccolo/.test(n.replace(/king piccolo/g, ''))],
  ['King Piccolo', n => /king piccolo/.test(n)],
  ['Krillin', n => /krillin/.test(n)],
  ['Bulma', n => /bulma/.test(n)],
  ['Chi-Chi', n => /chi-chi/.test(n)],
  ['Master Roshi', n => /roshi|jackie chun/.test(n)],
  ['Yamcha', n => /yamcha/.test(n)],
  ['Puar', n => /puar/.test(n)],
  ['Oolong', n => /oolong/.test(n)],
  ['Tien', n => /\btien\b/.test(n)],
  ['Chiaotzu', n => /chiaotzu/.test(n)],
  ['Launch', n => /launch/.test(n)],
  ['Yajirobe', n => /yajirobe/.test(n)],
  ['Korin', n => /korin/.test(n)],
  ['Kami', n => /\bkami\b/.test(n)],
  ['Dende', n => /dende/.test(n)],
  ['Mr. Satan', n => /mr\. satan/.test(n)],
  ['Videl', n => /videl/.test(n)],
  ['Pan', n => /\bpan\b/.test(n)],
  ['Ox King', n => /ox king|ox-king/.test(n)],
  ['Emperor Pilaf', n => /pilaf/.test(n)],
  ['Shu', n => /\bshu\b/.test(n)],
  ['Mai', n => /\bmai\b/.test(n)],
  ['Fortuneteller Baba', n => /baba/.test(n)],
  ['Tao Pai Pai', n => /tao pai pai/.test(n)],
  ['General Blue', n => /general blue/.test(n)],
  ['Ninja Murasaki', n => /murasaki/.test(n)],
  ['Android 8', n => /android 8\b/.test(n)],
  ['Upa', n => /\bupa\b/.test(n)],
  ['Turtle', n => /^turtle$/.test(n)],
  ['Shenron', n => /shenron/.test(n.replace(/omega shenron/g, ''))],
  ['Omega Shenron', n => /omega shenron/.test(n)],
  ['Porunga', n => /porunga/.test(n)],
  ['Raditz', n => /raditz/.test(n)],
  ['Nappa', n => /nappa/.test(n)],
  ['Saibaman', n => /saibam/.test(n)],
  ['Bardock', n => /bardock/.test(n)],
  ['Turles', n => /turles/.test(n)],
  ['Frieza', n => /frieza/.test(n)],
  ['King Cold', n => /king cold/.test(n)],
  ['Cooler', n => /cooler/.test(n)],
  ['Captain Ginyu', n => /ginyu/.test(n)],
  ['Recoome', n => /recoome/.test(n)],
  ['Burter', n => /burter/.test(n)],
  ['Jeice', n => /jeice/.test(n)],
  ['Guldo', n => /guldo/.test(n)],
  ['Zarbon', n => /zarbon/.test(n)],
  ['Dodoria', n => /dodoria/.test(n)],
  ['Cui', n => /\bcui\b/.test(n)],
  ['Android 16', n => /android 16/.test(n)],
  ['Android 17', n => /android 17/.test(n)],
  ['Android 18', n => /android 18/.test(n)],
  ['Android 19', n => /android 19/.test(n)],
  ['Android 20', n => /android 20/.test(n)],
  ['Cell', n => /\bcell\b/.test(n)],
  ['Majin Buu', n => /\bbuu\b/.test(n)],
  ['Babidi', n => /babidi/.test(n)],
  ['Dabura', n => /dabura/.test(n)],
  ['Supreme Kai', n => /supreme kai(?! of time)/.test(n)],
  ['Supreme Kai of Time', n => /supreme kai of time/.test(n)],
  ['King Kai', n => /king kai/.test(n)],
  ['Beerus', n => /beerus/.test(n)],
  ['Whis', n => /\bwhis\b/.test(n)],
  ['Jiren', n => /jiren/.test(n)],
  ['Broly', n => /broly/.test(n)],
  ['Janemba', n => /janemba/.test(n)],
  ['Baby', n => /\bbaby\b(?! (goku|trunks))/.test(n)],
  ['Gamma 1 & 2', n => /gamma/.test(n)],
  ['Gomah', n => /gomah/.test(n)],
  ['Glorio', n => /glorio/.test(n)],
  ['Shallot', n => /shallot/.test(n)],
  ['Masked Saiyan', n => /masked saiyan/.test(n)],
  ['Warrior in Black', n => /warrior in black/.test(n)],
  ['Giru', n => /giru/.test(n)],
  ['Tournament Announcer', n => /announcer/.test(n)],
  ['Logo', n => /\blogo\b/.test(n)],
];
// [name, community shorthand, test]
const FORM_DEFS = [
  ['Super Saiyan', 'SSJ', n => /super saiyan(?! ?(2|3|4|god|blue|rose))|super (vegeta|future trunks|goku)\b/.test(n)],
  ['Super Saiyan 2', 'SSJ2', n => /super saiyan 2|saiyan 2 &/.test(n)],
  ['Super Saiyan 3', 'SSJ3', n => /super saiyan 3|2 & 3/.test(n)],
  ['Super Saiyan 4', 'SSJ4', n => /saiyan 4/.test(n)],
  ['Super Saiyan God', 'SSG', n => /super saiyan god/.test(n)],
  ['Super Saiyan Blue', 'SSB', n => /super saiyan blue/.test(n)],
  ['Super Saiyan Rosé', 'Rosé', n => /\brose\b/.test(n)],
  ['Ultra Instinct', 'UI', n => /ultra instinct/.test(n)],
  ['Legendary Super Saiyan', 'LSSJ', n => /legendary super saiyan|broly 9[34]/.test(n)],
  ['Limit Breaker', '', n => /limit breaker/.test(n)],
  ['Full Power', '', n => /full power/.test(n)],
  ['Kaioken', '', n => /kaioken/.test(n)],
  ['Beast', '', n => /\bbeast\b/.test(n)],
  ['Ultimate', '', n => /ultimate gohan|potential unleashed/.test(n)],
  ['Golden', '', n => /\bgolden\b/.test(n)],
  ['Great Ape', 'Oozaru', n => /great ape|oozaru/.test(n)],
  ['Majin', '', n => /majin vegeta/.test(n)],
  ['Xeno', '', n => /\bxeno\b/.test(n)],
  ['Kid', '', n => /\bkid\b|kakarot/.test(n)],
  ['Mini (Daima)', 'Mini', n => /\bmini\b/.test(n)],
];
// Community shorthand → full words, applied to anything typed in the
// Character and Search boxes. Longest first so "ssj3" wins over "ssj".
const FORM_SHORTHAND = [
  [/\b(ssgss|ssb|ssjb|super saiyan god super saiyan)\b/g, 'super saiyan blue'],
  [/\b(ssj4|ss4)\b/g, 'super saiyan 4'], [/\b(ssj3|ss3)\b/g, 'super saiyan 3'], [/\b(ssj2|ss2)\b/g, 'super saiyan 2'],
  [/\b(ssg|ssjg)\b/g, 'super saiyan god'], [/\blssj\b/g, 'legendary super saiyan'],
  [/\b(ssj1|ssj|ss)\b/g, 'super saiyan'], [/\b(mui|ui)\b/g, 'ultra instinct'], [/\boozaru\b/g, 'great ape'],
  [/\brosé\b/g, 'rose'],
];
// Other spellings collectors use (Japanese / European names) → the site's names.
const NAME_ALIASES = [
  [/\b(freeza|freezer)\b/g, 'frieza'], [/\bbills\b/g, 'beerus'], [/\bhercule\b/g, 'mr. satan'],
  [/\bkuririn\b/g, 'krillin'], [/\btenshinhan\b/g, 'tien'], [/\bchaozu\b/g, 'chiaotzu'],
  [/\b(shenlong|shenlon)\b/g, 'shenron'], [/\bboo\b/g, 'buu'], [/\bvegetto\b/g, 'vegito'],
  [/\b(muten roshi|kame[- ]sennin|kamesennin)\b/g, 'master roshi'], [/\bmirai trunks\b/g, 'future trunks'],
  [/\bpiccolo daimao\b/g, 'king piccolo'], [/\blunch\b/g, 'launch'], [/\bkarin\b/g, 'korin'],
  [/(?:\bc-?|#)(1[6-9]|20)\b/g, 'android $1'], [/\bson (goku|gohan|goten)\b/g, '$1'],
];
// Words that pick a series, a kind of prize or a film arc rather than text.
const SEARCH_SERIES = {'db': 'Dragon Ball', 'dbz': 'Dragon Ball Z', 'gt': 'Dragon Ball GT', 'dbgt': 'Dragon Ball GT',
  'dbs': 'Dragon Ball Super', 'daima': 'Dragon Ball Daima', 'dbd': 'Dragon Ball Daima',
  'sdbh': 'Super Dragon Ball Heroes', 'dbh': 'Super Dragon Ball Heroes', 'heroes': 'Super Dragon Ball Heroes'};
const SEARCH_SAGA = {'bog': 'Beerus Saga', 'rof': 'Resurrection F Saga', 'resf': 'Resurrection F Saga'};
function expandShorthand(q){
  let s = String(q || '').toLowerCase().trim();
  FORM_SHORTHAND.forEach(([re, to]) => { s = s.replace(re, to); });
  NAME_ALIASES.forEach(([re, to]) => { s = s.replace(re, to); });
  return s.replace(/\s+/g, ' ');
}
// Order of the Character list: the top 10 of Dragon Ball's official worldwide
// popularity poll (DRAGON BALL THE ONE, results 24 Jan 2026), then every other
// character by how many figures the site has of them.
const CHAR_POPULARITY = ['Goku', 'Vegeta', 'Gohan', 'Piccolo', 'Vegito', 'Trunks', 'Bardock', 'Android 18', 'Cell', 'Frieza'];
function charOrder(a, b){   // a, b: [name, figureCount]
  const ra = CHAR_POPULARITY.indexOf(a[0]), rb = CHAR_POPULARITY.indexOf(b[0]);
  if(ra >= 0 || rb >= 0) return (ra < 0 ? 99 : ra) - (rb < 0 ? 99 : rb);
  return (b[1] - a[1]) || a[0].localeCompare(b[0], undefined, {numeric: true});
}
let _charIndex = null;
function characterIndex(){
  if(_charIndex) return _charIndex;
  const chars = new Map(), forms = new Map(), byId = new Map();
  CHARACTER_DEFS.forEach(([name]) => chars.set(name, new Set()));
  FORM_DEFS.forEach(([name]) => forms.set(name, new Set()));
  DATA.forEach(d => {
    const n = String(d.character || '').toLowerCase();
    const c = CHARACTER_DEFS.filter(([, t]) => t(n)).map(([name]) => name);
    const f = FORM_DEFS.filter(([, , t]) => t(n)).map(([name]) => name);
    c.forEach(x => chars.get(x).add(d.id));
    f.forEach(x => forms.get(x).add(d.id));
    byId.set(d.id, {c, f});
  });
  [...chars.keys()].forEach(k => { if(!chars.get(k).size) chars.delete(k); });
  [...forms.keys()].forEach(k => { if(!forms.get(k).size) forms.delete(k); });
  return (_charIndex = {chars, forms, byId});
}
// What the Character box currently asks for: a character and/or a form picked
// from the list ("Goku", "Super Saiyan 3", "Goku · Super Saiyan 3"), or free
// text (matched against figure names, shorthand expanded).
function parseCharQuery(raw){
  const v = String(raw || '').trim();
  if(!v) return null;
  const idx = characterIndex(), low = v.toLowerCase();
  const findChar = s => [...idx.chars.keys()].find(k => k.toLowerCase() === s);
  const findForm = s => [...idx.forms.keys()].find(k => k.toLowerCase() === s || k.toLowerCase() === expandShorthand(s));
  const parts = low.split(' · ');
  if(parts.length === 2){
    const c = findChar(parts[0]), f = findForm(parts[1]);
    if(c && f) return {char: c, form: f};
  }
  const c = findChar(low) || findChar(expandShorthand(low)); if(c) return {char: c};
  const f = findForm(low); if(f) return {form: f};
  return {text: expandShorthand(v), raw: low};
}
function figureMatchesCharQuery(d, pq){
  if(!pq) return true;
  const idx = characterIndex();
  if(pq.char && !idx.chars.get(pq.char).has(d.id)) return false;
  if(pq.form && !idx.forms.get(pq.form).has(d.id)) return false;
  if(pq.text != null) return characterMatches(d.character, pq.text) || characterMatches(d.character, pq.raw);
  return true;
}

// The main Search box: series words (DBZ, GT …), "LOP"/"Last One", "grail",
// "BoG"/"RoF" become exact filters; everything else is matched as text, with
// shorthand and other spellings spelled out ("ssj4 freeza" → super saiyan 4 frieza).
function parseSearchQuery(raw){
  let q = String(raw || '').toLowerCase().trim().replace(/\s+/g, ' ');
  if(!q) return null;
  const out = {series: [], saga: null, lop: false, grail: false, masterlise: false};
  q = q.replace(/\blast one( prize)?\b/g, ' lop ').replace(/\bres f\b/g, ' resf ').replace(/\bmasterlise\b|\bml\b/g, ' masterlise ');
  const keep = [];
  q.split(' ').filter(Boolean).forEach(w => {
    if(SEARCH_SERIES[w]) out.series.push(w);
    else if(SEARCH_SAGA[w]) out.saga = SEARCH_SAGA[w];
    else if(w === 'lop' || w === 'lo') out.lop = true;
    else if(w === 'grail' || w === 'grails') out.grail = true;
    else if(w === 'masterlise') out.masterlise = true;   // ML / Masterlise: that line only, not Non-Masterlise
    else keep.push(w);
  });
  out.raw = keep.join(' ');
  out.text = expandShorthand(out.raw);
  return out;
}
function figureMatchesSearch(d, sq){
  if(!sq) return true;
  const name = String(d.character || '').toLowerCase() + ' ' + String(d.set || '').toLowerCase();
  for(const w of sq.series){
    // the series itself, or the word in the figure's own name ("Trunks GT")
    if(d.anime !== SEARCH_SERIES[w] && !new RegExp('\\b' + w + '\\b').test(name)) return false;
  }
  if(sq.saga && d.saga !== sq.saga) return false;
  if(sq.lop && !d.isLOP) return false;
  if(sq.grail && !d.isGrail) return false;
  if(sq.masterlise && !(typeof figureLineType === 'function' ? figureLineType(d) === 'masterlise' : d.type === 'masterlise')) return false;
  if(sq.raw){
    const hay = [d.character, d.set, d.prize, prizeName(d), d.saga, d.anime, String(d.year), d.line, (typeof LINE_LABEL !== 'undefined' ? LINE_LABEL[d.type] : d.type)]
      .filter(v => v != null && v !== '').join(' ').toLowerCase();
    if(!hay.includes(sq.raw) && !hay.includes(sq.text)) return false;
  }
  return true;
}
const LINE_LABEL = {'masterlise': 'Masterlise', 'non-masterlise': 'Non-Masterlise', 'smsp': 'SMSP Super Master Stars Piece', '40th': '40th Anniversary'};

// ── Filter & Sort ──────────────────────────────────────────────────────
function getFiltered(){
  const q = document.getElementById('search-input').value.trim().toLowerCase();
  const cq = document.getElementById('character-input').value.trim().toLowerCase();
  const cpq = parseCharQuery(cq);
  const sq = parseSearchQuery(q);
  const yr = document.getElementById('filter-year').value;
  const st = document.getElementById('filter-set').value;
  const tp = document.getElementById('filter-type').value;
  const sg = document.getElementById('filter-saga').value;
  const an = document.getElementById('filter-anime').value;
  // Currency-aware ranges. Inputs are in the user's display currency;
  // we'll convert each row's stored ¥/USD value to the same currency
  // before comparing.
  const minSec = parseFloat(document.getElementById('min-secondary').value)||0;
  const maxSec = parseFloat(document.getElementById('max-secondary').value)||Infinity;
 
  return DATA.filter(d=>{
    // 2.1/2.9 View-mode pre-filter: when on Watchlist or Collection tab,
    // restrict to only members of that Set first. The remaining filters
    // narrow within that subset, so users can search inside their
    // collection or filter their watchlist by year.
    if(viewMode === 'watchlist' && !watchlist.has(d.key)) return false;
    if(viewMode === 'collection' && !collection.has(d.key)) return false;

    // Prize-filter buttons. LOP and Grail toggle independently; when BOTH
    // are active we show the UNION (LOP OR Grail) — a row passes if it is
    // either LOP or grail-flagged. When only one is active we restrict to
    // that subset; when neither is active the filter is a no-op.
    if(lopOnly && grailOnly){
      if(!d.isLOP && !d.isGrail) return false;
    } else if(lopOnly){
      if(!d.isLOP) return false;
    } else if(grailOnly){
      if(!d.isGrail) return false;
    }
    if(yr && d.year!==+yr) return false;
    if(st && d.set!==st) return false;
    if(tp && figureLineType(d)!==tp) return false;
    if(sg && d.saga!==sg) return false;
    if(an && d.anime!==an) return false;
    // Secondary-market range — single, currency-aware.
    // Pick eBay USD when present (canonical), else convert Mercari ¥ to
    // USD via JPY_PER_USD, then convert that USD amount into the user's
    // display currency for comparison against the input range. Rows
    // with neither price are excluded when ANY range bound is set.
    if(minSec>0 || maxSec!==Infinity){
      const usd = (d.ebay != null) ? d.ebay
                : (d.mercari != null) ? yenToUsd(d.mercari)
                : null;
      if(usd == null) return false;
      const inDisp = convertFromTo(usd, 'USD', displayCurrency);
      if(inDisp < minSec || inDisp > maxSec) return false;
    }
    if(cpq && !figureMatchesCharQuery(d, cpq)) return false;
    // Generalised search — matches across set name, prize letter,
    // character, saga, anime, and year so the "Search anything…" placeholder
    // is accurate. d.prize is the full token ("Prize A" / "LOP" / "Collab
    // Prize" / etc.); searching against it as a string lets the user type
    // either "lop" or "prize a" and have it land.
    if(sq && !figureMatchesSearch(d, sq)) return false;   // DBZ, LOP, SSJ3, Freeza … understood
    return true;
  });
}
 
function getSortedGrouped(filtered){
  // Build the set→items map in the order sets first appear in `filtered`,
  // preserving the chronological ordering RAW_SETS was sorted into above.
  // NOTE: this function is only used when no column sort is active
  // (sortCol === null). When the user clicks a column header we go down
  // the flat path via getSortedFlat() so set-header grouping is ignored.
  const setOrder = [];
  const setMap = {};
  filtered.forEach(d=>{
    if(!setMap[d.set]){setMap[d.set]=[];setOrder.push(d.set);}
    setMap[d.set].push(d);
  });
  // Sort capsule: oldest sets first, or sets A–Z (newest first is the data's own order)
  if(setOrderMode === 'oldest') setOrder.reverse();
  else if(setOrderMode === 'az') setOrder.sort((a, b) => a.localeCompare(b, 'en', {sensitivity: 'base'}));
  return {setOrder, setMap};
}
 
// Flat sort used whenever a column header is active. We DECOUPLE entries
// from their set-header parents so the user gets a single sorted list of
// every individual entry across all sets, rather than sets sorted as a
// unit with their children riding along. The set name is still visible
// per-row via the existing "Ichiban Kuji Set" column, so the user keeps
// the set context even though the visual grouping is gone.
// "price" (the Sort capsule) uses the Mercari price, or eBay when a
// figure has no Mercari sales, both in USD.
function _sortVal(d){
  if(sortCol === 'price') return d.mercari != null ? yenToUsd(d.mercari) : (d.ebay != null ? +d.ebay : null);
  return d[sortCol];
}
function getSortedFlat(filtered){
  return [...filtered].sort((a,b)=>{
    let av=_sortVal(a), bv=_sortVal(b);
    if(av==null && bv==null) return 0;
    if(av==null) return 1;          // nulls sort to the end regardless of direction
    if(bv==null) return -1;
    if(typeof av==='string') av=av.toLowerCase(), bv=bv.toLowerCase();
    if(av<bv) return sortDir==='asc'?-1:1;
    if(av>bv) return sortDir==='asc'?1:-1;
    return 0;
  });
}
 
// ── 1.2 Mobile card builder (module-scope so it's reusable) ──────────
// Renders the same per-figure data as a stacked card. Used by the
// mobile breakpoint inside renderTable AND by the set-detail view (2.2).
// When hideSet is true (set-detail mode), the redundant "set name" row
// is dropped since the page header already shows it.
// Small tag under a figure's name giving its official product line (from
// Bandai's Ichiban Kuji prize list) when that differs from the set's own
// label, e.g. THE GIGANT NAME or MASTERLISE PLUS inside a Masterlise set.
// Skipped when the name already says it ("… (Snap Figure)") and for prizes
// Bandai sells without a line name.
// The "Set type" filter works per figure: a prize inside a Masterlise set
// that Bandai sells under another line (THE GIGANT NAME, SOFVICS, KING
// CLUSTAR, BURSTANT, or no line at all) counts as Non-Masterlise.
function figureLineType(d){
  if(!d || d.type !== 'masterlise' || !d.line) return d ? d.type : '';
  return /^Masterlise/i.test(d.line) ? 'masterlise' : 'non-masterlise';
}
function lineTagHtml(d){
  if(!d || !d.line || /no line name/i.test(d.line)) return '';
  const key = d.line.replace(/^The /i, '').split(' ')[0].toLowerCase();
  if(String(d.character || '').toLowerCase().indexOf(key) !== -1) return '';
  return '<span class="line-tag" title="Official product line for this prize">' + esc(d.line) + '</span>';
}
// Phone cards: the five shop/search links sit behind a "Links" button so a
// card is about half as tall. One listener for every card.
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('.fc-more');
  if(!b) return;
  const card = b.closest('.figure-card');
  if(!card) return;
  const open = card.classList.toggle('links-open');
  b.setAttribute('aria-expanded', open ? 'true' : 'false');
  b.textContent = open ? 'Links ▴' : 'Links ▾';
});
function buildFigureCard(d, hideSet){
  const ed = userEdits[d.id]||{};
  const lopClass = d.isLOP?'lop-card':'';
  const typeClass = d.type === 'non-masterlise' ? 'nm-card'
                  : d.type === 'smsp' ? 'smsp-card'
                  : d.type === '40th' ? 'fortieth-card' : '';
  const figImg = d.dbKujiImg || d.setImg || null;
  const thumbHtml = figImg
    ? `<div class="fc-thumb" data-fig-id="${d.id}" data-large="${esc(figImg)}"><img loading="lazy" decoding="async" alt="${esc(d.character)}" src="${esc(figImg)}" onerror="this.onerror=null;this.style.display='none';this.parentNode.classList.add('thumb-empty');"/></div>`
    : `<div class="fc-thumb thumb-empty" data-fig-id="${d.id}"></div>`;

  const mNative = (ed.mercari || d.mercari) || null;
  const mDisp = mNative ? formatCurrency(convertFromTo(+mNative, 'JPY', displayCurrency), displayCurrency) : '—';
  const mTrend = computeTrend(d, 'mercari');
  const eNative = (ed.ebay || d.ebay) || null;
  const eDisp = eNative ? formatCurrency(convertFromTo(+eNative, 'USD', displayCurrency), displayCurrency) : '—';
  const eTrend = computeTrend(d, 'ebay');
  const msrpRaw = ed.bbts || d.bbts || null;
  const msrpDisp = msrpRaw ? formatCurrency(convertFromTo(+msrpRaw, 'USD', displayCurrency), displayCurrency) : '—';

  const watchOn = isWatching(d.id);
  const ownOn = isOwned(d.id);
  const setSlug = SLUG_BY_SET[d.set] || slugifySetName(d.set);
  const setRow = hideSet ? '' :
    `<div class="fc-set"><a href="#/sets/${setSlug}">${esc(d.set)}</a> · ${esc(d.dateStr)}</div>`;

  // Chunk 1: is-grail toggles the corner-stamp on the figure-card thumb.
  const grailClass = d.isGrail ? 'is-grail' : '';
  return `<article class="figure-card ${lopClass} ${typeClass} ${grailClass}" data-id="${d.id}">
    ${thumbHtml}
    <div class="fc-body">
      ${setRow}
      <div class="fc-character">${d.isGrail?GRAIL_MARK_HTML:''}${esc(d.character)}${lineTagHtml(d)}</div>
      <div class="fc-prize ${d.isLOP?'lop':''}">${esc(prizeName(d))} · ${esc(d.saga||'? Saga')}</div>
      <div class="fc-grid">
        <div><div class="k">MSRP</div><div class="v">${msrpDisp}</div></div>
        <div><div class="k">Year</div><div class="v">${d.year}</div></div>
        <div><div class="k">Mercari ${mTrend==='up'?'▲':mTrend==='down'?'▼':''}</div><div class="v ${mTrend==='up'?'up':mTrend==='down'?'down':''}">${mDisp}${salesSparkSvg(d, 'mercari', d.id)}${mNative ? cardStatsNoteHtml(d.mercariStats) : noPriceNoteHtml(d)}</div></div>
        <div><div class="k">eBay ${eTrend==='up'?'▲':eTrend==='down'?'▼':''}</div><div class="v ${eTrend==='up'?'up':eTrend==='down'?'down':''}">${eDisp}${salesSparkSvg(d, 'ebay', d.id)}${eNative ? cardStatsNoteHtml(d.ebayStats) : noPriceNoteHtml(d)}</div></div>
      </div>
      <div class="fc-actions">
        <button class="fc-more" type="button" aria-expanded="false" aria-label="Show shop and search links">Links ▾</button>
        <span class="fc-links">
        <a href="${mfcUrl(d)}" target="_blank" rel="noopener">MFC ↗</a>
        <a href="${ebaySearchUrl(d)}" target="_blank" rel="noopener">eBay ↗</a>
        <a href="${mercariJpSearchUrl(d)}" target="_blank" rel="noopener">Mercari JP ↗</a>
        <a href="${mercariUsaSearchUrl(d)}" target="_blank" rel="noopener">Mercari US ↗</a>
        <a href="${buyeeMercariUrl(d)}" target="_blank" rel="noopener">Buyee ↗</a>
        </span>
        <button class="watch-btn ${watchOn?'is-watching':''}" data-fig-id="${d.id}" type="button" aria-pressed="${watchOn}"><img class="btn-icon" src="img/radar-icon-knob.svg" alt="" onerror="this.style.display='none'"><span class="btn-label">${watchOn?'Watching':'Watch'}</span></button>
        <button class="own-btn ${ownOn?'is-owned':''}" data-fig-id="${d.id}" type="button" aria-pressed="${ownOn}"><img class="btn-icon" src="img/opt/dragonball-128.webp" alt="" onerror="this.style.display='none'"><span class="btn-label">${ownOn?'Owned':'Own'}</span></button>
        ${ownershipExtrasHtml(d.id)}
        <button class="compare-btn ${isComparing(d.id)?'is-comparing':''}" data-fig-id="${d.id}" type="button" aria-pressed="${isComparing(d.id)}">${isComparing(d.id)?'✓ Comparing':'⚖ Compare'}</button>
      </div>
    </div>
  </article>`;
}

// ── Render Table ───────────────────────────────────────────────────────
// ── Set headings show the set's own banner across the whole row ──
// The banner is painted as the heading's background (behind a dark fade on
// the left so the name stays readable), loaded only when the heading comes
// near the screen. SET_STRIP_FOCUS moves the visible band up or down for a
// banner whose best part isn't in the middle (0% = top, 100% = bottom).
// picked by eye for each banner: the band with the figures' faces, not logos or sky
const SET_STRIP_FOCUS = {"BWFC 10th — Tenkaichi Budokai 3 SMSP: Bardock": 15, "BWFC 10th — Tenkaichi Budokai 3 SMSP: Gogeta SSGSS": 15, "BWFC 10th — Tenkaichi Budokai 3 SMSP: SS4 Goku": 15, "BWFC 10th — Tenkaichi Budokai 3 SMSP: Son Goku": 12, "Back to the Film": 29, "Battle of World": 23, "Battle of the Super Saiyan": 22, "Battle on Planet Namek": 18, "Crash! Battle for the Universe": 22, "Dragon Ball ASSEMBLE COLLECTION": 31, "Dragon Ball Daima": 56, "Dragon Ball Daima 2": 24, "Dragon Ball Dragon History": 31, "Dragon Ball Dragon History II": 37, "Dragon Ball Fantastic Adventure": 37, "Dragon Ball Fantastic Adventure 2": 44, "Dragon Ball Fantastic Adventure 3": 18, "Dragon Ball GT": 31, "Dragon Ball Memories": 15, "Dragon Ball Super: Super Hero": 23, "Dragon Ball VS Omnibus": 25, "Dragon Ball vs Omnibus Amazing": 12, "Dragon Ball vs Omnibus Beast": 25, "Dragon Ball vs Omnibus Brave": 25, "Dragon Ball vs Omnibus Cross": 31, "Dragon Ball vs Omnibus Great": 22, "Dragon Ball vs Omnibus Super": 12, "Dragon Ball vs Omnibus Ultimate": 37, "Dragon Ball vs Omnibus Ultra": 15, "Dragon Ball vs Omnibus Z": 19, "Dragon Omnibus: Battle of Gods": 31, "Dragon Omnibus: To the Battlefield": 22, "Dragonball Snap Collection": 25, "Dragonball Snap Collection 2": 25, "Dragonball Snap Collection 3": 18, "Duel to the Future": 22, "EX: Fear of Androids": 15, "EX: Fear!! Frieza Army": 22, "EX: Fierce Fighting!! World Tournament": 18, "EX: Goku Training Edition": 31, "EX: Mystical Adventure": 19, "EX: Showdown! Red Ribbon Army": 25, "EX: Super Decisive Battle of the World": 15, "EX: Temple Above the Clouds": 31, "EX: The Fierce Men of Turtle Hermit School": 28, "EX: Warriors Who Protect the Earth": 15, "Extreme Saiyan": 25, "History of Rivals": 25, "History of Son Goku": 43, "History of the Film": 25, "Ichiban Kuji DRAGON BALL 40th — Part 1": 18, "Ichiban Kuji DRAGON BALL 40th — Part 2": 12, "SMSP — The Gogeta (Broly Movie)": 12, "SMSP — The Son Goku": 25, "SMSP — The Super Saiyan 4 Son Gokou (GT)": 20, "SMSP — The Vegeta": 12, "Saiyajin, Koko ni Kiwamareri": 25, "Spectacle Battle": 31, "Spirit of the Saiyan": 25, "Strong Chains!!": 12, "Super Dragon Ball Heroes": 29, "Super Dragon Ball Heroes Saga": 34, "Super Dragon Ball Heroes: 3rd Mission": 12, "Super Dragon Ball Heroes: 4th Mission": 15, "Super Dragon Ball Heroes: 5th Mission": 35, "The 20th Film": 20, "The Chronicle of Goku": 25, "The Ginyu Force!! Invasion": 22, "The Greatest Saiyan": 23, "Ultimate Variation": 34};
const SET_NO_STRIP = new Set(['Masterlise Outside', 'Dragon Ball Genkidamatsuri']);
function setStripAttr(sn){
  const s = RAW_SETS.find(x => x.set === sn);
  // Sharp 1200px banners from Bandai's set pages (img/opt/set-strips/<slug>.webp);
  // the two mail-order sets have none, so they use their own banner / figure.
  let img = (s && !SET_NO_STRIP.has(sn)) ? 'img/opt/set-strips/' + (SLUG_BY_SET[sn] || slugifySetName(sn)) + '.webp' : (s && s.setImg);
  if(!img){ const d = DATA.find(x => x.set === sn && x.dbKujiImg); img = d ? d.dbKujiImg : ''; }
  if(!img) return '';
  return ' data-strip="' + esc(img) + '" style="--strip-y:' + (SET_STRIP_FOCUS[sn] != null ? SET_STRIP_FOCUS[sn] : 25) + '%"';
}
let _stripIO = null;
function loadSetStrips(root){
  const els = (root || document).querySelectorAll('[data-strip]:not(.strip-on)');
  // The whole banner also shows, uncropped, as a small framed card on the
  // right of the heading (only for real set banners, not the stand-ins).
  const show = el => {
    el.style.setProperty('--strip', 'url("' + el.dataset.strip + '")'); el.classList.add('strip-on');
    const card = el.querySelector('.sh-card');
    if(card && el.dataset.strip.indexOf('set-strips/') >= 0) card.src = el.dataset.strip;
  };
  if(!('IntersectionObserver' in window)){ els.forEach(show); return; }
  if(!_stripIO) _stripIO = new IntersectionObserver(es => es.forEach(e => { if(e.isIntersecting){ show(e.target); _stripIO.unobserve(e.target); } }), {rootMargin: '600px 0px'});
  els.forEach(el => _stripIO.observe(el));
}
// "Showing 408 figures across 71 sets", or "Showing 60 of 408 figures" once
// something narrows the list.
function figureCountText(n, sets){
  const narrowed = anyFilterOn() || viewMode === 'watchlist' || viewMode === 'collection';
  return narrowed
    ? `Showing ${n} of ${DATA.length} figures`
    : `Showing ${n} figure${n!==1?'s':''} across ${sets} set${sets!==1?'s':''}`;
}
function sortLabel(){
  if(sortCol === 'price') return sortDir === 'desc' ? 'highest price first' : 'lowest price first';
  return 'sorted by ' + sortCol + ' (' + sortDir + ')';
}
const PHONE_VIEW = window.matchMedia('(max-width:900px)');
if(PHONE_VIEW.addEventListener) PHONE_VIEW.addEventListener('change', () => renderTable());
function renderTable(){
  // Grouped under set headings, rows don't repeat the set: the column shows saga and series.
  const setTh = document.querySelector('#main-table thead th:nth-child(2)');
  if(setTh) setTh.textContent = sortCol === null ? 'Saga' : 'Ichiban Kuji Set';
  const filtered = getFiltered();
  renderSagaCard();
  updateScouterBtnPower();
  const tbody = document.getElementById('tableBody');
  const noRes = document.getElementById('no-results');
  const info = document.getElementById('result-info');

  if(filtered.length===0){
    tbody.innerHTML='';
    // Pick the right empty-state messaging. If the user is on Wishlist or
    // Collection AND has actually flagged nothing yet, show the inviting
    // "Start your collection" card; otherwise (active filters returning
    // nothing, set-detail with no match) show the "no figures match"
    // copy. All three empty states share the same Trunks art.
    if(viewMode === 'watchlist' && watchlist.size === 0){
      noRes.innerHTML = `<div class="empty-state-card">
        <img src="${Math.random() < 0.5 ? 'img/empty-wishlist-shenron.jpg' : 'img/art-bulma-goku-drive.jpg'}" alt=""/>
        <div class="empty-state-text">
          <h2>Start your wishlist</h2>
          <p>Tap the <img class="copy-icon" src="img/radar-icon-knob.svg" alt="Wishlist"/> on any figure to track it here. Once you mark one, it'll show up so you can see what you're chasing at a glance.</p>
        </div>
      </div>`;
    } else if(viewMode === 'collection' && collection.size === 0){
      noRes.innerHTML = `<div class="empty-state-card">
        <img src="${Math.random() < 0.5 ? 'img/empty-collection-capsules.jpg' : 'img/art-goku-gaming.jpg'}" alt=""/>
        <div class="empty-state-text">
          <h2>Start your collection</h2>
          <p>Tap the <img class="copy-icon" src="img/opt/dragonball-128.webp" alt="Collection"/> on any figure in the table to mark it as owned. Your set-by-set progress shows up in the Collection Progress radar above.</p>
        </div>
      </div>`;
    } else {
      // "Scouter recalibrating" — random pick between the two anime
      // repair stills so a hot-filtered session shows variety across
      // re-empty events. The narrative fit: the user's filters returned
      // nothing → the scouter is busy being recalibrated.
      const repairPool = ['img/empty-search-radar.jpg', 'img/empty-search-radar.jpg', 'img/scouter-repair-1.jpg', 'img/scouter-repair-2.jpg', 'img/art-tori-world-map.jpg', 'img/art-tori-world-map.jpg'];
      const repairArt = repairPool[Math.floor(Math.random() * repairPool.length)];
      const onMap = /world-map/.test(repairArt);   // Toriyama's map of the Dragon Ball world
      noRes.innerHTML = `<div class="empty-state-card">
        <img src="${repairArt}" alt=""/>
        <div class="empty-state-text">
          <h2>${onMap ? 'Not found anywhere on the map' : 'Scouter recalibrating…'}</h2>
          <p>${onMap ? 'We searched the whole Dragon Ball world.' : 'No targets locked in this configuration.'} Widen your saga, year, or set filter, or use Clear filters to start over.</p>
        </div>
      </div>`;
    }
    noRes.style.display='block';
    info.textContent='';
    updateClearLink();
    writeUrlState();
    return;
  }
  noRes.style.display='none';
 
  // Builds one <tr class="data-row"> string for a single DATA item.
  // Pulled out so both rendering modes (grouped + flat-sorted) can share
  // the exact same row markup. References d.set / d.dateStr / d.type
  // directly — every item already carries those — so the row stays
  // self-contained when the parent set-header isn't being drawn.
  function buildDataRow(d){
    const sn = d.set;
    const dateStr = d.dateStr;
    const ed = userEdits[d.id]||{};
    const lopClass = d.isLOP?'lop-row':'';
    const grailClass = d.isGrail?'grail-row':'';
    const prizeClass = d.isLOP?'prize-lop':d.prize.startsWith('Collab')?'prize-collab':'prize-normal';
    // Set-name HTML — bare text. Grail figures are signalled by the 💎
    // prefix on the prize letter (see col-prize cell below); no colour
    // scheme is applied to grail rows beyond that.
    const setNameHtml = esc(sn);
 
    // Image: prefer prize-specific dbKujiImg, fall back to set-level setImg,
    // then a clean empty placeholder. No letter fallback; no MFC fallback.
    const figImg = d.dbKujiImg || d.setImg || null;
    let thumbHtml;
    if(figImg){
      thumbHtml = `<div class="thumb-box" data-fig-id="${d.id}" data-large="${esc(figImg)}">
        <img loading="lazy" decoding="async" alt="${esc(d.character)}" src="${esc(figImg)}"
             onerror="this.onerror=null;this.style.display='none';this.parentNode.classList.add('thumb-empty');this.parentNode.removeAttribute('data-large');"/>
      </div>`;
    } else {
      thumbHtml = `<div class="thumb-box thumb-empty" data-fig-id="${d.id}"></div>`;
    }
 
    // MFC link
    const mfcClass = d.mfcId ? 'mfc-direct' : '';
    const mfcLabel = d.mfcId ? 'MFC ↗' : 'Search ↗';
    const mfcHref = mfcUrl(d);
 
    // MSRP column — link if a product page is on file, plain text if
    // MSRP only, empty click-to-enter cell if no price is on file.
    let bbtsCell;
    const userBbts = ed.bbts;
    const bbtsValRaw = userBbts || d.bbts || '';
    // MSRP values are stored in USD, but we render them in the
    // user's selected display currency (same conversion path used by
    // Mercari and eBay above) so the column matches the currency
    // picker at the top of the page.
    if(bbtsValRaw){
      const bbtsConverted = convertFromTo(+bbtsValRaw, 'USD', displayCurrency);
      const bbtsFormatted = esc(formatCurrency(bbtsConverted, displayCurrency));
      if(d.bbtsLink){
        bbtsCell = `<a class="bbts-link" href="${esc(d.bbtsLink)}" target="_blank" rel="noopener">${bbtsFormatted}</a>`;
      } else {
        bbtsCell = `<span class="bbts-plain price-display ${userBbts?'has-value':''}" data-id="${d.id}" data-field="bbts">${bbtsFormatted}</span>`;
      }
    } else {
      bbtsCell = `<span class="bbts-empty price-display" data-id="${d.id}" data-field="bbts"></span>`;
    }
 

    // Mercari JP — directional arrow + avg price + per-site refresh timestamp.
    // 2.6: The avg is converted to displayCurrency on render. The on-row
    // value is formatted in the user's chosen currency; the native ¥
    // amount is kept in a <small> footnote so the source-of-truth never
    // disappears. When displayCurrency === 'JPY' the converted value
    // matches the native one, so we suppress the redundant footnote.
    const mercariValRaw = ed.mercari || d.mercari || '';
    const mercariNative = mercariValRaw ? Number(mercariValRaw) : null;
    const mercariConverted = mercariNative != null
      ? convertFromTo(mercariNative, 'JPY', displayCurrency) : null;
    const mercariTrend = computeTrend(d, 'mercari');
    const mercariArrow = trendArrowHtml(d, 'mercari');
    const mercariColorClass = mercariTrend === 'up' ? 'price-text-up'
                            : mercariTrend === 'down' ? 'price-text-down'
                            : 'price-text-neutral';
    const mercariPlaceholder = '—';
    const mercariDisplay = mercariConverted != null
      ? `<span class="price-display has-value ${mercariColorClass}" data-id="${d.id}" data-field="mercari">${esc(formatCurrency(mercariConverted, displayCurrency))}</span>`
      : `<span class="price-display placeholder" data-id="${d.id}" data-field="mercari">${esc(mercariPlaceholder)}</span>`;
    const mercariNativeNote = mercariNative != null && displayCurrency !== 'JPY'
      ? `<span class="price-avg-note" style="opacity:.7">≈ ¥${mercariNative.toLocaleString()}</span>` : '';
    const mercariSearchBtn = `<a class="price-search-btn" title="Search Mercari Japan (sold listings)" href="${mercariJpSearchUrl(d)}" target="_blank" rel="noopener" aria-label="Search Mercari Japan for ${esc(d.character)}">🔍</a>`;
    const mercariCell = mercariConverted != null
      ? `<span class="price-main">${mercariArrow}${mercariDisplay}${mercariSearchBtn}</span>${salesSparkSvg(d, 'mercari', d.id)}${d.mercariStats ? mercariStatsNoteHtml(d, mercariNative != null && displayCurrency !== 'JPY' ? '≈ ¥' + mercariNative.toLocaleString() : '') : mercariStatsNoteHtml(d) + mercariNativeNote}`
      : `<span class="price-main">${mercariDisplay}${mercariSearchBtn}</span>${noPriceNoteHtml(d)}`;

    // eBay — directional arrow + avg price + 🔍 search button + per-site refresh timestamp.
    // 2.6: same currency-conversion treatment as Mercari above.
    const ebayValRaw = ed.ebay || d.ebay || '';
    const ebayNative = ebayValRaw ? Number(ebayValRaw) : null;
    const ebayConverted = ebayNative != null
      ? convertFromTo(ebayNative, 'USD', displayCurrency) : null;
    const ebayTrend = computeTrend(d, 'ebay');
    const ebayArrow = trendArrowHtml(d, 'ebay');
    const ebayColorClass = ebayTrend === 'up' ? 'price-text-up'
                         : ebayTrend === 'down' ? 'price-text-down'
                         : 'price-text-neutral';
    const ebayPlaceholder = '—';
    const ebayDisplay = ebayConverted != null
      ? `<span class="price-display has-value ${ebayColorClass}" data-id="${d.id}" data-field="ebay">${esc(formatCurrency(ebayConverted, displayCurrency))}</span>`
      : `<span class="price-display placeholder" data-id="${d.id}" data-field="ebay">${esc(ebayPlaceholder)}</span>`;
    const ebayNativeNote = ebayNative != null && displayCurrency !== 'USD'
      ? `<span class="price-avg-note" style="opacity:.7">≈ $${ebayNative.toLocaleString()}</span>` : '';
    // Chunk 2: sales sparkline. salesSparkSvg() returns '' when
    // there are fewer than 2 in-window points so rows with no history
    // don't sprout an empty box.
    const ebayCell = ebayConverted == null
      ? `<span class="price-main">${ebayDisplay}<a class="price-search-btn" title="Search eBay (sold + completed listings)" href="${ebaySearchUrl(d)}" target="_blank" rel="noopener" aria-label="Search eBay for ${esc(d.character)}">🔍</a></span>${noPriceNoteHtml(d)}`
      : `<span class="price-main">${ebayArrow}${ebayDisplay}<a class="price-search-btn" title="Search eBay (sold + completed listings)" href="${ebaySearchUrl(d)}" target="_blank" rel="noopener" aria-label="Search eBay for ${esc(d.character)}">🔍</a></span>${salesSparkSvg(d, 'ebay', d.id)}${d.ebayStats ? ebayStatsNoteHtml(d, ebayNative != null && displayCurrency !== 'USD' ? '≈ $' + ebayNative.toLocaleString() : '') : ebayStatsNoteHtml(d) + ebayNativeNote}`;

    // 2.1/2.9 actions cell — star + own toggle. Pressing either one
    // updates the in-memory Set, persists to localStorage, and re-renders
    // counts. We don't re-render the whole table on toggle (would lose
    // scroll position); we just update the button visuals.
    const watchOn = isWatching(d.id);
    const ownOn = isOwned(d.id);
    const cmpOn = isComparing(d.id);
    const actionsCell = `<td class="col-actions">
      <button class="fig-action-btn watch-btn ${watchOn?'is-watching':''}" data-fig-id="${d.id}" type="button"
              aria-pressed="${watchOn}" title="${watchOn?'Remove from watchlist':'Add to watchlist'}"><img class="btn-icon" src="img/radar-icon-knob.svg" alt="" onerror="this.style.display='none'"></button>
      <button class="fig-action-btn own-btn ${ownOn?'is-owned':''}" data-fig-id="${d.id}" type="button"
              aria-pressed="${ownOn}" title="${ownOn?'Remove from collection':'Mark as owned'}"><img class="btn-icon" src="img/opt/dragonball-128.webp" alt="" onerror="this.style.display='none'"></button>
      ${ownershipExtrasHtml(d.id)}
      <button class="compare-btn cmp-pill ${cmpOn?'is-comparing':''}" data-fig-id="${d.id}" type="button"
              aria-pressed="${cmpOn}" title="${cmpOn?'Remove from compare':'Add to compare (up to 4 figures)'}">${cmpOn?'✓ Comparing':'⚖ Compare'}</button>
    </td>`;
 
    // Saga / Anime tags (with uncertain marker)
    const sagaTag = d.saga
      ? `<span class="saga-tag${d.sagaUncertain?' uncertain':''}">${d.sagaUncertain?'? ':''}${esc(d.saga)}</span>`
      : `<span class="saga-tag uncertain">? Saga</span>`;
    const animeTag = d.anime
      ? `<span class="anime-tag${d.animeUncertain?' uncertain':''}">· ${d.animeUncertain?'? ':''}${esc(d.anime)}</span>`
      : `<span class="anime-tag uncertain">· ? Anime</span>`;
 
    // Per-row set-type tag removed at user request — the set-header above
    // each group already shows the type via its coloured badge, the
    // left-border colour, and the title colour, so the inline per-row
    // tag duplicated information that was already obvious. The block
    // below stays in place as a no-op so the existing template literal
    // string interpolation (`${typeTag}`) keeps working without churn.
    const typeTag = '';
 
    // 2.2 — Set name links to its detail page (#/sets/:slug).
    const setSlug = SLUG_BY_SET[sn] || slugifySetName(sn);
    const setLinkedHtml = `<a class="set-detail-link" href="#/sets/${setSlug}" style="color:inherit;text-decoration:none;border-bottom:1px dotted #444">${setNameHtml}</a>`;

    return `<tr class="data-row ${lopClass} ${grailClass}" data-id="${d.id}">
      <td class="col-thumb">${thumbHtml}</td>
      <td class="col-set">${sortCol === null ? '' : setLinkedHtml + ' <span style="color:#444;font-size:10px">(' + esc(dateStr) + ')</span>'}${typeTag}
        <div class="col-meta-line">${sagaTag}${animeTag}</div>
      </td>
      <td class="col-prize"><span class="${prizeClass}">${d.isGrail?GRAIL_MARK_HTML:''}${esc(prizeName(d))}</span></td>
      <td class="col-char">${esc(d.character)}${lineTagHtml(d)}</td>
      <td class="col-mfc"><a class="${mfcClass}" href="${mfcHref}" target="_blank" rel="noopener">${mfcLabel}</a></td>
      <td class="col-edit" style="text-align:right">${bbtsCell}</td>
      <td class="col-price-cell">${mercariCell}</td>
      <td class="col-price-cell">${ebayCell}</td>
      ${actionsCell}
    </tr>`;
  }

  // buildFigureCard() is defined at module scope below so it can also be
  // used by renderMobileCards() and renderSetDetail(); see further down.

  const rows = [];
 
  if(sortCol){
    // ── Flat-sorted view ──────────────────────────────────────────────
    // A column header is active. We deliberately IGNORE set-header
    // grouping and emit one sorted list of every individual entry
    // across all sets. Set-header rows are skipped entirely; each row's
    // existing "Ichiban Kuji Set" column still tells the user which set
    // it belongs to. Clicking the column header to clear the sort (or
    // hitting Reset) returns sortCol to null and falls through to the
    // grouped branch below, restoring the original nested layout.
    const sortedFlat = getSortedFlat(filtered);
    const totalSets = new Set(sortedFlat.map(d=>d.set)).size;
    info.textContent=figureCountText(sortedFlat.length, totalSets) + ' · ' + sortLabel();
    sortedFlat.forEach(d=>rows.push(buildDataRow(d)));
  } else {
    // ── Default grouped view ─────────────────────────────────────────
    // No column sort active — render with set-headers and entries
    // nested under their parent set, in the chronological set order
    // from RAW_SETS. This is the original/default behaviour.
    const {setOrder, setMap} = getSortedGrouped(filtered);
    const totalSets = setOrder.length;
    info.textContent=figureCountText(filtered.length, totalSets)
      + (setOrderMode === 'oldest' ? ' · oldest sets first' : setOrderMode === 'az' ? ' · sets A–Z' : '');
 
    setOrder.forEach(sn=>{
      const items = setMap[sn];
      const dateStr = items[0].dateStr;
      const setType = items[0].type;
      const badgeMap = {
        'masterlise':{cls:'badge-masterlise', label:'Masterlise', headerCls:''},
        'non-masterlise':{cls:'badge-nonmasterlise', label:'Non-Masterlise', headerCls:'nm-row'},
        'smsp':{cls:'badge-smsp', label:'SMSP', headerCls:'smsp-row'},
        '40th':{cls:'badge-fortieth', label:'40th Anniversary', headerCls:'fortieth-row'},
      };
      const bd = badgeMap[setType] || badgeMap['masterlise'];
      const setSlug = SLUG_BY_SET[sn] || slugifySetName(sn);
      // The .sh-name class on the <a> means the existing per-type colour
      // rules in the stylesheet ("tr.set-header.nm-row .sh-name", etc)
      // apply to it normally. We do NOT add an inline style here — that
      // would beat the class selector and force the link grey/blue.
      const isCollapsed = collapsedSets.has(sn);
      const collapsedClass = isCollapsed ? ' collapsed' : '';
      const dataSetAttr = ` data-set-name="${esc(sn)}"`;
      rows.push(`<tr class="set-header ${bd.headerCls}${collapsedClass}${isUnreleased(items[0]) ? ' is-soon' : ''}"${dataSetAttr}><td colspan="9"${setStripAttr(sn)}><div class="sh-row">
        <span class="sh-name">${esc(sn)}</span>
        ${setType === 'masterlise' ? '' : `<span class="set-badge ${bd.cls}">${bd.label}</span>`}
        ${isUnreleased(items[0]) ? '<span class="sh-soon">Next time…</span>' : ''}
        <span class="sh-meta">${setDateHtml(sn, dateStr)} &nbsp;·&nbsp; ${items.length} prize${items.length!==1?'s':''}</span>
        <span class="set-balls-slot">${setBallsHtml(sn)}</span>
        <span class="set-own-slot">${ownAllBtnHtml(sn)}</span>
        <img class="sh-card" alt="" aria-hidden="true" decoding="async">
        <button type="button" class="set-collapse-btn" data-set-collapse="${esc(sn)}" aria-label="${isCollapsed?'Expand':'Collapse'} ${esc(sn)}" title="${isCollapsed?'Expand':'Collapse'} this set">${isCollapsed?'▸':'▾'}</button>
      </div></td></tr>`);

      // Stamp each data row with the set name so the collapse handler
      // can target them; pre-hide if this set is collapsed.
      const hiddenAttr = isCollapsed ? ' style="display:none"' : '';
      const dataRowHtml = items.map(d => {
        const row = buildDataRow(d);
        return row.replace(/^<tr/, '<tr data-set-name="' + esc(sn) + '"' + hiddenAttr);
      });
      rows.push(...dataRowHtml);
    });
  }

  // Speed (2026-12-01): only the view on screen is built. Phones and tablets (900px and
  // below) show the card list, computers the table; building both meant
  // ~3,000 picture slots on every filter change. Crossing 900px re-renders (2026-12-02: was 700px).
  const onPhone = PHONE_VIEW.matches;
  tbody.innerHTML = onPhone ? '' : rows.join('');
  if(!onPhone) loadSetStrips(tbody);

  // ── 1.2 Mobile card list — same data, stacked card layout ─────────
  // Renders all rows from `filtered` (ignoring set-header grouping; the
  // mobile list inserts a single card-set-header per group instead of a
  // colspan row). Visible only at <700px via CSS.
  renderMobileCards(filtered);
  updateClearLink();
  const sortSel = document.getElementById('sort-select');
  // keep the Sort capsule in step with the column headings ("By column" when a heading sorts)
  if(sortSel){ const v = sortCol ? sortCol + '|' + sortDir : (setOrderMode === 'newest' ? '' : 'set|' + setOrderMode); sortSel.value = [...sortSel.options].some(o => o.value === v && !o.hidden) ? v : '_col'; }

  // Lightbox listeners
  tbody.querySelectorAll('.thumb-box').forEach(el=>{
    el.addEventListener('click', openLightbox);
  });
  // 2.1/2.9 Star + own listeners (delegated below would be cleaner but
  // we have <500 rows worst-case so per-row binding is fine).
  bindCardActions(tbody);

  // 1.3 Round-trip filter state to URL.
  writeUrlState();
}

// ── 1.2 Mobile card renderer ──────────────────────────────────────────
function renderMobileCards(filtered){
  const list = document.getElementById('card-list');
  if(!list) return;
  if(!PHONE_VIEW.matches){ list.innerHTML = ''; return; }   // computers use the table
  if(!filtered || filtered.length === 0){
    list.innerHTML = '<p style="padding:24px;color:var(--grey);text-align:center">No figures match your filters.</p>';
    return;
  }
  // Sorted (phone Sort capsule or a column sort): one flat list, each card
  // naming its set.
  if(sortCol){
    list.innerHTML = getSortedFlat(filtered).map(d => buildFigureCard(d, false)).join('');
    bindCardActions(list);
    return;
  }
  // Group by set, in the same order as the table view.
  const {setOrder, setMap} = getSortedGrouped(filtered);
  const html = setOrder.map(sn => {
    const items = setMap[sn];
    const setType = items[0].type;
    const headerCls = setType==='non-masterlise'?'nm-header'
                    : setType==='smsp'?'smsp-header'
                    : setType==='40th'?'fortieth-header'
                    : '';
    const setSlug = SLUG_BY_SET[sn] || slugifySetName(sn);
    const isCollapsed = collapsedSets.has(sn);
    const collapsedClass = isCollapsed ? ' collapsed' : '';
    // Each figure card gets data-set-name so the collapse handler can
    // target it; pre-hide if this set starts collapsed.
    const hiddenAttr = isCollapsed ? ' style="display:none"' : '';
    const figureCards = items.map(d => {
      const html = buildFigureCard(d, false);
      return html.replace(/^<article/, '<article data-set-name="' + esc(sn) + '"' + hiddenAttr);
    }).join('');
    return `
      <div class="card-set-header ${headerCls}${collapsedClass}${isUnreleased(items[0]) ? ' is-soon' : ''}" data-set-name="${esc(sn)}"${setStripAttr(sn)}>
        <h3>${esc(sn)}</h3>
        <div class="csh-meta">${setDateHtml(sn, items[0].dateStr)} · ${items.length} prize${items.length!==1?'s':''}${isUnreleased(items[0]) ? ' <span class="sh-soon">Next time…</span>' : ''}</div>
        <div class="set-balls-slot">${setBallsHtml(sn)}</div>
        <div class="set-own-slot">${ownAllBtnHtml(sn)}</div>
        <img class="sh-card" alt="" aria-hidden="true" decoding="async">
        <button type="button" class="set-collapse-btn card-set-collapse-btn" data-set-collapse="${esc(sn)}" aria-label="${isCollapsed?'Expand':'Collapse'} ${esc(sn)}" title="${isCollapsed?'Expand':'Collapse'} this set">${isCollapsed?'▸':'▾'}</button>
      </div>
      ${figureCards}
    `;
  }).join('');
  list.innerHTML = html;
  loadSetStrips(list);
  bindCardActions(list);
}

// ── 2.1/2.9 Bind watch/own buttons inside any container ──────────────
function bindCardActions(root){
  if(!root) return;
  root.querySelectorAll('.watch-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const id = +btn.dataset.figId;
      toggleWatch(id);
      const watching = isWatching(id);
      btn.classList.toggle('is-watching', watching);
      btn.setAttribute('aria-pressed', watching);
      // V2: buttons contain an <img class="btn-icon"> + <span class="btn-label">.
      // Only update the label span so the icon stays in place. Icon-only
      // table buttons have no label — they rely on the class for state.
      const lbl = btn.querySelector('.btn-label');
      if(lbl) lbl.textContent = watching ? 'Watching' : 'Watch';
      btn.title = watching ? 'Remove from watchlist' : 'Add to watchlist';
      // If the user is currently looking AT their watchlist tab and they
      // unstar a figure, re-render so it disappears from the view.
      if(viewMode === 'watchlist' && !watching) renderTable();
    });
  });
  root.querySelectorAll('.own-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const id = +btn.dataset.figId;
      toggleOwn(id);
      const owned = isOwned(id);
      btn.classList.toggle('is-owned', owned);
      btn.setAttribute('aria-pressed', owned);
      const lbl = btn.querySelector('.btn-label');
      if(lbl) lbl.textContent = owned ? 'Owned' : 'Own';
      btn.title = owned ? 'Remove from collection' : 'Mark as owned';
      refreshOwnExtras(id);
      if(viewMode === 'collection' && !owned) renderTable();
    });
  });
  // Mobile-card image lightbox (table thumbs are wired separately above).
  root.querySelectorAll('.fc-thumb').forEach(el => {
    if(el.classList.contains('thumb-empty')) return;
    el.addEventListener('click', openLightbox);
  });
}
 
 
// ── 1.6 Lightbox / detail dialog ──────────────────────────────────────
// Now an aria-modal=true dialog with backdrop-click + ESC dismissal,
// basic focus-trap (Tab cycles through visible buttons), and richer
// per-figure content inside the modal: MSRP, Mercari ¥, eBay $ in the
// user's display currency, plus deep-links to MFC, eBay search, Mercari search, and watch/own toggles.
let _lastFocusBeforeLightbox = null;
let _lightboxFigureId = null;

function openLightbox(e){
  const box = e.currentTarget;
  if(box.classList.contains('thumb-empty')) return;
  const id = +box.dataset.figId;
  if(isNaN(id)) return;
  const d = DATA.find(x => x.id === id);
  if(!d) return;
  _lightboxFigureId = id;
  _lastFocusBeforeLightbox = document.activeElement;

  const lb = document.getElementById('lightbox');
  const img = document.getElementById('lightbox-img');
  const cap = document.getElementById('lightbox-caption');
  const sub = document.getElementById('lightbox-sub');
  const stats = document.getElementById('lightbox-stats');
  const actions = document.getElementById('lightbox-actions');

  const largeUrl = box.dataset.large || null;
  if(!largeUrl){
    img.style.display = 'none';
    img.src = '';
    img.alt = '';
  } else {
    img.style.display = 'block';
    img.src = largeUrl;
    img.alt = d.character;
  }
  cap.textContent = d.character;
  const setSlug = SLUG_BY_SET[d.set] || slugifySetName(d.set);
  sub.innerHTML = `<a href="#/sets/${setSlug}" style="color:var(--orange);text-decoration:none">${esc(d.set)}</a> · <strong>${d.isGrail?GRAIL_MARK_HTML:''}${esc(prizeName(d))}</strong> · ${esc(d.dateStr)}<br><em style="color:#888">${esc(d.saga||'? Saga')} · ${esc(d.anime||'? Anime')}${d.line && !/no line name/i.test(d.line) ? ' · ' + esc(d.line) : ''}</em>`;

  // Stat tiles
  const ed = userEdits[id] || {};
  const mNative = ed.mercari || d.mercari || null;
  const eNative = ed.ebay || d.ebay || null;
  const msrp    = ed.bbts || d.bbts || null;
  const mDisp = mNative ? formatCurrency(convertFromTo(+mNative, 'JPY', displayCurrency), displayCurrency) : '—';
  const eDisp = eNative ? formatCurrency(convertFromTo(+eNative, 'USD', displayCurrency), displayCurrency) : '—';
  const msrpDisp = msrp ? formatCurrency(convertFromTo(+msrp, 'USD', displayCurrency), displayCurrency) : '—';
  stats.dataset.figId = id;
  stats.innerHTML = `
    <div class="lightbox-stat"><div class="ls-label">MSRP</div><div class="ls-value">${msrpDisp}</div></div>
    <div class="lightbox-stat"><div class="ls-label">Mercari JP</div><div class="ls-value">${mDisp}</div></div>
    <div class="lightbox-stat"><div class="ls-label">eBay</div><div class="ls-value">${eDisp}</div></div>
    <div class="lightbox-stat" title="${esc(figureHeightTitle(d))}"><div class="ls-label">Height</div><div class="ls-value">${esc(figureHeightText(d, true))}</div></div>
  `;

  renderLightboxChart(id, d);

  const watchOn = isWatching(id);
  const ownOn = isOwned(id);
  const cmpOn = isComparing(id);
  actions.innerHTML = `
    <a href="${mfcUrl(d)}" target="_blank" rel="noopener">MFC ↗</a>
    <a href="${ebaySearchUrl(d)}" target="_blank" rel="noopener">eBay Sold ↗</a>
    <a href="${mercariJpSearchUrl(d)}" target="_blank" rel="noopener">Mercari JP ↗</a>
    <button type="button" class="lb-watch ${watchOn?'is-on':''}" data-fig-id="${id}"><img class="btn-icon" src="img/radar-icon-knob.svg" alt="" onerror="this.style.display='none'"><span class="btn-label">${watchOn?'Watching':'Watch'}</span></button>
    <button type="button" class="lb-own ${ownOn?'is-on':''}" data-fig-id="${id}"><img class="btn-icon" src="img/opt/dragonball-128.webp" alt="" onerror="this.style.display='none'"><span class="btn-label">${ownOn?'Owned':'Own'}</span></button>
    ${ownershipExtrasHtml(id)}
    <button type="button" class="lb-compare compare-btn ${cmpOn?'is-comparing':''}" data-fig-id="${id}" aria-pressed="${cmpOn}">${cmpOn?'✓ Comparing':'⚖ Compare'}</button>
    <button type="button" class="lb-link" title="Copy a link that opens this figure">🔗 Share link</button>
  `;
  actions.querySelector('.lb-link').addEventListener('click', async ev => {
    const b = ev.currentTarget, url = figureLink(d);
    const touch = window.matchMedia('(pointer:coarse)').matches;
    if(touch && navigator.share){ try{ await navigator.share({title: d.character + ' · ' + d.set, url}); }catch(e){} return; }
    try{ await navigator.clipboard.writeText(url); b.textContent = '✓ Link copied'; }
    catch(e){ prompt('Copy this link:', url); }
    setTimeout(() => { b.textContent = '🔗 Share link'; }, 1800);
  });
  actions.querySelectorAll('.lb-watch').forEach(btn => btn.addEventListener('click', () => {
    toggleWatch(id);
    const on = isWatching(id);
    btn.classList.toggle('is-on', on);
    const lbl = btn.querySelector('.btn-label');
    if(lbl) lbl.textContent = on ? 'Watching' : 'Watch';
    // Refresh matching buttons in the table/cards. Icon-only table
    // buttons (.fig-action-btn) have no .btn-label and are state-driven
    // by class alone.
    document.querySelectorAll(`.watch-btn[data-fig-id="${id}"]`).forEach(b=>{
      b.classList.toggle('is-watching', on);
      b.setAttribute('aria-pressed', on);
      const l = b.querySelector('.btn-label');
      if(l) l.textContent = on ? 'Watching' : 'Watch';
    });
  }));
  actions.querySelectorAll('.lb-own').forEach(btn => btn.addEventListener('click', () => {
    toggleOwn(id);
    const on = isOwned(id);
    btn.classList.toggle('is-on', on);
    const lbl = btn.querySelector('.btn-label');
    if(lbl) lbl.textContent = on ? 'Owned' : 'Own';
    document.querySelectorAll(`.own-btn[data-fig-id="${id}"]`).forEach(b=>{
      b.classList.toggle('is-owned', on);
      b.setAttribute('aria-pressed', on);
      const l = b.querySelector('.btn-label');
      if(l) l.textContent = on ? 'Owned' : 'Own';
    });
    refreshOwnExtras(id);
  }));
  // Lightbox compare button — toggleCompare() already calls
  // syncCompareRowButtons(id) internally, which finds and updates
  // every .compare-btn matching this id (table, mobile card, and
  // this lightbox button). No extra wiring needed beyond the click.
  actions.querySelectorAll('.lb-compare').forEach(btn => btn.addEventListener('click', () => {
    toggleCompare(id);
  }));

  lb.classList.add('open');
  lb.setAttribute('aria-hidden','false');
  lockLightbox();
  // the address bar now points at this figure, so it can be copied as-is
  try{ history.replaceState(null, '', location.pathname + location.search + '#/f/' + figureSlug(d)); }catch(e){}
  // Move focus inside the dialog (close button is a stable focus target).
  setTimeout(() => document.getElementById('lightbox-close')?.focus(), 0);
}

function closeLightbox(){
  const lb = document.getElementById('lightbox');
  lb.classList.remove('open');
  lb.setAttribute('aria-hidden','true');
  document.getElementById('lightbox-img').src = '';
  _disposeLightboxChartListeners();
  const chartEl = document.getElementById('lightbox-chart');
  if(chartEl){ chartEl.innerHTML = ''; chartEl.hidden = true; }
  _lightboxFigureId = null;
  if(/^#\/f\//.test(location.hash)){ try{ history.replaceState(null, '', location.pathname + location.search); }catch(e){} }
  if(_lastFocusBeforeLightbox && _lastFocusBeforeLightbox.focus){
    try{ _lastFocusBeforeLightbox.focus(); }catch(e){}
  }
}

// Backdrop click closes the dialog (the inner content stops propagation
// via the inline onclick attribute on #lightbox-inner).
document.getElementById('lightbox').addEventListener('click', closeLightbox);
document.getElementById('lightbox-close').addEventListener('click', e=>{e.stopPropagation();closeLightbox();});

// Keyboard handling: ESC closes, Tab cycles within the dialog.
document.addEventListener('keydown', e=>{
  const lb = document.getElementById('lightbox');
  if(!lb.classList.contains('open')) return;
  if(e.key === 'Escape'){ closeLightbox(); return; }
  if(e.key === 'Tab'){
    // Basic focus trap — collect focusable inner elements and cycle.
    const focusables = lb.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])');
    if(focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if(e.shiftKey && document.activeElement === first){
      e.preventDefault(); last.focus();
    } else if(!e.shiftKey && document.activeElement === last){
      e.preventDefault(); first.focus();
    }
  }
});
 
// ── Sort headers ───────────────────────────────────────────────────────
// Three-state cycle on the active column: asc → desc → cleared.
// Clearing returns sortCol to null, which puts renderTable() back into
// the default grouped view (set-headers visible, entries nested under
// their parent set). Clicking a different column always starts at asc.
document.querySelectorAll('thead th.sortable').forEach(th=>{
  th.addEventListener('click',()=>{
    const col = th.dataset.col;
    if(sortCol===col){
      // same column re-clicked: asc → desc → cleared (back to grouped)
      if(sortDir==='asc'){
        sortDir='desc';
      } else {
        sortCol=null;
        sortDir='asc';
      }
    } else {
      sortCol = col;
      sortDir = 'asc';
    }
    document.querySelectorAll('thead th.sortable').forEach(t=>t.classList.remove('sort-asc','sort-desc'));
    if(sortCol) th.classList.add(sortDir==='asc'?'sort-asc':'sort-desc');
    renderTable();
  });
});
 
// ── Phone Sort capsule ─────────────────────────────────────────────────
document.getElementById('sort-select').addEventListener('change', e => {
  if(e.target.value === '_col') return;
  const [col, dir] = (e.target.value || '').split('|');
  if(col === 'set'){ sortCol = null; setOrderMode = dir; }        // Oldest first / Set name A–Z: still grouped by set
  else { sortCol = col || null; sortDir = dir || 'asc'; if(!col) setOrderMode = 'newest'; }
  document.querySelectorAll('thead th.sortable').forEach(t => t.classList.remove('sort-asc','sort-desc'));
  renderTable();
});
// ── Filter listeners ───────────────────────────────────────────────────
['search-input','character-input','filter-year','filter-set','filter-type','filter-saga','filter-anime','min-secondary','max-secondary']
  .forEach(id => document.getElementById(id).addEventListener('input', renderTable));
['filter-year','filter-set','filter-type','filter-saga','filter-anime']
  .forEach(id => document.getElementById(id).addEventListener('change', renderTable));
// ── Character box: type or browse ──
// A list opens under the Character capsule with only characters and forms
// that have figures, with counts. Picking one filters straight away; free
// text (and shorthand like SSJ3) still works if nothing is picked.
(function(){
  const input = document.getElementById('character-input');
  if(!input) return;
  const host = input.closest('.ctrl-group') || input.parentElement;
  input.setAttribute('autocomplete', 'off');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-controls', 'char-suggest');
  input.placeholder = 'Pick or type…';
  const box = document.createElement('div');
  box.id = 'char-suggest';
  box.setAttribute('role', 'listbox');
  box.hidden = true;
  host.classList.add('has-char-suggest');
  host.appendChild(box);
  let items = [], active = -1;
  const esc2 = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const mark = (name, q) => {
    const i = q ? name.toLowerCase().indexOf(q) : -1;
    return i < 0 ? esc2(name) : esc2(name.slice(0, i)) + '<mark>' + esc2(name.slice(i, i + q.length)) + '</mark>' + esc2(name.slice(i + q.length));
  };
  const shortOf = name => (FORM_DEFS.find(f => f[0] === name) || [])[1] || '';
  function opt(value, label, n, tag){
    items.push(value);
    return '<div class="cs-opt" role="option" id="cs-' + (items.length - 1) + '" data-i="' + (items.length - 1) + '">'
      + '<span class="cs-name">' + label + (tag ? ' <span class="cs-tag">· ' + esc2(tag) + '</span>' : '') + '</span>'
      + (n != null ? '<span class="cs-n">' + n + '</span>' : '') + '</div>';
  }
  function render(){
    const idx = characterIndex();
    const raw = input.value.trim(), q = raw.toLowerCase(), qx = expandShorthand(raw);
    items = []; active = -1;
    let h = '';
    if(raw) h += opt('', '✕ Clear character', null, '');
    const charList = [...idx.chars.entries()].map(([k, v]) => [k, v.size]);
    const formList = [...idx.forms.entries()].map(([k, v]) => [k, v.size]);
    const picked = parseCharQuery(raw);
    if(!q || (picked && (picked.char || picked.form) && raw === (picked.char && picked.form ? picked.char + ' · ' + picked.form : (picked.char || picked.form)))){
      // empty box, or showing what is already picked: browse everything
      h += '<div class="cs-sec">Characters · most popular first</div>';
      charList.slice().sort(charOrder).forEach(([k, n]) => { h += opt(k, esc2(k), n); });
      h += '<div class="cs-sec">Forms</div>';
      formList.forEach(([k, n]) => { h += opt(k, esc2(k), n, shortOf(k)); });
    } else {
      // a form typed in full or as shorthand ("ssj3"): that form, then who has it
      const form = formList.find(([k]) => k.toLowerCase() === qx || (shortOf(k) && shortOf(k).toLowerCase() === q));
      if(form){
        h += '<div class="cs-hint">Showing <b>' + esc2(form[0]) + '</b>' + (shortOf(form[0]) ? ' (' + esc2(shortOf(form[0])) + ')' : '') + '</div>';
        h += '<div class="cs-sec">Form</div>' + opt(form[0], esc2(form[0]), form[1], 'any character');
        const ids = idx.forms.get(form[0]);
        const who = charList.map(([k]) => [k, [...idx.chars.get(k)].filter(id => ids.has(id)).length]).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
        if(who.length){
          h += '<div class="cs-sec">Characters in this form</div>';
          who.forEach(([k, n]) => { h += opt(k + ' · ' + form[0], esc2(k), n, shortOf(form[0]) || form[0]); });
        }
      } else {
        // "goku ssj3": a character plus a form
        const combo = formList.map(([k]) => k).filter(k => qx.includes(k.toLowerCase())).sort((a, b) => b.length - a.length)[0];
        if(combo){
          const rest = qx.replace(combo.toLowerCase(), '').trim();
          const ch = rest && charList.map(([k]) => k).find(k => k.toLowerCase().startsWith(rest));
          if(ch){
            const n = [...idx.chars.get(ch)].filter(id => idx.forms.get(combo).has(id)).length;
            if(n) h += '<div class="cs-sec">Best match</div>' + opt(ch + ' · ' + combo, esc2(ch), n, combo);
          }
        }
        const hit = (k, f) => f(k.toLowerCase(), q) || (qx !== q && f(k.toLowerCase(), qx));   // "freeza" finds Frieza
        const starts = charList.filter(([k]) => hit(k, (a, b) => a.startsWith(b))).sort(charOrder);
        const inside = charList.filter(([k]) => !hit(k, (a, b) => a.startsWith(b)) && hit(k, (a, b) => a.includes(b))).sort(charOrder);
        const fms = formList.filter(([k]) => k.toLowerCase().includes(qx) || (shortOf(k) && shortOf(k).toLowerCase().startsWith(q)));
        if(starts.length || inside.length){
          h += '<div class="cs-sec">Characters</div>';
          starts.concat(inside).forEach(([k, n]) => { h += opt(k, mark(k, q), n); });
        }
        if(fms.length){
          h += '<div class="cs-sec">Forms</div>';
          fms.forEach(([k, n]) => { h += opt(k, mark(k, qx), n, shortOf(k)); });
        }
        if(!starts.length && !inside.length && !fms.length && !combo){
          const n = DATA.filter(d => figureMatchesCharQuery(d, parseCharQuery(raw))).length;
          h += '<div class="cs-none">' + (n ? n + ' figure' + (n === 1 ? '' : 's') + ' have "' + esc2(raw) + '" in their name' : 'No figures match "' + esc2(raw) + '"') + '</div>';
        }
      }
    }
    h += '<div class="cs-foot">Shorthand works: SSJ, SSJ2, SSJ3, SSJ4, SSG, SSB, UI, LSSJ</div>';
    box.innerHTML = h;
    box.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    place();
  }
  function place(){
    box.style.left = '0px';
    const r = box.getBoundingClientRect(), vw = document.documentElement.clientWidth;
    if(r.right > vw - 8) box.style.left = Math.min(0, vw - 8 - r.right) + 'px';
  }
  function close(){ box.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; input.removeAttribute('aria-activedescendant'); }
  function choose(i){
    const v = items[i];
    if(v == null) return;
    input.value = v;
    input.dispatchEvent(new Event('input', {bubbles: true}));
    close();
    if(v === '') input.focus(); else input.blur();
  }
  function highlight(i){
    const opts = box.querySelectorAll('.cs-opt');
    if(!opts.length) return;
    active = (i + opts.length) % opts.length;
    opts.forEach((o, k) => o.classList.toggle('on', k === active));
    opts[active].scrollIntoView({block: 'nearest'});
    input.setAttribute('aria-activedescendant', opts[active].id);
  }
  input.addEventListener('focus', render);
  input.addEventListener('click', () => { if(box.hidden) render(); });
  input.addEventListener('input', e => { if(e.isTrusted) render(); });
  input.addEventListener('keydown', e => {
    if(e.key === 'ArrowDown'){ e.preventDefault(); if(box.hidden) render(); highlight(active + 1); }
    else if(e.key === 'ArrowUp'){ e.preventDefault(); highlight(active - 1); }
    else if(e.key === 'Enter'){ if(!box.hidden && active >= 0){ e.preventDefault(); choose(+box.querySelectorAll('.cs-opt')[active].dataset.i); } else close(); }
    else if(e.key === 'Escape'){ close(); }
  });
  box.addEventListener('mousedown', e => e.preventDefault());   // keep focus in the box while picking
  box.addEventListener('click', e => { const o = e.target.closest('.cs-opt'); if(o) choose(+o.dataset.i); });
  document.addEventListener('pointerdown', e => { if(!box.hidden && !host.contains(e.target)) close(); });
  input.addEventListener('blur', () => setTimeout(() => { if(document.activeElement !== input) close(); }, 150));
  window.addEventListener('resize', () => { if(!box.hidden) place(); });
})();
// ── Search box suggestions ──
// Same list style as the Character box. Typing suggests matching characters,
// Kuji sets (with banner) and sagas; picking one sets that filter. With an
// empty box it shows the shortcuts the search understands. Pressing Enter (or
// not picking anything) keeps searching the typed text as before.
(function(){
  const input = document.getElementById('search-input');
  if(!input) return;
  const host = input.closest('.ctrl-group') || input.parentElement;
  host.classList.add('has-char-suggest');
  input.setAttribute('autocomplete', 'off');
  const box = document.createElement('div');
  box.className = 'flist flist-search';
  box.setAttribute('role', 'listbox');
  box.hidden = true;
  host.appendChild(box);
  const esc4 = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const SHORTCUTS = [['dbz lop', 'Last One Prizes from Dragon Ball Z'], ['ssj4', 'every Super Saiyan 4 figure'], ['grail', 'rare-value figures'],
    ['ml goku', 'Masterlise Goku figures'], ['gt', 'Dragon Ball GT'], ['freeza', 'other spellings work too']];
  let acts = [];
  function setFilter(id, value){
    const el = document.getElementById(id); if(!el) return;
    el.value = value;
    el.dispatchEvent(new Event('change', {bubbles: true}));
    el.dispatchEvent(new Event('input', {bubbles: true}));
  }
  function row(label, sub, n, img, act){
    acts.push(act);
    return '<div class="cs-opt' + (img ? ' fl-pic' : '') + '" role="option" data-i="' + (acts.length - 1) + '">'
      + (img ? '<img src="' + esc4(img) + '" alt="" loading="lazy" decoding="async" width="64" height="40">' : '')
      + '<span class="cs-name">' + label + (sub ? '<span class="fl-sub">' + esc4(sub) + '</span>' : '') + '</span>'
      + (n != null ? '<span class="cs-n">' + n + '</span>' : '') + '</div>';
  }
  function render(){
    const raw = input.value.trim(), q = raw.toLowerCase(), qx = expandShorthand(q);
    acts = [];
    let h = '';
    if(!q){
      h += '<div class="cs-sec">Try a shortcut</div>';
      SHORTCUTS.forEach(([t, what]) => { h += row('<b>' + esc4(t) + '</b>', what, null, '', () => { input.value = t; input.dispatchEvent(new Event('input', {bubbles: true})); }); });
    } else {
      const idx = characterIndex();
      const chars = [...idx.chars.entries()].map(([k, v]) => [k, v.size])
        .filter(([k]) => k.toLowerCase().includes(q) || (qx !== q && k.toLowerCase().includes(qx))).sort(charOrder).slice(0, 4);
      const sets = RAW_SETS.filter(s => s.set.toLowerCase().includes(q) || (s.setNameJP || '').toLowerCase().includes(q)).slice(0, 4);
      const sagas = [...new Set(DATA.map(d => d.saga).filter(Boolean))].filter(sg => sg.toLowerCase().includes(q)).slice(0, 3);
      const sq = parseSearchQuery(q), n = DATA.filter(d => figureMatchesSearch(d, sq)).length;
      h += row('Search for “' + esc4(raw) + '”', n ? n + ' figure' + (n === 1 ? '' : 's') : 'no figures match', null, '', null);
      if(chars.length){ h += '<div class="cs-sec">Characters</div>'; chars.forEach(([k, c]) => { h += row(esc4(k), '', c, '', () => { input.value = ''; setFilter('character-input', k); }); }); }
      if(sets.length){ h += '<div class="cs-sec">Kuji sets</div>'; sets.forEach(s => { h += row(esc4(s.set), s.dateStr + ' · ' + s.prizes.length + ' figures', null, 'img/opt/sets/' + (SLUG_BY_SET[s.set] || slugifySetName(s.set)) + '.webp', () => { input.value = ''; setFilter('filter-set', s.set); }); }); }
      if(sagas.length){ h += '<div class="cs-sec">Sagas</div>'; sagas.forEach(sg => { const c = DATA.filter(d => d.saga === sg).length; h += row(esc4(sg), '', c, '', () => { input.value = ''; setFilter('filter-saga', sg); }); }); }
    }
    box.innerHTML = h;
    box.hidden = false;
    box.style.left = '0px';
    const r = box.getBoundingClientRect(), vw = document.documentElement.clientWidth;
    if(r.right > vw - 8) box.style.left = Math.min(0, vw - 8 - r.right) + 'px';
  }
  function close(){ box.hidden = true; }
  function choose(i){
    const a = acts[i];
    close();
    if(a) a();
    input.dispatchEvent(new Event('input', {bubbles: true}));
    if(a) input.blur();
  }
  input.addEventListener('focus', render);
  input.addEventListener('input', e => { if(e.isTrusted) render(); });
  input.addEventListener('keydown', e => { if(e.key === 'Escape' || e.key === 'Enter') close(); });
  box.addEventListener('mousedown', e => e.preventDefault());
  box.addEventListener('click', e => { const o = e.target.closest('.cs-opt'); if(o) choose(+o.dataset.i); });
  document.addEventListener('pointerdown', e => { if(!box.hidden && !host.contains(e.target)) close(); });
  input.addEventListener('blur', () => setTimeout(() => { if(document.activeElement !== input) close(); }, 150));
})();

// ── Filter lists (Year, Kuji set, Saga, Anime, Set type) ──
// Tapping one of these capsules opens a list in the site's own style instead
// of the browser's plain one: figure counts, grouped where it helps, and each
// Kuji set with its banner. The <select> underneath still holds the value, so
// shared links, Reset and keyboard use work as before.
(function(){
  const IDS = ['filter-year', 'filter-set', 'filter-saga', 'filter-anime', 'filter-type', 'currency-select', 'sort-select'];
  const SERIES_SHORT = {'Dragon Ball': 'DB', 'Dragon Ball Z': 'DBZ', 'Dragon Ball Super': 'DBS', 'Dragon Ball GT': 'GT',
    'Dragon Ball Daima': 'Daima', 'Super Dragon Ball Heroes': 'SDBH', 'Dragon Ball Legends': 'Legends'};
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const esc3 = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
  const count = fn => { const m = new Map(); DATA.forEach(d => { const k = fn(d); if(k != null && k !== '') m.set(String(k), (m.get(String(k)) || 0) + 1); }); return m; };
  // Each builder returns groups: [{title, short, items: [{v, label, n, sub, img}]}]
  const build = {
    'filter-year': sel => { const c = count(d => d.year);
      return [{items: [...sel.options].filter(o => o.value).map(o => o.value).sort((a, b) => b - a).map(v => ({v, label: v, n: c.get(v) || 0}))}]; },
    'filter-anime': sel => { const c = count(d => d.anime);
      return [{items: [...sel.options].filter(o => o.value).map(o => ({v: o.value, label: o.textContent, n: c.get(o.value) || 0, tag: SERIES_SHORT[o.value] && !o.value.includes(SERIES_SHORT[o.value]) ? SERIES_SHORT[o.value] : ''})).filter(x => x.n)}]; },
    'filter-type': sel => { const c = count(d => figureLineType(d));
      return [{items: [...sel.options].filter(o => o.value).map(o => ({v: o.value, label: o.textContent, n: c.get(o.value) || 0}))}]; },
    'filter-saga': sel => {
      const c = count(d => d.saga), groups = new Map();
      [...sel.options].filter(o => o.value).forEach(o => {
        let series;
        if(/^Movies Saga$/.test(o.value)) series = 'Films';
        else { const a = count(d => d.saga === o.value ? d.anime : null); series = [...a.entries()].sort((x, y) => y[1] - x[1])[0]; series = series ? series[0] : 'Other'; }
        if(!groups.has(series)) groups.set(series, []);
        groups.get(series).push({v: o.value, label: o.textContent, n: c.get(o.value) || 0});
      });
      const order = ['Dragon Ball', 'Dragon Ball Z', 'Dragon Ball Super', 'Films', 'Dragon Ball GT', 'Dragon Ball Daima', 'Super Dragon Ball Heroes', 'Dragon Ball Legends', 'Other'];
      return [...groups.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
        .map(([g, items]) => ({title: g === 'Films' ? 'Films (Z and Super)' : g, short: SERIES_SHORT[g] && !g.includes(SERIES_SHORT[g]) ? SERIES_SHORT[g] : '', items}));
    },
    'currency-select': sel => [{title: 'Show prices in', items: [...sel.options].map(o => ({v: o.value, label: o.textContent, n: null}))}],
    'sort-select': sel => [{items: [...sel.options].filter(o => !o.hidden).map(o => ({v: o.value, label: o.textContent, n: null}))}],
    'filter-set': () => {
      const byYear = new Map();
      RAW_SETS.forEach(s => {
        const p = String(s.dateStr || '').split(' '), y = p[p.length - 1], m = MONTHS.indexOf(p[0]);
        if(!byYear.has(y)) byYear.set(y, []);
        byYear.get(y).push({v: s.set, label: s.set, n: s.prizes.length, sub: (m >= 0 ? MONTHS[m] : s.dateStr) + ' · ' + s.prizes.length + ' figure' + (s.prizes.length === 1 ? '' : 's'),
          img: 'img/opt/sets/' + (SLUG_BY_SET[s.set] || slugifySetName(s.set)) + '.webp', m});
      });
      return [...byYear.entries()].sort((a, b) => b[0] - a[0]).map(([y, items]) => ({title: y, items: items.sort((a, b) => b.m - a.m)}));
    },
  };
  const ALL = {'filter-year': 'All years', 'filter-set': 'All sets', 'filter-saga': 'All sagas', 'filter-anime': 'All anime', 'filter-type': 'All types'};
  let open = null;   // {sel, panel}
  function closeAll(){
    if(!open) return;
    open.panel.remove(); open.hit.setAttribute('aria-expanded', 'false'); open = null;
  }
  function render(sel, hit){
    closeAll();
    const host = sel.closest('.ctrl-group') || sel.parentElement;
    const panel = document.createElement('div');
    panel.className = 'flist' + (sel.id === 'filter-set' ? ' flist-sets' : '') + (sel.id === 'currency-select' ? ' flist-currency' : '');
    panel.setAttribute('role', 'listbox');
    const cur = sel.value, vals = [];
    const row = it => {
      vals.push(it.v);
      const on = String(it.v) === String(cur);
      return '<div class="cs-opt' + (on ? ' on is-picked' : '') + (it.img ? ' fl-pic' : '') + '" role="option" aria-selected="' + on + '" data-i="' + (vals.length - 1) + '">'
        + (it.img ? '<img src="' + esc3(it.img) + '" alt="" loading="lazy" decoding="async" width="64" height="40">' : '')
        + '<span class="cs-name">' + esc3(it.label) + (it.tag ? ' <span class="cs-tag">· ' + esc3(it.tag) + '</span>' : '')
        + (it.sub ? '<span class="fl-sub">' + esc3(it.sub) + '</span>' : '') + '</span>'
        + (it.img || it.n == null ? '' : '<span class="cs-n">' + it.n + '</span>') + '</div>';
    };
    let h = ALL[sel.id] ? row({v: '', label: ALL[sel.id], n: DATA.length}) : '';
    build[sel.id](sel).forEach(g => {
      if(g.title) h += '<div class="cs-sec">' + esc3(g.title) + (g.short ? ' <span class="fl-short">' + esc3(g.short) + '</span>' : '') + '</div>';
      g.items.forEach(it => { h += row(it); });
    });
    panel.innerHTML = h;
    host.appendChild(panel);
    open = {sel, panel, hit, vals};
    hit.setAttribute('aria-expanded', 'true');
    // keep it on screen, and show the picked entry
    if(sel.id === 'currency-select'){
      // a small list right under the currency capsule, lined up with its right edge
      panel.style.width = '190px';
      panel.style.top = (sel.offsetTop + sel.offsetHeight + 6) + 'px';
      panel.style.left = Math.max(0, sel.offsetLeft + sel.offsetWidth - 190) + 'px';
    } else {
      panel.style.left = '0px';
      const r = panel.getBoundingClientRect(), vw = document.documentElement.clientWidth;
      if(r.right > vw - 8) panel.style.left = Math.min(0, vw - 8 - r.right) + 'px';
    }
    const picked = panel.querySelector('.is-picked');
    if(picked) picked.scrollIntoView({block: 'nearest'});
    panel.addEventListener('mousedown', e => e.preventDefault());
    panel.addEventListener('click', e => {
      const o = e.target.closest('.cs-opt'); if(!o) return;
      const v = open.vals[+o.dataset.i];
      sel.value = v;
      sel.dispatchEvent(new Event('change', {bubbles: true}));
      sel.dispatchEvent(new Event('input', {bubbles: true}));
      closeAll();
    });
  }
  function place(sel, hit){
    hit.style.left = sel.offsetLeft + 'px'; hit.style.top = sel.offsetTop + 'px';
    hit.style.width = sel.offsetWidth + 'px'; hit.style.height = sel.offsetHeight + 'px';
  }
  IDS.forEach(id => {
    const sel = document.getElementById(id);
    if(!sel) return;
    const host = sel.closest('.ctrl-group') || sel.parentElement;
    host.classList.add('has-flist');
    // a see-through button over the capsule catches the tap, so the browser's
    // own list (which can't be styled) never opens; the <select> keeps the value
    const hit = document.createElement('button');
    hit.type = 'button'; hit.className = 'flist-hit'; hit.tabIndex = -1;
    hit.setAttribute('aria-haspopup', 'listbox'); hit.setAttribute('aria-expanded', 'false');
    hit.setAttribute('aria-label', sel.getAttribute('aria-label') || (host.querySelector('label') || {}).textContent || id);
    host.appendChild(hit);
    place(sel, hit);
    // keep the see-through button on its capsule when the capsule moves as
    // well as when it changes size (turning a phone, opening Filters); a stale
    // one could sit past the screen edge and let the page slide sideways
    if(window.ResizeObserver){ const ro = new ResizeObserver(() => place(sel, hit)); ro.observe(sel); ro.observe(host); }
    window.addEventListener('resize', () => place(sel, hit));
    hit.addEventListener('click', () => { if(open && open.sel === sel) closeAll(); else { place(sel, hit); render(sel, hit); } });
  });
  document.addEventListener('pointerdown', e => { if(open && !open.panel.contains(e.target) && e.target !== open.hit) closeAll(); });
  document.addEventListener('keydown', e => { if(e.key === 'Escape') closeAll(); });
  window.addEventListener('resize', closeAll);
})();



document.getElementById('lop-toggle').addEventListener('click',function(){
  lopOnly=!lopOnly;
  this.classList.toggle('active',lopOnly);
  this.setAttribute('aria-pressed', lopOnly);
  renderTable();
});
// Grail toggle — independent of LOP. When both are on, getFiltered()
// returns the union (LOP OR Grail) rather than the intersection.
document.getElementById('grail-toggle').addEventListener('click',function(){
  grailOnly=!grailOnly;
  this.classList.toggle('active',grailOnly);
  this.setAttribute('aria-pressed', grailOnly);
  renderTable();
});

// Mobile filter accordion: toggle the collapsed body open/closed and
// keep the chevron + aria-expanded in sync. Also computes how many
// filters are currently active so the toggle pill shows a count
// badge like "Filters (3) ▾".
(function(){
  const toggle = document.getElementById('filter-collapse-toggle');
  const body   = document.getElementById('filter-collapse-body');
  const badge  = document.getElementById('fct-count');
  if(!toggle || !body) return;
  toggle.addEventListener('click', () => {
    const isOpen = body.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    const lbl = toggle.querySelector('.fct-label');
    if(lbl) lbl.textContent = isOpen ? 'Hide filters' : 'Show filters';
  });
  // Recompute the active-filter badge whenever an input changes.
  function refreshBadge(){
    if(!badge) return;
    const fields = ['character-input','filter-year','filter-set','filter-type','filter-saga','filter-anime','min-secondary','max-secondary'];
    let n = 0;
    fields.forEach(id => { const el = document.getElementById(id); if(el && el.value) n++; });
    if(typeof lopOnly !== 'undefined' && lopOnly) n++;
    if(typeof grailOnly !== 'undefined' && grailOnly) n++;
    if(typeof viewMode !== 'undefined' && (viewMode === 'watchlist' || viewMode === 'collection')) n++;
    if(n > 0){ badge.hidden = false; badge.textContent = n; }
    else { badge.hidden = true; badge.textContent = ''; }
  }
  document.getElementById('controls').addEventListener('input', refreshBadge);
  document.getElementById('controls').addEventListener('click', refreshBadge);
  // First-paint sync — reflects any state restored from URL hash / localStorage.
  setTimeout(refreshBadge, 0);
})();

// ── Clear filters / Show all figures ────────────────────────────────
// A link beside the figure count, shown only when something narrows the
// list. In Wishlist / Collection it reads "Show all figures" and also goes
// back to every figure. (Replaces the old Reset and "All" capsules.)
const FILTER_FIELDS = ['search-input','character-input','filter-year','filter-set','filter-type','filter-saga','filter-anime','min-secondary','max-secondary'];
function anyFilterOn(){
  return lopOnly || grailOnly || FILTER_FIELDS.some(id => { const el = document.getElementById(id); return el && el.value; });
}
function sortChanged(){ return !!sortCol || setOrderMode !== 'newest'; }
function updateClearLink(shown){
  const btn = document.getElementById('clear-filters');
  if(!btn) return;
  const inList = viewMode === 'watchlist' || viewMode === 'collection', filt = anyFilterOn();
  btn.hidden = !(inList || filt || sortChanged());
  // a changed sort alone: "Reset"; otherwise Clear filters also resets the sort
  btn.textContent = inList ? 'Show all figures ×' : filt ? 'Clear filters ×' : 'Reset ×';
}
document.getElementById('clear-filters').addEventListener('click',()=>{
  FILTER_FIELDS.forEach(id => { const el = document.getElementById(id); if(el) el.value = ''; });
  lopOnly=false;
  grailOnly=false;
  document.getElementById('lop-toggle').classList.remove('active');
  document.getElementById('lop-toggle').setAttribute('aria-pressed','false');
  document.getElementById('grail-toggle').classList.remove('active');
  document.getElementById('grail-toggle').setAttribute('aria-pressed','false');
  viewMode = 'all';
  setActiveTab('all');
  sortCol = null; sortDir = 'asc'; setOrderMode = 'newest';
  document.querySelectorAll('thead th.sortable').forEach(t => t.classList.remove('sort-asc', 'sort-desc'));
  // let the capsule labels, badges and "More filters" count catch up
  FILTER_FIELDS.forEach(id => { const el = document.getElementById(id); if(el) el.dispatchEvent(new Event('change', {bubbles: true})); });
  renderTable();
});

// Per-set collapse / expand — event-delegated so it survives every
// renderTable() pass. Clicks the right-side button on a set-header row
// (table) or card-set-header (mobile); flips display on every
// .data-row / .figure-card with the matching data-set-name. State is
// session-only — page reloads reset everything to expanded.
document.body.addEventListener('click', e => {
  let btn = e.target.closest && e.target.closest('.set-collapse-btn');
  if(!btn){
    // a tap anywhere on a set heading opens / folds it (but not on its
    // own buttons and links: Own all, Set details, the dragon balls)
    const head = e.target.closest && e.target.closest('tr.set-header, .card-set-header');
    if(!head || e.target.closest('a, button, input, .set-balls-slot')) return;
    btn = head.querySelector('.set-collapse-btn');
  }
  if(!btn) return;
  e.preventDefault();
  e.stopPropagation();
  const sn = btn.dataset.setCollapse;
  if(!sn) return;
  const willCollapse = !collapsedSets.has(sn);
  if(willCollapse) collapsedSets.add(sn); else collapsedSets.delete(sn);
  // Update set-headers + their rows in place (no re-render needed).
  const sel = `[data-set-name="${(window.CSS && CSS.escape) ? CSS.escape(sn) : sn.replace(/"/g,'\\"')}"]`;
  document.querySelectorAll(sel).forEach(el => {
    if(el.matches('tr.set-header, .card-set-header')){
      el.classList.toggle('collapsed', willCollapse);
      const innerBtn = el.querySelector('.set-collapse-btn');
      if(innerBtn){
        innerBtn.textContent = willCollapse ? '▸' : '▾';
        const label = (willCollapse ? 'Expand ' : 'Collapse ') + sn;
        innerBtn.setAttribute('aria-label', label);
        innerBtn.setAttribute('title', label);
      }
    } else {
      el.style.display = willCollapse ? 'none' : '';
    }
  });
});

// ── 2.1/2.9 View tabs ─────────────────────────────────────────────────
document.querySelectorAll('.view-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    const v = tab.dataset.view;
    // Clicking the already-active Wishlist/Collection tab toggles it
    // back to "All" (a separate Reset click is no longer required).
    // The "All" tab itself is a no-op when already active.
    let nextMode;
    if(v === viewMode){
      if(v === 'all') return;
      nextMode = 'all';
    } else {
      nextMode = v;
    }
    // Drop any leftover #/sets/… link when switching tabs.
    if(location.hash){
      suppressUrlSync = true;
      history.replaceState(null, '', location.pathname + location.search);
      suppressUrlSync = false;
    }
    // The eyecatch card covers the screen, and the view swaps behind it.
    playEyecatch(nextMode === 'watchlist' ? 'Wishlist' : nextMode === 'collection' ? 'Collection' : 'All figures', () => {
      viewMode = nextMode;
      setActiveTab(nextMode);
      renderTable();
    });
  });
});

// ── 2.6 Currency picker ───────────────────────────────────────────────
function refreshRangeCurrencyLabels(){
  // The two range filters carry a `(<symbol>)` chip beside their label
  // so the user can see at a glance what currency their numeric input
  // is interpreted as. Updates whenever the picker changes.
  const sym = CURRENCY_SYMBOLS[displayCurrency] || '$';
  const sec = document.getElementById('cur-secondary');
  const msr = document.getElementById('cur-msrp');
  if(sec) sec.textContent = '(' + sym + ')';
  if(msr) msr.textContent = '(' + sym + ')';
}
document.getElementById('currency-select').addEventListener('change', e => {
  displayCurrency = e.target.value;
  refreshRangeCurrencyLabels();
  renderTable();
  renderStats();
  renderTop10();
});

// ── Set links opened while the page is already showing ────────────────
window.addEventListener('hashchange', () => { if(applyHashRoute()) renderTable(); });

// ── About / credit modal ──────────────────────────────────────────────
(function(){
  const modal = document.getElementById('about-modal');
  const btn   = document.getElementById('about-btn');
  const close = document.getElementById('about-close');
  if(!modal || !btn) return;
  function open(){
    modal.hidden = false;
    modal.setAttribute('aria-hidden', 'false');
    setTimeout(() => close && close.focus(), 0);
  }
  function dismiss(){
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');
    btn.focus();
  }
  btn.addEventListener('click', open);
  if(close) close.addEventListener('click', dismiss);
  // Backdrop click dismisses; #about-inner has onclick stopPropagation.
  modal.addEventListener('click', dismiss);
  // Esc key dismisses when open.
  document.addEventListener('keydown', e => {
    if(e.key === 'Escape' && !modal.hidden) dismiss();
  });
})();

// ══ Round 3 effects (2026-11-29) ══════════════════════════════════════
// Where the last tap or click landed, so effects can start from that spot.
document.addEventListener('pointerdown', e => { window._lastPointer = {x: e.clientX, y: e.clientY, t: Date.now()}; }, true);
function _fxPoint(){
  const p = window._lastPointer;
  return (p && Date.now() - p.t < 2000) ? p : {x: innerWidth / 2, y: innerHeight / 2};
}
function _fxMotion(){ return !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }

// ── Eyecatch: a real card from the show, played when the view changes ──
const EYECATCH = Array.from({length: 10}, (_, i) => 'img/eyecatch-' + String(i + 1).padStart(2, '0') + '.jpg');
let _ecNext = null, _ecLast = -1, _ecBusy = false;
function _ecPreload(){
  let i; do { i = Math.floor(Math.random() * EYECATCH.length); } while(i === _ecLast);
  const im = new Image(); im.decoding = 'async'; im.src = EYECATCH[i];
  _ecNext = {i, im};
}
window.addEventListener('load', () => setTimeout(_ecPreload, 1200));
// Calls onCovered() once the screen is hidden behind the card (or straight
// away when the eyecatch cannot play), so the view swaps out of sight.
function playEyecatch(label, onCovered){
  const ready = _ecNext && _ecNext.im.complete && _ecNext.im.naturalWidth > 0;
  if(_ecBusy || !ready || !_fxMotion()){
    if(!_ecNext || (_ecNext.im.complete && !_ecNext.im.naturalWidth)) _ecPreload();
    onCovered();
    return;
  }
  _ecBusy = true;
  const src = EYECATCH[_ecNext.i];
  _ecLast = _ecNext.i;
  _ecPreload();
  const ov = document.createElement('div');
  ov.id = 'eyecatch';
  ov.innerHTML = '<div class="ec-card"><div class="ec-blur" style="background-image:url(' + src + ')"></div><img src="' + src + '" alt=""></div>'
    + '<div class="ec-label">' + esc(label) + '</div><div class="ec-bars"><i></i><i></i><i></i></div>';
  document.body.appendChild(ov);
  let covered = false, done = false;
  const cover = () => { if(covered) return; covered = true; try { onCovered(); } catch(e){ console.error(e); } };
  const end = () => { if(done) return; done = true; cover(); ov.remove(); _ecBusy = false; };
  setTimeout(cover, 330);
  setTimeout(end, 1950);
  ov.addEventListener('click', end);
}

// ── Dragon radar ping (figure added to the wishlist) ──
function radarPing(){
  if(!_fxMotion()) return;
  const p = _fxPoint(), el = document.createElement('div');
  el.className = 'radar-ping';
  el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
  el.innerHTML = '<i></i><i></i><i></i><u></u><b>On your radar</b>';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2300);
}

// ── Owned: the BOM! cloud the filter capsules use, at the tap ──
function ownFx(d, size){
  if(!_fxMotion()) return;
  const p = _fxPoint();
  if(window._bomPuff) window._bomPuff(p.x, p.y, size || 170);
}

// ── Own every figure in a set with one tap ──
function ownAllBtnHtml(setName){
  const st = _ownedInSet(setName);
  if(!st.total) return '';
  if(st.count >= st.total) return '<span class="set-own-all is-done" title="You own every figure in this set">&#10003; All owned</span>';
  const left = st.total - st.count;
  return '<button type="button" class="set-own-all" data-own-all="' + esc(setName) + '" title="Mark every figure in this set as owned">Own all' + (st.count ? ' (' + left + ' left)' : '') + '</button>';
}
function ownAllInSet(setName){
  const figs = DATA.filter(d => d.set === setName && !collection.has(d.key));
  if(!figs.length) return;
  const beforeSet = _ownedInSet(setName), beforeStats = _globalCollectionStats(), prevLit = _setBallsLit(setName).lit;
  figs.forEach(d => collection.add(d.key));
  _lastOwnedFig = figs[figs.length - 1] || null;
  saveFigureSet(COLLECTION_KEY, collection);
  saveCollectionCounts();
  updateViewCounts();
  if(typeof renderSetCompletion === 'function') renderSetCompletion();
  renderTable();
  // light the newly earned balls with their pop
  document.querySelectorAll('.set-balls-slot').forEach(slot => {
    const host = slot.closest('[data-set-name]');
    if(host && host.dataset.setName === setName) slot.querySelectorAll('.set-balls i.on').forEach((el, k) => { if(k >= prevLit) el.classList.add('new'); });
  });
  ownFx(null, 210);
  const afterSet = _ownedInSet(setName), afterStats = _globalCollectionStats();
  if(afterSet.total >= 2 && beforeSet.count < afterSet.total && afterSet.count === afterSet.total){
    celebrateSetComplete(setName);
  }
  _checkMilestoneTriggers(beforeStats, afterStats);
  _checkRankUp(beforeStats, afterStats);
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-own-all]');
  if(!b) return;
  e.preventDefault(); e.stopPropagation();
  ownAllInSet(b.dataset.ownAll);
}, true);

// ── The seven dragon balls, each with its own stars ──
const _DB_STAR = (cx, cy, r) => { let p = ''; for(let i = 0; i < 10; i++){ const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .42 : r; p += (i ? 'L' : 'M') + (cx + rr * Math.cos(a)).toFixed(2) + ' ' + (cy + rr * Math.sin(a)).toFixed(2); } return '<path d="' + p + 'Z" fill="#d5261c" stroke="#8f1208" stroke-width=".8" stroke-linejoin="round"/>'; };
const _DB_RING = (n, R) => Array.from({length: n}, (_, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [50 + R * Math.cos(a), 52 + R * Math.sin(a)]; });
const _DB_LAYOUT = {1: [[50, 52]], 2: [[40, 58], [60, 46]], 3: _DB_RING(3, 15), 4: _DB_RING(4, 17), 5: _DB_RING(5, 18), 6: [[50, 52], ..._DB_RING(5, 20)], 7: [[50, 52], ..._DB_RING(6, 21)]};
const _DB_SIZE = {1: 15, 2: 12, 3: 11, 4: 10, 5: 9.2, 6: 8.6, 7: 8};
// Each ball gets its own gradient id. With one shared id per ball number,
// phones (where the hidden desktop table holds the first copy) painted the
// lit balls almost black, because a gradient inside a hidden element can't
// be used by the visible ones.
const _DB_SVG = {};
let _dbSeq = 0;
function dragonBallSvg(n){
  return _dragonBallSvgTpl(n).replace(/@ID@/g, 'dbg' + n + '_' + (++_dbSeq));
}
function _dragonBallSvgTpl(n){
  if(_DB_SVG[n]) return _DB_SVG[n];
  return (_DB_SVG[n] = '<svg viewBox="0 0 100 100" aria-hidden="true"><defs><radialGradient id="@ID@" cx="38%" cy="30%" r="75%"><stop offset="0" stop-color="#ffe9a0"/><stop offset=".3" stop-color="#ffb63a"/><stop offset=".68" stop-color="#f08a0a"/><stop offset="1" stop-color="#b95400"/></radialGradient></defs>'
    + '<circle cx="50" cy="50" r="48" fill="url(#@ID@)" stroke="#8a3d00" stroke-width="2"/>' + _DB_LAYOUT[n].map(q => _DB_STAR(q[0], q[1], _DB_SIZE[n])).join('')
    + '<ellipse cx="33" cy="24" rx="15" ry="8" fill="#fff" opacity=".55" transform="rotate(-32 33 24)"/></svg>');
}
// Seven balls stand for the whole set, whatever its size: all seven only
// when every figure is owned, at least one as soon as the set is started.
function _setBallsLit(setName){
  const st = _ownedInSet(setName);
  if(!st.count) return {lit: 0, st};
  return {lit: st.count >= st.total ? 7 : Math.min(6, Math.max(1, Math.floor(7 * st.count / st.total))), st};
}
function setBallsHtml(setName){
  const {lit, st} = _setBallsLit(setName);
  if(!lit) return '';
  let h = '<span class="set-balls' + (lit === 7 ? ' is-full' : '') + '" data-balls="' + lit + '" title="' + st.count + ' of ' + st.total + ' owned" aria-label="' + st.count + ' of ' + st.total + ' figures owned">';
  for(let n = 1; n <= 7; n++) h += '<i class="' + (n <= lit ? 'on' : '') + '" style="--i:' + (n - 1) + '">' + dragonBallSvg(n) + '</i>';
  return h + '</span>';
}
// The power level is no longer shown on the Profile button (Cole asked for it
// to be removed, 2026-11-29); it lives inside the profile. With the element
// gone this is a no-op, kept so its callers need no changes.
function updateScouterBtnPower(){
  const el = document.getElementById('scouter-btn-power');
  if(!el || typeof _globalCollectionStats !== 'function') return;
  const st = _globalCollectionStats();
  if(!st.figs){ el.hidden = true; return; }
  el.textContent = Math.round(st.worthUsd).toLocaleString();
  el.hidden = false;
}
function refreshSetBalls(setName){
  updateScouterBtnPower();
  document.querySelectorAll('.set-balls-slot').forEach(slot => {
    const host = slot.closest('[data-set-name]');
    if(!host || host.dataset.setName !== setName) return;
    const old = slot.querySelector('.set-balls'), prev = old ? +old.dataset.balls : 0;
    slot.innerHTML = setBallsHtml(setName);
    slot.querySelectorAll('.set-balls i.on').forEach((el, k) => { if(k >= prev) el.classList.add('new'); });
    const own = host.querySelector('.set-own-slot');
    if(own) own.innerHTML = ownAllBtnHtml(setName);
  });
}

// ── Rank-up, modelled on the Budokai 3 level-up screen ──
function _rankIndex(power){
  const R = window.POWER_RANKS || []; let ri = 0;
  R.forEach((r, i) => { if(power >= r.min) ri = i; });
  return ri;
}
function _checkRankUp(prev, now){
  const R = window.POWER_RANKS;
  if(!R || !prev || !now) return;
  const pa = Math.round(prev.worthUsd), pb = Math.round(now.worthUsd);
  const a = _rankIndex(pa), b = _rankIndex(pb);
  if(b <= a) return;
  queueTakeover(() => showRankUp(R[a], R[b], R[b + 1], pa, pb, now.figs));
}
function showRankUp(from, to, next, pa, pb, figs){
  return new Promise(resolve => {
    if(!_fxMotion() || !from || !to) return resolve(false);
    const imgs = [from.img, to.img].map(src => { const im = new Image(); im.decoding = 'async'; im.src = src; return im; });
    const ready = Promise.all(imgs.map(im => im.decode ? im.decode().catch(() => { throw 0; }) : new Promise((ok, no) => { im.onload = ok; im.onerror = no; })));
    Promise.race([ready, new Promise((_, no) => setTimeout(no, 5000))]).then(() => {
      const ov = document.createElement('div');
      ov.id = 'rank-up';
      ov.setAttribute('role', 'status');
      const pct = next ? Math.max(4, Math.min(100, (pb - to.min) / (next.min - to.min) * 100)) : 100;
      ov.innerHTML = '<div class="ru-por"><img class="ru-cur" src="' + from.img + '" alt=""><img class="ru-new" src="' + to.img + '" alt=""></div>'
        + '<div class="ru-band"><img src="' + from.img + '" alt=""><i></i></div><div class="ru-white"></div>'
        + '<div class="ru-big">Rank Up!!</div>'
        + '<div class="ru-panel">'
        +   '<div class="ru-row" style="--i:0"><span>Rank</span><span><s>' + esc(from.name) + ' &#9654;</s> <b>' + esc(to.name) + '</b></span></div>'
        +   '<div class="ru-row" style="--i:1"><span>Power level</span><span><s>' + pa.toLocaleString() + ' &#9654;</s> <b class="ru-pl">' + pa.toLocaleString() + '</b></span></div>'
        +   '<div class="ru-row" style="--i:2"><span>Figures owned</span><b>' + figs + '</b></div>'
        +   '<div class="ru-row" style="--i:3"><span>Next rank</span><span>' + (next ? esc(next.name) + ' at <b>' + next.min.toLocaleString() + '</b>' : '<b>Top rank reached</b>') + '</span></div>'
        +   '<div class="ru-bar" style="--pct:' + pct.toFixed(1) + '%"><i></i></div>'
        + '</div><div class="ru-hint">Tap to close</div>';
      document.body.appendChild(ov);
      const timers = [];
      let done = false;
      const finish = () => {
        if(done) return; done = true;
        timers.forEach(clearTimeout);
        document.removeEventListener('keydown', onKey, true);
        ov.classList.add('out');
        setTimeout(() => { ov.remove(); resolve(true); }, 320);
      };
      const onKey = e => { if(e.key === 'Escape'){ e.stopPropagation(); finish(); } };
      requestAnimationFrame(() => ov.classList.add('go'));
      timers.push(setTimeout(() => ov.classList.add('s2'), 1250));
      timers.push(setTimeout(() => ov.classList.add('s3'), 2000));
      timers.push(setTimeout(() => {
        const el = ov.querySelector('.ru-pl'); let k = 0;
        const tick = () => { if(done || !el) return; k++; el.textContent = Math.round(pa + (pb - pa) * k / 20).toLocaleString(); if(k < 20) timers.push(setTimeout(tick, 35)); };
        tick();
      }, 3100));
      timers.push(setTimeout(finish, 9000));
      ov.addEventListener('click', finish);
      document.addEventListener('keydown', onKey, true);
    }).catch(() => resolve(false));
  });
}

// ── Kid Goku on the Nimbus: back to top ──
(function(){
  const btn = document.createElement('button');
  btn.id = 'nimbus-top';
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Back to top');
  btn.title = 'Back to top';
  btn.innerHTML = '<img src="img/opt/nimbus-goku-240.webp" alt="" draggable="false">';
  document.body.appendChild(btn);
  let flying = false;
  const sync = () => { if(!flying) btn.classList.toggle('show', window.scrollY > 1400); };
  window.addEventListener('scroll', sync, {passive: true});
  sync();
  btn.addEventListener('click', () => {
    if(flying) return;
    const jump = () => window.scrollTo({top: 0, behavior: 'auto'}); // the page is very long: jump, don't glide
    if(!_fxMotion()){ jump(); return; }
    flying = true;
    btn.classList.add('fly');
    setTimeout(jump, 420);
    setTimeout(() => { btn.classList.remove('fly', 'show'); flying = false; sync(); }, 780);
  });
})();

// ── More filters: fold the second filter row away (desktop) ──────────
// Closed on every visit, like the Top 10. Opens by itself if one of the
// hidden filters is already in use, and shows how many are in use.
(function(){
  const controls = document.getElementById('controls');
  const btn = document.getElementById('more-filters-toggle');
  const badge = document.getElementById('mf-count');
  if(!controls || !btn) return;
  const HIDDEN = ['filter-year','filter-saga','filter-type','min-secondary','max-secondary'];
  const active = () => HIDDEN.filter(id => { const el = document.getElementById(id); return el && el.value; }).length;
  // When the second row is open (desktop), the button itself moves into the
  // empty spot at the end of that row, next to Sort, and slides there; closing
  // slides it back to the count line.
  const home = btn.parentElement;
  const wide = window.matchMedia('(min-width:901px)');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  function setOpen(open, slide){
    const before = btn.getBoundingClientRect();
    controls.classList.toggle('more-closed', !open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    const target = (open && wide.matches) ? controls : home;
    if(btn.parentElement !== target){
      target.appendChild(btn);
      btn.classList.toggle('in-grid', target === controls);
      const after = btn.getBoundingClientRect();
      if(slide && !still.matches && before.width && btn.animate){
        btn.animate([{transform: 'translate(' + (before.left - after.left) + 'px,' + (before.top - after.top) + 'px)'}, {transform: 'none'}],
          {duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)'});
      }
    }
  }
  wide.addEventListener && wide.addEventListener('change', () => setOpen(!controls.classList.contains('more-closed'), false));
  function refresh(){
    const n = active();
    if(badge){ badge.hidden = n === 0; badge.textContent = n || ''; }
    return n;
  }
  setOpen(false);
  btn.addEventListener('click', () => setOpen(controls.classList.contains('more-closed'), true));
  controls.addEventListener('input', refresh);
  controls.addEventListener('change', refresh);
  controls.addEventListener('click', () => setTimeout(refresh, 0));
  // Filters restored from the address bar or set by a link (saga banner etc.).
  setTimeout(() => { if(refresh() > 0) setOpen(true); }, 0);
  window._moreFiltersSync = () => { if(refresh() > 0) setOpen(true); };
  window.addEventListener('load', window._moreFiltersSync);
})();

// Collection Progress album: tapping a figure opens it.
(function(){
  const list = document.getElementById('sc-list');
  if(!list) return;
  list.addEventListener('click', e => {
    const own = e.target.closest && e.target.closest('.sc-own[data-own-id]');
    if(own){
      e.stopPropagation();
      const id = +own.dataset.ownId;
      toggleOwn(id);
      // keep the Own buttons in the figure table in step
      const on = isOwned(id);
      document.querySelectorAll('.own-btn[data-fig-id="' + id + '"]').forEach(btn => {
        btn.classList.toggle('is-owned', on);
        btn.setAttribute('aria-pressed', on);
        const l = btn.querySelector('.btn-label');
        if(l) l.textContent = on ? 'Owned' : 'Own';
        btn.title = on ? 'Remove from collection' : 'Mark as owned';
      });
      if(typeof refreshOwnExtras === 'function') refreshOwnExtras(id);
      return;
    }
    const b = e.target.closest && e.target.closest('.sc-fig[data-fig-id]');
    if(b) openFigure(b.dataset.figId);
  });
})();

// ── Saga pictures, saga banner, gallery shelf ─────────────────────────
// Each saga lists [file, caption]; files live in img/ as <file>.jpg.
// Only pictures that really belong to that saga go here.
const SAGA_ART = {
  "Emperor Pilaf Saga": [["saga-dragon-ball-1","Goku meets Bulma"],["saga-dragon-ball-2","Master Roshi's Kamehameha"],["saga-dragon-ball-3","Yamcha vs. Goku"],["art-bulma-goku-drive","Art by Akira Toriyama"],["art-dragon-ball-promo","Art by Akira Toriyama"],["art-bulma-bike-color","Art by Akira Toriyama"],["art-tori-pilaf-castle","Emperor Pilaf's castle · Toriyama art"],["art-tori-shenron-ride","Goku and friends ride Shenron · Toriyama art"]],
  "21st Tenkaichi Budokai Saga": [["saga-21st-budokai-1","Krillin and Jackie Chun"],["saga-21st-budokai-2","Milk delivery training"],["saga-21st-budokai-3","Jackie Chun's Sleepy Boy Technique"],["saga-21st-budokai-4","Goku vs. Giran"],["saga-21st-budokai-5","Giran's Merry-Go-Round Gum"],["art-tori-goku-krillin","Goku and Krillin · Toriyama art"],["art-tori-roshi-kamehameha","Master Roshi's Kamehameha · Toriyama art"]],
  "Red Ribbon Army Saga": [["saga-red-ribbon-1","The Red Ribbon Army flag"],["saga-red-ribbon-2","Goku kicks Colonel Silver"],["saga-red-ribbon-3","General Blue"],["saga-red-ribbon-4","Mercenary Tao attacks Goku"],["saga-red-ribbon-5","Goku vs. Mercenary Tao"],["saga-red-ribbon-6","Commander Red, Staff Officer Black and General Blue"],["saga-red-ribbon-7","Goku vs. Major Metallitron"],["art-tori-muscle-tower","Goku at Muscle Tower · Toriyama art"],["art-tori-tao-pai-pai","Mercenary Tao rides his pillar · Toriyama art"]],
  "Fortuneteller Baba Saga": [["saga-baba-1b","Spike the Devil Man"],["saga-baba-2","Goku vs. Grandpa Gohan"],["saga-baba-3b","Goku reunites with Grandpa Gohan"],["saga-baba-4","Goku and Grandpa Gohan"],["saga-baba-5","Grandpa Gohan"],["saga-baba-6","The Pilaf Machine"]],
  "22nd Tenkaichi Budokai Saga": [["saga-22nd-budokai-1","Tien vs. Jackie Chun"],["saga-22nd-budokai-2","Tien's Tri-Beam"],["saga-22nd-budokai-3","Tien breaks Yamcha's leg"],["saga-22nd-budokai-4","Krillin vs. Chiaotzu"],["saga-22nd-budokai-5","Master Shen and his students"],["saga-22nd-budokai-6","Chiaotzu's telekinesis"]],
  "King Piccolo Saga": [["saga-piccolo-daimao-1","Goku confronts King Piccolo"],["saga-piccolo-daimao-2","King Piccolo on his throne"],["saga-piccolo-daimao-3","The Evil Containment Wave"],["art-toriyama-24","Art by Akira Toriyama"],["saga-piccolo-daimao-4","King Piccolo regains his youth"],["saga-piccolo-daimao-5","Goku finds Krillin"],["saga-piccolo-daimao-6","Cymbal vs. Yajirobe"],["art-tori-king-piccolo","King Piccolo · Toriyama art"]],
  "23rd Tenkaichi Budokai Saga": [["saga-23rd-budokai-1","Goku vs. Piccolo Jr."],["saga-23rd-budokai-2b","Goku arrives, all grown up"],["saga-23rd-budokai-3b","Piccolo Jr. reflects the Evil Containment Wave"],["saga-23rd-budokai-4","Tien vs. Cyborg Tao"],["saga-23rd-budokai-5","Hero's Exploding Wave"]],
  "Saiyan Saga": [["saga-saiyan-1","Gohan's rage against Raditz"],["saga-saiyan-2","Beam struggle with Vegeta"],["saga-saiyan-3","It's over 9000!"],["saga-saiyan-4","Great Ape Gohan"],["saga-saiyan-5","The Special Beam Cannon"],["saga-saiyan-6","Nappa vs. Piccolo and Krillin"],["saga-saiyan-7","Vegeta and Nappa"],["art-tori-goku-gohan-nimbus","Goku and Gohan on the Nimbus · Toriyama art"]],
  "Namek Saga": [["saga-namek-1b","Goku turns Super Saiyan"],["saga-namek-2","Goku vs. Frieza"],["saga-namek-3","Porunga is summoned"],["saga-namek-4","Captain Ginyu's body change"],["art-img-6340","Art by Akira Toriyama"],["art-tori-frieza","Frieza · Toriyama art"],["art-tori-frieza-army","Dodoria, Frieza and Zarbon · Toriyama art"],["art-tori-ginyu-pose","The Ginyu Force pose · Toriyama art"]],
  "Android Saga": [["saga-android-1b","Goku shows off Instant Transmission"],["saga-android-2","Future Trunks slices Frieza"],["saga-android-3b","Android 18 vs. Vegeta"],["saga-cell-1","Cell absorbs Android 17"],["saga-cell-2b","Super Saiyan 2 Gohan vs. Perfect Cell"],["art-trunks","Art by Akira Toriyama"],["art-cell","Art by Akira Toriyama"]],
  "Cell Saga": [["saga-cell-1","Cell absorbs Android 17"],["saga-cell-2b","Super Saiyan 2 Gohan vs. Perfect Cell"],["saga-cell-3b","The Cell Juniors"],["saga-cell-4b","Goku vs. Cell"],["saga-cell-5b","The Father-Son Kamehameha"],["art-cell","Art by Akira Toriyama"],["art-tori-perfect-cell","Perfect Cell · Toriyama art"],["art-tori-ssj-gohan","Super Saiyan Gohan · Toriyama art"]],
  "Buu Saga": [["saga-buu-1b","Majin Vegeta"],["saga-buu-2b","Goku vs. Majin Vegeta"],["saga-buu-3b","Super Saiyan 3 Goku vs. Majin Buu"],["saga-buu-4b","The Fusion Dance"],["saga-buu-5b","Vegito"],["saga-buu-6b","Kid Buu's Super Kamehameha"],["art-buu-vs-saiyans","Art by Akira Toriyama"],["art-tori-goku-vs-majin-vegeta","Goku vs. Majin Vegeta · Toriyama art"],["art-tori-buu-team","The Buu saga team · Toriyama art"]],
  "Beerus Saga": [["saga-beerus-r1","Beerus vs. Super Saiyan God Goku"],["saga-beerus-r2","Beerus stops Goku's punch"],["saga-beerus-r3","Beerus's Sphere of Destruction"],["saga-beerus-r4","Beerus and Whis"],["saga-beerus-r5","Super Saiyan Goku faces Beerus"],["saga-beerus-r6","Beerus gets serious"],["saga-beerus-r7","Super Saiyan God Goku"],["saga-beerus-r8","Goku's Kamehameha"]],
  "Resurrection F Saga": [["saga-resurrection-f-r1","Frieza returns"],["saga-resurrection-f-r2","Frieza arrives on Earth"],["saga-resurrection-f-r3","Goku and Vegeta train under Whis"],["saga-resurrection-f-r4","Goku vs. Vegeta in training"],["saga-resurrection-f-r5","Super Saiyan Blue"],["saga-resurrection-f-r6","Earth's defenders gather"],["saga-resurrection-f-r7","Gohan powers up"],["saga-resurrection-f-r8","Frieza takes aim"]],
  "Future Saga": [["saga-future-1b","Goku Black arrives"],["saga-future-2","Goku Black vs. Goku"],["saga-future-3b","Father-Son Galick Gun"],["saga-future-4","Vegito vs. Zamasu"],["saga-future-5","Goku Black"],["saga-future-6","Zamasu in Goku's body"]],
  "Tournament of Power Saga": [["saga-tournament-of-power-1","Ultra Instinct Goku punches Jiren"],["saga-tournament-of-power-2","Jiren at full power"],["saga-tournament-of-power-3","Goku vs. Jiren"],["saga-tournament-of-power-4","Goku and Frieza's final attack"],["saga-tournament-of-power-5","Team Universe 7"],["saga-tournament-of-power-6","Vegeta's Final Flash"],["saga-tournament-of-power-7","Super Saiyan Blue Kaio-ken"]],
  "Movies Saga": [["saga-movies-1","Broly"],["saga-movies-2","Super Gogeta"],["saga-movies-3","Gogeta Blue"],["saga-movies-4","Broly charges"],["saga-movies-5","Super Saiyan Goku vs. Cooler"],["saga-movies-6","Orange Piccolo"],["saga-movies-7","Cell Max"],["saga-bardock-2","Bardock reaches out"],["saga-bardock-4","Bardock charges Frieza's army"],["saga-bardock-5","Bardock's Full Power Energy Wave"],["saga-bardock-6","Bardock fights back"]],
  "Bardock Saga": [["saga-bardock-1","Great Ape Shugesh"],["saga-bardock-2","Bardock reaches out"],["saga-bardock-3","Frieza's Supernova"],["saga-bardock-4","Bardock charges Frieza's army"],["saga-bardock-5","Bardock's Full Power Energy Wave"],["saga-bardock-6","Bardock fights back"]],
  "Daima Saga": [["saga-daima-1","Toriyama's Daima character art"],["saga-daima-2","Toriyama's Daima villains"],["saga-daima-3","Dragon Ball Daima"],["saga-daima-4","Toriyama's Mini Goku design"],["saga-daima-5","The Daima crew"],["saga-daima-6","Super Giant Gomah"],["saga-daima-7","Glorio powers up"]],
  "Black Star Dragon Ball Saga": [["saga-blackstar-1b","Ultimate Shenron"],["saga-blackstar-2","Goku ready to fight"],["saga-blackstar-3","Goku and Uub"],["art-gt-trio","Art by Akira Toriyama"],["saga-blackstar-4","Goku vs. General Rilldo"],["saga-blackstar-5","Goku vs. Ledgic"]],
  "Baby Saga": [["saga-baby-1b","Goku vs. Baby Vegeta"],["saga-baby-2b","Super Saiyan 4 Goku"],["saga-baby-3","Super Baby Vegeta"],["saga-baby-4","Super Saiyan 4 Goku's 10x Kamehameha"],["saga-baby-5","Pan stops Golden Great Ape Baby"],["saga-baby-6","Golden Great Ape Baby defeated"]],
  "Super 17 Saga": [["saga-super-17-1b","Super 17 overpowers Goku"],["saga-super-17-2b","Super Dragon Fist"],["saga-super-17-3b","Super Saiyan Goku vs. Super 17"],["saga-super-17-4","Hell's Flash"],["saga-super-17-5","Dr. Myuu"]],
  "Shadow Dragon Saga": [["saga-shadow-dragon-1b","Gogeta deflects the Negative Karma Ball"],["saga-shadow-dragon-2b","Syn Shenron swallows the Dragon Balls"],["saga-shadow-dragon-3b","Goku and Pan vs. Haze Shenron"],["saga-shadow-dragon-4b","Super Saiyan 4 Gogeta's Big Bang Kamehameha"],["saga-shadow-dragon-5","Super Saiyan 4 Gogeta"],["saga-shadow-dragon-6","The final farewell"],["saga-shadow-dragon-7","Rage Shenron's Bolt Barrage"]],
  "Super Dragon Ball Heroes Saga": [["saga-heroes-1","The Prison Planet cast"],["saga-heroes-2","Vegito Blue"],["saga-heroes-3","Hearts vs. Gogeta"]],
  "Dragon Ball Legends Saga": [["saga-legends-1","Dragon Ball Legends"],["saga-legends-2","Shallot"],["saga-legends-3",""]]
};
// Width ÷ height of every saga picture, so the banner can work out how many
// fit before any of them have loaded. Regenerate when pictures are added.
const SAGA_AR = {"saga-beerus-r1":1.78,"saga-beerus-r2":1.78,"saga-beerus-r3":1.78,"saga-beerus-r4":1.78,"saga-beerus-r5":1.78,"saga-beerus-r6":1.78,"saga-beerus-r7":1.78,"saga-beerus-r8":1.78,"saga-resurrection-f-r1":1.78,"saga-resurrection-f-r2":1.78,"saga-resurrection-f-r3":1.78,"saga-resurrection-f-r4":1.78,"saga-resurrection-f-r5":1.78,"saga-resurrection-f-r6":1.78,"saga-resurrection-f-r7":1.78,"saga-resurrection-f-r8":1.78,"art-bulma-bike-color":1.11,"art-bulma-goku-drive":1.65,"art-buu-vs-saiyans":2.5,"art-cell":0.73,"art-dragon-ball-promo":1.45,"art-gt-trio":2.02,"art-img-6340":0.7,"art-toriyama-24":0.68,"art-trunks":0.85,"saga-21st-budokai-1":1.34,"saga-21st-budokai-2":1.34,"saga-21st-budokai-3":1.34,"saga-21st-budokai-4":1.33,"saga-21st-budokai-5":1.34,"saga-22nd-budokai-1":1.33,"saga-22nd-budokai-2":1.33,"saga-22nd-budokai-3":1.33,"saga-22nd-budokai-4":1.33,"saga-22nd-budokai-5":1.33,"saga-22nd-budokai-6":1.34,"saga-23rd-budokai-1":1.33,"saga-23rd-budokai-2b":1.33,"saga-23rd-budokai-3b":1.33,"saga-23rd-budokai-4":1.33,"saga-23rd-budokai-5":1.33,"saga-android-1b":1.33,"saga-android-2":1.33,"saga-android-3b":1.33,"saga-baba-1b":1.33,"saga-baba-2":1.34,"saga-baba-3b":1.33,"saga-baba-4":1.33,"saga-baba-5":1.33,"saga-baba-6":1.34,"saga-baby-1b":1.33,"saga-baby-2b":1.33,"saga-baby-3":1.33,"saga-baby-4":1.33,"saga-baby-5":1.33,"saga-baby-6":1.33,"saga-bardock-1":1.33,"saga-bardock-2":1.33,"saga-bardock-3":1.33,"saga-bardock-4":1.33,"saga-bardock-5":1.33,"saga-bardock-6":1.33,"saga-beerus-1":1.78,"saga-beerus-2b":1.78,"saga-beerus-3":1.77,"saga-beerus-4":1.78,"saga-beerus-5":1.78,"saga-beerus-6":1.79,"saga-blackstar-1b":1.33,"saga-blackstar-2":1.33,"saga-blackstar-3":1.33,"saga-blackstar-4":1.78,"saga-blackstar-5":1.33,"saga-buu-1b":1.34,"saga-buu-2b":1.78,"saga-buu-3b":1.78,"saga-buu-4b":1.78,"saga-buu-5b":1.78,"saga-buu-6b":1.78,"saga-cell-1":1.33,"saga-cell-2b":1.33,"saga-cell-3b":1.33,"saga-cell-4b":1.33,"saga-cell-5b":1.33,"saga-daima-1":1.03,"saga-daima-2":2.17,"saga-daima-3":1.78,"saga-daima-4":0.69,"saga-daima-5":1.78,"saga-daima-6":1.78,"saga-daima-7":1.78,"saga-dragon-ball-1":1.34,"saga-dragon-ball-2":1.33,"saga-dragon-ball-3":1.34,"saga-future-1b":1.78,"saga-future-2":1.78,"saga-future-3b":1.73,"saga-future-4":1.78,"saga-future-5":1.78,"saga-future-6":1.78,"saga-heroes-1":1.95,"saga-heroes-2":1.9,"saga-heroes-3":1.78,"saga-legends-1":1.78,"saga-legends-2":1.78,"saga-legends-3":1.84,"saga-movies-1":1.78,"saga-movies-2":1.33,"saga-movies-3":1.78,"saga-movies-4":1.78,"saga-movies-5":1.84,"saga-movies-6":1.78,"saga-movies-7":1.78,"saga-namek-1b":1.33,"saga-namek-2":1.25,"saga-namek-3":1.34,"saga-namek-4":1.78,"saga-piccolo-daimao-1":1.33,"saga-piccolo-daimao-2":1.34,"saga-piccolo-daimao-3":1.33,"saga-piccolo-daimao-4":1.33,"saga-piccolo-daimao-5":1.33,"saga-piccolo-daimao-6":1.33,"saga-red-ribbon-1":1.34,"saga-red-ribbon-2":1.34,"saga-red-ribbon-3":1.33,"saga-red-ribbon-4":1.33,"saga-red-ribbon-5":1.33,"saga-red-ribbon-6":1.34,"saga-red-ribbon-7":1.34,"saga-resurrection-f-1":1.77,"saga-resurrection-f-2":1.77,"saga-resurrection-f-3":1.77,"saga-resurrection-f-4":1.78,"saga-resurrection-f-5":1.85,"saga-resurrection-f-6":1.78,"saga-saiyan-1":1.33,"saga-saiyan-2":1.33,"saga-saiyan-3":1.33,"saga-saiyan-4":1.33,"saga-saiyan-5":1.33,"saga-saiyan-6":1.33,"saga-saiyan-7":1.33,"saga-shadow-dragon-1b":1.33,"saga-shadow-dragon-2b":1.36,"saga-shadow-dragon-3b":1.33,"saga-shadow-dragon-4b":1.33,"saga-shadow-dragon-5":1.33,"saga-shadow-dragon-6":1.33,"saga-shadow-dragon-7":1.47,"saga-super-17-1b":1.33,"saga-super-17-2b":1.33,"saga-super-17-3b":1.48,"saga-super-17-4":1.33,"saga-super-17-5":1.33,"saga-tournament-of-power-1":1.78,"saga-tournament-of-power-2":1.78,"saga-tournament-of-power-3":1.78,"saga-tournament-of-power-4":1.78,"saga-tournament-of-power-5":1.78,"saga-tournament-of-power-6":1.75,"saga-tournament-of-power-7":1.75,"art-tori-pilaf-castle":0.68,"art-tori-shenron-ride":1.2,"art-tori-muscle-tower":0.94,"art-tori-tao-pai-pai":0.77,"art-tori-goku-krillin":0.78,"art-tori-roshi-kamehameha":0.67,"art-tori-king-piccolo":0.89,"art-tori-goku-gohan-nimbus":0.66,"art-tori-frieza-army":2.28,"art-tori-frieza":1.07,"art-tori-ginyu-pose":1.83,"art-tori-perfect-cell":0.71,"art-tori-ssj-gohan":0.63,"art-tori-goku-vs-majin-vegeta":0.73,"art-tori-buu-team":2.86,"art-tori-grandpa-gohan":0.6,"art-tori-yamcha-puar":0.67,"art-tori-launch":1.28,"art-tori-bulma-bike":0.74,"art-tori-kid-goku":1.04,"art-tori-imperfect-cell":1.19,"art-tori-goku-vs-frieza":1.84,"art-tori-world-map":1.9,"art-tori-shenron-frame":0.84,"art-tori-red-dragon":0.98,"art-tori-dragon-power-pole":0.73,"art-tori-shenron":0.97,"art-tori-dragon-jeep":0.67,"art-tori-blue-jeep":2.13,"art-tori-yellow-jeep":1.09,"art-tori-green-jeep":1.14,"art-tori-red-van":1.19,"art-tori-kamehameha":0.76,"art-tori-ssj-flying":1.18,"art-tori-ssj-goku":0.74,"art-tori-flying-punch":1.97,"art-tori-goku-gohan-punch":1.17,"art-tori-goku-gohan-flying":1.01,"art-tori-goku-vegeta":0.69,"art-tori-z-fighters-row":1.65,"art-tori-goku-namek":0.78,"art-tori-goku-charging":0.72,"art-tori-goku-umbrella":0.87,"art-tori-spirit-bomb":1.02,"art-tori-kame-house-truck":1.5,"art-tori-blue-car":0.97,"art-tori-power-pole":0.7,"art-bulma-nimbus":0.79,"art-pirate-goku":0.89,"art-z-trio-sunburst":0.66,"art-capsule-corp-race":1.01,"art-reaching-for-grail":0.78,"art-gang-card":0.75,"art-toriyama-46":0.73,"art-scooter-saiyans":1.79,"art-goku-gaming":0.8,"art-flying-formation":1.9,"art-z-fighters-lineup":0.7,"art-goku-dragon-bird":0.75};
// Toriyama pieces shown in the gallery (rank pictures and the four
// achievement-only pieces are left out so they stay rewards).
const GALLERY_ART = ["art-333992", "art-bulma-bike-color", "art-bulma-goku-drive", "art-buu-vs-saiyans", "art-capsule-corp-race", "art-cell", "art-dragon-ball-promo", "art-f1-car", "art-flying-formation", "art-flying-formation-cyan", "art-gang-card", "art-goku-army-bike", "art-goku-astronaut", "art-goku-dragon-bird", "art-goku-gaming", "art-gt-trio", "art-img-6340", "art-original-gang", "art-pirate-goku", "art-scooter-saiyans", "art-toriyama-23", "art-toriyama-24", "art-toriyama-41", "art-toriyama-46", "art-toriyama-50", "art-toriyama-57", "art-toriyama-58", "art-toriyama-59", "art-toriyama-74", "art-toriyama-76", "art-toriyama-83", "art-toriyama-99", "art-tournament-of-power", "art-trunks", "art-z-fighters-lineup", "art-z-trio-sunburst", "art-tori-grandpa-gohan", "art-tori-yamcha-puar", "art-tori-launch", "art-tori-bulma-bike", "art-tori-kid-goku", "art-tori-imperfect-cell", "art-tori-goku-vs-frieza", "art-tori-world-map", "art-tori-shenron-frame", "art-tori-red-dragon", "art-tori-dragon-power-pole", "art-tori-shenron", "art-tori-dragon-jeep", "art-tori-blue-jeep", "art-tori-yellow-jeep", "art-tori-green-jeep", "art-tori-red-van", "art-tori-kamehameha", "art-tori-ssj-flying", "art-tori-ssj-goku", "art-tori-flying-punch", "art-tori-goku-gohan-punch", "art-tori-goku-gohan-flying", "art-tori-goku-vegeta", "art-tori-z-fighters-row", "art-tori-goku-namek", "art-tori-goku-charging", "art-tori-goku-umbrella", "art-tori-spirit-bomb", "art-tori-kame-house-truck", "art-tori-blue-car", "art-tori-power-pole", "manga-spine.png"];
const _artSrc = f => 'img/' + f + (/\.\w+$/.test(f) ? '' : '.jpg');
// Small copy (420px tall, WebP) for the shelf and saga banner; the full picture
// only loads in the viewer. Falls back to the full picture if a copy is missing.
const _artThumb = f => 'img/opt/thumb/' + String(f).replace(/\.\w+$/, '') + '.webp';
const _thumbFallback = f => ' onerror="this.onerror=null;this.src=\'' + _artSrc(f) + '\'"';
// One flat list for the shelf and the viewer: Toriyama art first, then the sagas in filter order.
let GALLERY = null;
function buildGallery(){
  if(GALLERY) return GALLERY;
  const seen = new Set(), list = [];
  GALLERY_ART.forEach(f => { seen.add(f); list.push({f, group: 'Akira Toriyama art', cap: ''}); });
  const order = (typeof SAGAS !== 'undefined' ? SAGAS : Object.keys(SAGA_ART));
  order.forEach(sg => (SAGA_ART[sg] || []).forEach(([f, cap]) => {
    if(seen.has(f)) return;
    seen.add(f);
    list.push({f, group: sg, cap: cap || ''});
  }));
  GALLERY = list;
  return list;
}
function openGalView(file){
  const list = buildGallery(), box = document.getElementById('gal-view');
  if(!box) return;
  let i = Math.max(0, list.findIndex(g => g.f === file));
  const img = document.getElementById('gv-img'), cap = document.getElementById('gv-cap');
  const show = () => {
    const g = list[i];
    // Saga pictures have a sharper copy for this full-size view (name-hd.jpg);
    // if it is missing the normal picture is shown instead.
    const hd = /^saga-/.test(g.f) ? 'img/' + g.f + '-hd.jpg' : '';
    img.onerror = hd ? () => { img.onerror = null; img.src = _artSrc(g.f); } : null;
    img.src = hd || _artSrc(g.f);
    img.alt = (g.cap || g.group);
    cap.innerHTML = esc(g.cap || g.group) + '<small>' + (g.cap ? esc(g.group) + ' &middot; ' : '') + (i + 1) + ' of ' + list.length + '</small>';
  };
  const step = n => { i = (i + n + list.length) % list.length; show(); };
  const close = () => { box.hidden = true; img.onerror = null; img.src = ''; document.removeEventListener('keydown', onKey, true); };
  const onKey = e => {
    if(e.key === 'Escape'){ e.stopPropagation(); close(); }
    else if(e.key === 'ArrowRight') step(1);
    else if(e.key === 'ArrowLeft') step(-1);
  };
  document.getElementById('gv-prev').onclick = e => { e.stopPropagation(); step(-1); };
  document.getElementById('gv-next').onclick = e => { e.stopPropagation(); step(1); };
  document.getElementById('gv-close').onclick = e => { e.stopPropagation(); close(); };
  img.onclick = e => { e.stopPropagation(); step(1); };
  box.onclick = close;
  let tx = null;
  box.ontouchstart = e => { tx = e.touches[0].clientX; };
  box.ontouchend = e => {
    if(tx === null) return;
    const dx = e.changedTouches[0].clientX - tx; tx = null;
    if(Math.abs(dx) > 45) step(dx < 0 ? 1 : -1);
  };
  document.addEventListener('keydown', onKey, true);
  show();
  box.hidden = false;
}
function initArtShelf(){
  const row = document.getElementById('as-row');
  if(!row || row.childElementCount) return;
  const list = buildGallery();
  let html = '', group = null;
  list.forEach(g => {
    if(g.group !== group){ group = g.group; html += '<div class="as-chap" title="' + esc(group) + '"><span>' + esc(group) + '</span></div>'; }
    html += '<button type="button" class="as-item' + (/spine/.test(g.f) ? ' as-wide' : '') + '" data-g="' + esc(g.f) + '" title="' + esc(g.cap || g.group) + '"><img loading="lazy" decoding="async" src="' + _artThumb(g.f) + '"' + _thumbFallback(g.f) + ' alt="' + esc(g.cap || g.group) + '"></button>';
  });
  row.innerHTML = html;
  const count = document.getElementById('as-count');
  if(count) count.textContent = list.length + ' pictures: Akira Toriyama art first, then every saga in order. Tap one to see it full size.';
  row.addEventListener('click', e => { const b = e.target.closest('.as-item'); if(b) openGalView(b.dataset.g); });
  // A picture that fails to load takes its frame with it instead of leaving an empty box.
  row.addEventListener('error', e => { const b = e.target.closest && e.target.closest('.as-item'); if(b) b.remove(); }, true);
  const nudge = dir => row.scrollBy({left: dir * row.clientWidth * .8, behavior: MOTION_OK() ? 'smooth' : 'auto'});
  const p = document.getElementById('as-prev'), n = document.getElementById('as-next');
  if(p) p.onclick = () => { holdShelf(); nudge(-1); };
  if(n) n.onclick = () => { holdShelf(); nudge(1); };
  startShelfDrift(row);
}
// Slow slideshow (2026-12-01): the shelf drifts on its own at a calm pace,
// back and forth end to end. It stops while the mouse is over it, for a few
// seconds after any touch, wheel or arrow press, while a picture is open,
// when the shelf is off screen or the tab is hidden, and never runs for
// people whose device asks for reduced motion. Snapping to each picture is
// switched off while it runs, or the browser would keep pulling it back.
let _shelfHoldUntil = 0;
function holdShelf(ms){ _shelfHoldUntil = performance.now() + (ms || 5000); }
function startShelfDrift(row){
  if(!MOTION_OK() || !window.requestAnimationFrame) return;
  const SPEED = 22;            // pixels per second
  let onScreen = false, hover = false, dir = 1, last = 0, acc = 0, edgeWait = 0;
  row.style.scrollSnapType = 'none';
  if('IntersectionObserver' in window) new IntersectionObserver(es => { onScreen = es[0].isIntersecting; }, {threshold: .3}).observe(row);
  else onScreen = true;
  row.addEventListener('mouseenter', () => { hover = true; });
  row.addEventListener('mouseleave', () => { hover = false; });
  ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(ev => row.addEventListener(ev, () => holdShelf(), {passive: true}));
  const gv = document.getElementById('gal-view');
  const tick = now => {
    const dt = last ? Math.min(now - last, 100) : 0; last = now;
    const paused = hover || !onScreen || document.hidden || now < _shelfHoldUntil || (gv && !gv.hidden);
    if(!paused && now >= edgeWait){
      acc += dir * SPEED * dt / 1000;
      const whole = acc < 0 ? Math.ceil(acc) : Math.floor(acc);
      if(whole){ row.scrollLeft += whole; acc -= whole; }
      const end = row.scrollWidth - row.clientWidth;
      if(dir > 0 && row.scrollLeft >= end - 1){ dir = -1; acc = 0; edgeWait = now + 2500; }
      else if(dir < 0 && row.scrollLeft <= 0){ dir = 1; acc = 0; edgeWait = now + 2500; }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initArtShelf); else initArtShelf();

let _sagaCardKey = null, _sagaCardPicks = {saga: null, seq: [], picks: []};
// Which pictures the banner shows. Each saga has its own shuffled order and a
// bookmark (kept in this browser). The banner shows as many as fit, starting
// at the bookmark, then the bookmark moves on by that many, so every picture
// gets its turn before any repeats.
function _sagaSeq(sg, art){
  const n = art.length, KEY = 'kuji.sagaRot.v1';
  let st = {};
  try{ st = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; }catch(e){ st = {}; }
  let rec = st[sg];
  if(!rec || !Array.isArray(rec.o) || rec.o.length !== n || rec.o.some(v => !(v >= 0 && v < n))){
    const o = Array.from({length: n}, (_, i) => i);
    for(let i = n - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
    rec = {o, p: 0};
  }
  const seq = rec.o.map((_, k) => art[rec.o[(rec.p + k) % n]]);
  const commit = k => { rec.p = (rec.p + k) % n; st[sg] = rec; try{ localStorage.setItem(KEY, JSON.stringify(st)); }catch(e){} };
  return {seq, commit};
}
// How many of these pictures fit side by side in `avail` pixels, at the size
// the stylesheet gives them (keep the numbers here in step with .sgc-pic img).
function _sagaFitCount(seq, avail){
  const vw = window.innerWidth, phone = vw <= 700;
  const H = phone ? 104 : 150, border = phone ? 6 : 8, overlap = 14;
  const maxW = phone ? 0.44 * vw : (vw <= 1100 ? Math.min(230, 0.24 * vw) : Math.min(290, 0.17 * vw));
  let used = 0, k = 0;
  for(const [f] of seq){
    const w = (String(f).indexOf('fig:') === 0 ? H : Math.min(maxW, H * (SAGA_AR[f] || 1.34))) + border;
    const next = used + w - (k ? overlap : 0);
    if(k >= 1 && next > avail) break;
    used = next; k++;
    if(k >= 8) break;
  }
  return Math.max(1, k);
}
function _sagaPicsHtml(picks, sg){
  return picks.map(([f, cap, src], k) => {
    const isFig = String(f).indexOf('fig:') === 0;
    return '<button type="button" class="sgc-pic' + (isFig ? ' sgc-figpic' : '') + '" style="--k:' + k + '" '
      + (isFig ? 'data-fig="' + esc(f.slice(4)) + '"' : 'data-g="' + esc(f) + '"')
      + ' title="' + esc(cap || sg) + '"><img src="' + esc(isFig ? src : _artThumb(f)) + '"' + (isFig ? '' : _thumbFallback(f)) + ' alt="' + esc(cap || sg) + '" decoding="async"></button>';
  }).join('');
}
function _sagaAvail(el){
  const cs = getComputedStyle(el), txt = el.querySelector('.sgc-text');
  const inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  if(cs.flexDirection === 'column' || !txt) return inner - 8;
  return inner - txt.getBoundingClientRect().width - (parseFloat(cs.columnGap) || 20) - 46;   // 46 = room for the orange slash and the tilt
}
// ── One banner, four kinds: Kuji set, character, saga, anime ──
// The most specific filter in use decides which banner shows (a set beats a
// character, a character beats a saga, a saga beats an anime), so there is
// never more than one banner above the figures.
function _bannerSubject(){
  const val = id => { const e = document.getElementById(id); return e ? e.value : ''; };
  const st = val('filter-set'), cq = val('character-input').trim(), sg = val('filter-saga'), an = val('filter-anime');
  if(st){ const rows = DATA.filter(d => d.set === st); if(rows.length) return {kind: 'set', key: 'set:' + st, title: st, rows}; }
  const cpq = parseCharQuery(cq);
  if(cpq && (cpq.char || cpq.form || cq.length >= 3)){
    const q = cq.toLowerCase(), rows = DATA.filter(d => figureMatchesCharQuery(d, cpq));
    if(rows.length) return {kind: 'char', key: 'char:' + q, title: cq, rows, q};
  }
  if(sg && SAGA_ART[sg] && SAGA_ART[sg].length){ const rows = DATA.filter(d => d.saga === sg); if(rows.length) return {kind: 'saga', key: sg, title: sg, rows}; }
  if(an){ const rows = DATA.filter(d => d.anime === an); if(rows.length) return {kind: 'anime', key: 'anime:' + an, title: an, rows}; }
  return null;
}
// The pictures each kind of banner draws from. Entries are [name, caption]
// for gallery art, or ['fig:<id>', caption, photo] for a figure's own photo.
function _bannerPool(sub){
  const figPic = d => ['fig:' + d.id, (d.prize ? prizeName(d) + ' · ' : '') + d.character, d.dbKujiImg];
  const figs = rows => rows.filter(d => d.dbKujiImg).map(figPic);
  if(sub.kind === 'saga') return SAGA_ART[sub.title].slice();
  if(sub.kind === 'set') return figs(sub.rows);
  const allArt = sagas => { const seen = new Set(), out = []; sagas.forEach(sn => (SAGA_ART[sn] || []).forEach(p => { if(!seen.has(p[0])){ seen.add(p[0]); out.push(p); } })); return out; };
  if(sub.kind === 'anime'){
    const order = (typeof SAGAS !== 'undefined' ? SAGAS : Object.keys(SAGA_ART));
    const mine = new Set(sub.rows.map(d => d.saga));
    const art = allArt(order.filter(sn => mine.has(sn)));
    return art.length ? art : figs(sub.rows);
  }
  // character: Akira Toriyama's own art of that character first (2026-12-01),
  // then the character's own figures, each one tap away from its
  // details, the most traded first (sales in the last 12 months, then value)
  // so the figures people collect most are the ones that fit in the banner.
  const val = d => (figureValueUsd(d) || {}).usd || 0;
  const byPopularity = sub.rows.slice().sort((x, y) => (figurePopularity(y) - figurePopularity(x)) || (val(y) - val(x)));
  // Art only joins the figures when a character has just 1-2 of them (Cole,
  // 2026-12-02): characters with plenty of figures show figures only.
  const cq = parseCharQuery(sub.title), art = (sub.rows.length <= 2 && cq && cq.char && !cq.form && CHAR_ART[cq.char]) || [];
  return art.map(f => [f, 'Akira Toriyama art']).concat(figs(byPopularity));
}
// Toriyama portraits shown first in a character's banner.
const CHAR_ART = {
  'Goku': ['art-tori-kid-goku'], 'Grandpa Gohan': ['art-tori-grandpa-gohan'], 'Yamcha': ['art-tori-yamcha-puar'], 'Puar': ['art-tori-yamcha-puar'],
  'Launch': ['art-tori-launch'], 'Bulma': ['art-tori-bulma-bike'], 'Cell': ['art-tori-imperfect-cell', 'art-tori-perfect-cell'],
  'King Piccolo': ['art-tori-king-piccolo'], 'Tao Pai Pai': ['art-tori-tao-pai-pai'], 'Frieza': ['art-tori-frieza'],
  'Captain Ginyu': ['art-tori-ginyu-pose'], 'Recoome': ['art-tori-ginyu-pose'], 'Burter': ['art-tori-ginyu-pose'], 'Jeice': ['art-tori-ginyu-pose'], 'Guldo': ['art-tori-ginyu-pose'],
  'Dodoria': ['art-tori-frieza-army'], 'Zarbon': ['art-tori-frieza-army'], 'Krillin': ['art-tori-goku-krillin'], 'Master Roshi': ['art-tori-roshi-kamehameha'],
  'Emperor Pilaf': ['art-tori-pilaf-castle'], 'Shenron': ['art-tori-shenron'],
};
let _bannerTimer = null;
function renderSagaCard(){
  const sub = _bannerSubject();
  // While a character is being typed, wait for a pause so the banner does not
  // redraw (and use up its rotation) on every keystroke.
  if(sub && sub.kind === 'char' && sub.key !== _sagaCardPicks.saga){
    clearTimeout(_bannerTimer);
    _bannerTimer = setTimeout(() => _drawBanner(_bannerSubject()), 450);
    return;
  }
  clearTimeout(_bannerTimer);
  _drawBanner(sub);
}
function _drawBanner(sub){
  const el = document.getElementById('saga-card');
  if(!el) return;
  const key = (sub ? sub.key : '') + '|' + displayCurrency;
  if(key === _sagaCardKey) return;
  _sagaCardKey = key;
  const pool = sub ? _bannerPool(sub) : [];
  if(!sub || !pool.length){ el.hidden = true; el.innerHTML = ''; _sagaCardPicks = {saga: null, seq: [], picks: []}; return; }
  const rows = sub.rows, sg = sub.title;
  const isNewSaga = _sagaCardPicks.saga !== sub.key;
  let rot = null;
  if(isNewSaga){
    // a character banner keeps its most-traded-first order instead of rotating
    rot = sub.kind === 'char' ? {seq: pool.slice(), commit: () => {}} : _sagaSeq(sub.key, pool);
    _sagaCardPicks = {saga: sub.key, seq: rot.seq, picks: rot.seq.slice(0, 1)};
  }
  const sets = new Set(rows.map(d => d.set)).size;
  let top = null, tv = 0, total = 0;
  rows.forEach(d => { const v = (figureValueUsd(d) || {}).usd || 0; total += v; if(v > tv){ tv = v; top = d; } });
  const money = usd => '~' + esc(formatCurrency(convertFromTo(usd, 'USD', displayCurrency), displayCurrency));
  const topLine = top
    ? '<br>Top: <button type="button" class="sgc-top" data-fig="' + top.id + '">' + esc(top.character) + '</button> <b>' + money(tv) + '</b>'
    : '';
  const TYPE = {masterlise: 'Masterlise', 'non-masterlise': 'Non-Masterlise', smsp: 'SMSP', '40th': '40th Anniversary'};
  const eyebrow = {saga: 'Now scanning', set: 'Now scanning · Kuji set', char: 'Now scanning · Character', anime: 'Now scanning · Anime'}[sub.kind];
  const subLine = sub.kind === 'set'
    ? '<b>' + rows.length + '</b> prize' + (rows.length === 1 ? '' : 's') + (rows[0].dateStr ? ' · ' + esc(rows[0].dateStr) : '') + (rows[0].type ? ' · ' + esc(TYPE[rows[0].type] || rows[0].type) : '')
      + topLine + (total ? '<br>Whole set: <b>' + money(total) + '</b>' : '')
    : '<b>' + rows.length + '</b> figure' + (rows.length === 1 ? '' : 's') + ' in <b>' + sets + '</b> set' + (sets === 1 ? '' : 's') + topLine;
  // backdrop: gallery art if the banner has any, otherwise the set's own poster
  const firstArt = _sagaCardPicks.seq.find(p => String(p[0]).indexOf('fig:') !== 0);
  const bg = firstArt ? _artSrc(firstArt[0]) : (rows.find(d => d.setImg) || {}).setImg || '';
  el.innerHTML = '<div class="sgc-bg"' + (bg ? ' style="background-image:url(\'' + esc(bg) + '\')"' : '') + '></div><div class="sgc-shade"></div><div class="sgc-slash"></div>'
    + '<div class="sgc-text"><div class="sgc-eyebrow">' + eyebrow + '</div><div class="sgc-title">' + esc(sg) + '</div>'
    + '<div class="sgc-sub">' + subLine + '</div></div>'
    + '<div class="sgc-pics"></div>';
  // Text first, then as many pictures as fit beside it (not a fixed three).
  el.hidden = false;
  const fit = _sagaFitCount(_sagaCardPicks.seq, _sagaAvail(el));
  if(rot) rot.commit(fit);
  _sagaCardPicks.picks = _sagaCardPicks.seq.slice(0, fit);
  el.querySelector('.sgc-pics').innerHTML = _sagaPicsHtml(_sagaCardPicks.picks, sg);
  el.onclick = e => {
    const pic = e.target.closest('.sgc-pic'), fig = e.target.closest('.sgc-top');
    if(pic && pic.dataset.fig && typeof openFigure === 'function') openFigure(+pic.dataset.fig);
    else if(pic) openGalView(pic.dataset.g);
    else if(fig && typeof openFigure === 'function') openFigure(+fig.dataset.fig);
  };
  el.hidden = false;
  if(isNewSaga){ el.classList.remove('sgc-in'); void el.offsetWidth; el.classList.add('sgc-in'); }
}

// When the window changes size the banner re-counts how many pictures fit
// (same pictures, same order; the bookmark does not move).
window.addEventListener('resize', () => {
  const el = document.getElementById('saga-card');
  if(!el || el.hidden || !_sagaCardPicks.saga || !_sagaCardPicks.seq.length) return;
  const fit = _sagaFitCount(_sagaCardPicks.seq, _sagaAvail(el));
  if(fit === _sagaCardPicks.picks.length) return;
  _sagaCardPicks.picks = _sagaCardPicks.seq.slice(0, fit);
  const box = el.querySelector('.sgc-pics');
  if(box) box.innerHTML = _sagaPicsHtml(_sagaCardPicks.picks, (el.querySelector('.sgc-title') || {}).textContent || '');
});

// ── Easter-egg: click the scouter logo for a random Toriyama panel ────
(function(){
  const modal = document.getElementById('art-modal');
  const close = document.getElementById('art-modal-close');
  const img   = document.getElementById('art-modal-img');
  const logo  = document.querySelector('.hero-logo');
  if(!modal || !logo) return;
  // Easter-egg carousel rotation. Tournament-of-Power removed — it's
  // now the Top 10 backdrop and would be redundant here. Added: the
  // Buu banner that was demoted from Top 10 (still on disk, finally
  // gets a home), the un-painted "gang with Roshi" piece (sister of
  // the painted footer-right image), the Z-fighters lineup, the
  // Capsule Corp racing car (Trunks + Bulma + Bulla), and Goku riding
  // the red dragon-bird. Latest additions: kid-Goku + bunny-Bulma on
  // the Capsule Corp AF4029 bike and Goku in WWII US-Army sergeant
  // kit on a wartime Harley — both straight from Toriyama's color
  // motorcycle series, reducing repetition in the rotation.
  const gallery = [
    'img/art-pirate-goku.jpg',
    'img/art-gt-trio.jpg',
    'img/art-flying-formation.jpg',
    'img/art-f1-car.jpg',
    'img/art-z-trio-sunburst.jpg',
    'img/art-scooter-saiyans.jpg',
    'img/art-dragon-ball-promo.jpg',
    'img/art-buu-vs-saiyans.jpg',
    'img/art-gang-card.jpg',
    'img/art-z-fighters-lineup.jpg',
    'img/art-capsule-corp-race.jpg',
    'img/art-goku-dragon-bird.jpg',
    'img/art-bulma-bike-color.jpg',
    'img/art-goku-army-bike.jpg',
    'img/art-goku-astronaut.jpg',
    'img/art-flying-formation-cyan.jpg',
    'img/art-trunks.jpg',

    // Bulk Toriyama art bucket (art.zip — May 2026 drop).
    'img/art-toriyama-23.jpg',
    'img/art-toriyama-24.jpg',
    'img/art-toriyama-41.jpg',
    'img/art-toriyama-46.jpg',
    'img/art-toriyama-50.jpg',
    'img/art-toriyama-57.jpg',
    'img/art-toriyama-58.jpg',
    'img/art-toriyama-59.jpg',
    'img/art-toriyama-74.jpg',
    'img/art-toriyama-76.jpg',
    'img/art-toriyama-83.jpg',
    'img/art-toriyama-99.jpg',
    'img/art-333992.jpg',
    'img/art-img-6340.jpg',
  ];
  let lastIdx = -1;
  function pick(){
    // Avoid showing the same image twice in a row.
    let i;
    do { i = Math.floor(Math.random() * gallery.length); } while(gallery.length > 1 && i === lastIdx);
    lastIdx = i;
    return gallery[i];
  }
  // Collector profile — recomputed on every open so fresh toggles
  // reflect immediately. Hidden when the user has nothing collected
  // yet so the first-time experience is still the art-only easter
  // egg. All helpers (figureValueUsd, convertFromTo, formatCurrency,
  // displayCurrency, DATA, collection, getOwnedCount) come from the
  // surrounding script scope.
  // Power level = what the owned figures are worth in US dollars (kept
  // in dollars whatever currency is on display, so ranks never shift
  // with exchange rates). Each rank starts at `min`.
  // Thresholds raised 2026-11-29: the whole catalogue is worth about
  // $52,700, so Ultra Instinct now takes more than half of it. Pictures are
  // anime frames only (never from a game), 1280 px wide.
  const POWER_RANKS = [
    {min: 0,     name: 'Earthling',                     img: 'img/rank-hd-1-earthling.jpg'},
    {min: 250,   name: 'Turtle School Student',         img: 'img/rank-hd-2-turtle-school.jpg'},
    {min: 750,   name: 'Z Fighter',                     img: 'img/rank-hd-3-z-fighter.jpg'},
    {min: 1500,  name: 'Saiyan Elite',                  img: 'img/rank-hd-4-saiyan-elite.jpg'},
    {min: 3000,  name: 'Super Saiyan',                  img: 'img/rank-hd-5b-super-saiyan.jpg'},
    {min: 5000,  name: 'Super Saiyan 2',                img: 'img/rank-hd-6-super-saiyan-2.jpg'},
    {min: 9001,  name: 'Super Saiyan 3 (over 9000!)',   img: 'img/rank-hd-7b-super-saiyan-3.jpg'},
    {min: 15000, name: 'Super Saiyan God',              img: 'img/rank-hd-8b-super-saiyan-god.jpg'},
    {min: 30000, name: 'Ultra Instinct',                img: 'img/rank-hd-9-ultra-instinct.jpg'},
  ];
  window.POWER_RANKS = POWER_RANKS; // the rank-up effect reads these
  function populateProfile(){
    const el = document.getElementById('art-modal-stats');
    if(!el) return;
    const money = (v, cur) => formatCurrency(convertFromTo(v, cur, displayCurrency), displayCurrency);
    const owned = (collection && collection.size) ? DATA.filter(d => collection.has(d.key)) : [];
    if(!owned.length){
      el.innerHTML = '<div class="pl-box"><div class="pl-label">Power level</div><div class="pl-value">—</div>'
        + '<div class="pl-rank">No reading yet</div>'
        + '<div class="pl-next">Tap the dragon ball button on any figure to mark it as owned. Your scouter reads the value of your collection and ranks it, from Earthling up to Ultra Instinct.</div></div>';
      el.hidden = false;
      return;
    }
    const n = d => getOwnedCount(d.key) || 1;
    let figs = 0, grails = 0, worthUsd = 0, ebayUsd = 0, ebayN = 0, mercJpy = 0, mercN = 0;
    const valued = [];
    owned.forEach(d => {
      const c = n(d);
      figs += c;
      if(d.isGrail) grails += c;
      const v = ownValueUsd(d);
      if(v && v.usd){ worthUsd += v.usd * c; valued.push({d, usd: v.usd, source: v.source}); }
      if(+d.ebay > 0){ ebayUsd += d.ebay * c; ebayN += c; }
      if(+d.mercari > 0){ mercJpy += d.mercari * c; mercN += c; }
    });
    // Sets in progress / complete.
    const sets = {};
    for(const d of DATA){
      const s = sets[d.set] || (sets[d.set] = {name: d.set, owned: 0, total: 0});
      s.total++;
      if(collection.has(d.key)) s.owned++;
    }
    const started = Object.values(sets).filter(s => s.owned > 0);
    const complete = started.filter(s => s.owned === s.total).length;
    const closest = started.filter(s => s.owned < s.total)
      .sort((a, b) => (a.total - a.owned) - (b.total - b.owned) || b.owned / b.total - a.owned / a.total)
      .slice(0, 3);
    // Power level and rank.
    const power = Math.round(worthUsd);
    let ri = 0;
    POWER_RANKS.forEach((r, i) => { if(power >= r.min) ri = i; });
    const rank = POWER_RANKS[ri], next = POWER_RANKS[ri + 1];
    const pct = next ? Math.max(3, Math.min(100, (power - rank.min) / (next.min - rank.min) * 100)) : 100;
    const nextLine = next
      ? esc(money(next.min - power, 'USD')) + ' more in collection value to reach ' + esc(next.name)
      : 'Top rank reached.';
    const top = valued.sort((a, b) => b.usd - a.usd).slice(0, 3);
    window._scouterCard = {power, rankName: rank.name, rankNo: ri + 1, rankOf: POWER_RANKS.length, rankImg: rank.img, figs, grails, complete,
      top: top.map(({d, usd, source}) => ({name: d.character, img: d.dbKujiImg || d.setImg || null, price: (source === 'mercari' ? '~' : '') + money(usd, 'USD')}))};
    const row = (label, value, small) => '<div class="ams-row"><span>' + label + (small ? '<small>' + small + '</small>' : '') + '</span><b>' + value + '</b></div>';
    el.innerHTML =
        '<div class="pl-box">'
      +   '<div class="pl-art"><img src="' + rank.img + '" alt="" onerror="this.parentNode.style.display=\'none\'"/><span>Rank ' + (ri + 1) + ' of ' + POWER_RANKS.length + '</span></div>'
      +   '<div class="pl-label">Power level</div>'
      +   '<div class="pl-value" data-power="' + power.toLocaleString('en-US') + '">0</div>'
      +   '<div class="pl-rank">' + esc(rank.name) + '</div>'
      +   '<div class="pl-bar" role="img" aria-label="Progress to the next rank: ' + Math.round(pct) + '%"><i style="width:' + pct.toFixed(1) + '%"></i></div>'
      +   '<div class="pl-next">' + nextLine + '</div>'
      +   '<div class="pl-how">Power level = the value of the figures you own, in US dollars: the shop price while a shop still sells it, the resale price once it is sold out.</div>'
      +   '<div class="pl-btns"><button type="button" class="pl-share" data-share-card="1">Share my Scouter card</button>'
      +   '<button type="button" class="pl-share pl-move" data-move-collection>⇄ Move to phone</button></div></div>'
      + '<div class="ams-title">Ranks</div>'
      + '<ol class="pl-ladder">' + POWER_RANKS.map((r, i) => {
          const got = i <= ri, short = r.name.replace(/ \(.*\)$/, '');
          const need = formatCurrency(convertFromTo(r.min, 'USD', displayCurrency), displayCurrency);
          return '<li class="' + (got ? 'is-got' : 'is-locked') + (i === ri ? ' is-now' : '') + '" title="' + esc(short) + (got ? '' : ' — unlocks at ' + esc(need)) + '">'
            + '<span class="pl-thumb"><img loading="lazy" decoding="async" src="' + r.img + '" alt=""/>' + (got ? '' : '<b>?</b>') + '</span>'
            + '<small>' + (got ? esc(short) : esc(need)) + '</small></li>';
        }).join('') + '</ol>'
      + '<div class="ams-title">Your collection</div>'
      + row('Figures owned', figs)
      + row('Grails owned', grails)
      + row('Value on eBay', ebayN ? esc(money(ebayUsd, 'USD')) : '—', ebayN + ' of ' + figs + ' figures have an eBay price')
      + row('Value on Mercari Japan', mercN ? esc(money(mercJpy, 'JPY')) : '—', mercN + ' of ' + figs + ' figures have a Mercari price')
      + row('Sets complete', complete + (complete > 0 ? ' <button type="button" class="pl-replay" data-shenron="1">▶ Summon Shenron</button>' : ''))
      + row('Sets in progress', started.length - complete)
      + '<div class="ams-title">Most valuable pieces</div>'
      + (top.length ? '<ol class="pf-list">' + top.map(({d, usd, source}) => {
          const img = d.dbKujiImg || d.setImg || null;
          return '<li>' + (img ? '<img loading="lazy" decoding="async" src="' + esc(img) + '" alt=""/>' : '')
            + '<span class="pf-text">' + esc(d.character) + '<small>' + esc(d.set) + ' · ' + esc(prizeName(d)) + '</small></span>'
            + '<span class="pf-val">' + (source === 'mercari' ? '~' : '') + esc(money(usd, 'USD')) + '</span></li>';
        }).join('') + '</ol>' : '<div class="pf-none">None of your figures has a price on file yet.</div>')
      + _milestoneListHtml(figs, worthUsd)
      + '<div class="ams-title">Closest to finishing</div>'
      + (closest.length ? '<ul class="pf-list">' + closest.map(s => {
          const left = s.total - s.owned;
          return '<li><span class="pf-text">' + esc(s.name) + '<small>' + s.owned + ' of ' + s.total + ' owned · ' + left + ' to go</small>'
            + '<span class="pf-set-bar"><i style="width:' + (s.owned / s.total * 100).toFixed(0) + '%"></i></span></span></li>';
        }).join('') + '</ul>' : '<div class="pf-none">' + (complete ? 'Every set you have started is complete.' : 'Start a set to see it here.') + '</div>');
    el.hidden = false;
    // The reading ticks up from zero each time the profile is opened.
    const pv = el.querySelector('.pl-value[data-power]');
    if(pv) countUpText(pv, pv.dataset.power, 1100);
    // "Summon Shenron" replay (the profile panel stops clicks from bubbling, so listen here)
    el.onclick = e => {
      if(e.target.closest('[data-shenron]')) summonShenron('Shenron', 'Your wish has been granted');
      const sb = e.target.closest('[data-share-card]');
      if(sb && window._scouterCard) shareScouterCard(window._scouterCard, sb);
      // Move to phone lives here too; the document-level listener never hears it.
      if(e.target.closest('[data-move-collection]')) openMoveCollection();
    };
  }
  function open(){
    populateProfile();
    modal.hidden = false;
    modal.setAttribute('aria-hidden', 'false');
    setTimeout(() => close && close.focus(), 0);
  }
  // Expose open() so the visible header button (and any future trigger)
  // can re-use the exact same code path as the logo easter egg.
  window.openScouterProfile = open;
  function dismiss(){
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');
    img.src = ''; // free the bitmap
  }
  // Self-heal on broken image src — if the chosen file 404s (e.g. an
  // upload was missed), keep picking until we find one that loads.
  // Bounded by gallery length so we never infinite-loop if EVERY file
  // is missing.
  let _failAttempts = 0;
  img.addEventListener('error', () => {
    if(!modal || modal.hidden) return; // ignore the deliberate src='' on dismiss
    if(_failAttempts >= gallery.length){ _failAttempts = 0; return; }
    _failAttempts++;
    img.src = pick();
  });
  img.addEventListener('load', () => { _failAttempts = 0; });
  logo.addEventListener('click', e => { e.preventDefault(); open(); });
  logo.setAttribute('title', 'Open your Scouter Profile');
  // Visible header button — same handler as the logo easter egg so
  // there's now a discoverable entry point alongside the hidden one.
  const profileBtn = document.getElementById('scouter-profile-btn');
  if(profileBtn) profileBtn.addEventListener('click', e => { e.preventDefault(); open(); });
  // Clicking the art inside the modal cycles to the next piece so the
  // caption's "Tap the art for another" promise actually works.
  img.addEventListener('click', e => {
    e.stopPropagation(); // don't bubble to the backdrop dismiss handler
    img.src = pick();
  });
  const galleryLink = document.getElementById('art-modal-gallery-link');
  if(galleryLink) galleryLink.addEventListener('click', () => {
    dismiss();
    const shelf = document.getElementById('art-shelf');
    if(shelf) shelf.scrollIntoView({behavior: 'auto', block: 'center'}); // the page is very long, so jump rather than glide
  });
  if(close) close.addEventListener('click', dismiss);
  modal.addEventListener('click', dismiss);
  document.addEventListener('keydown', e => {
    if(e.key === 'Escape' && !modal.hidden) dismiss();
  });
})();

// ── Achievement toast API ─────────────────────────────────────────────
// Globally-callable showAchievement({title, sub, art}) — used by the
// collection trigger hooks in renderSetCompletion + the milestone
// triggers in toggleOwn/setOwnedCount (wired in later phases).
//
// Behavior:
//   - Populates the toast markup with the payload's title/sub/art.
//   - Slides in (or fades, under prefers-reduced-motion) bottom-right.
//   - Auto-dismisses after 3.5s.
//   - If called while another toast is showing, queues sequentially
//     with an 800ms gap so multiple milestone fires don't squash each
//     other (e.g. a single owned-toggle that crosses both a figure-
//     count AND a value milestone).
//   - Dedupes consecutive calls with the same title (e.g. double-
//     toggling) to avoid stutter.

// ── Capsule "BOM!" puff ─────────────────────────────────────────────
// Spawns a comic-book cloud puff next to a capsule's right-side press
// button cap. Three triggers, one per natural interaction with the
// capsule:
//   • Toggle / button capsules (LOP, Grail, view tabs, Reset) — fire
//     immediately on click. The click IS the action.
//   • Dropdown capsules (Year / Kuji Set / Saga / Anime / Set Type)
//     — fire on `change`, NOT on the click that opens the menu, so
//     the puff only goes off once the user actually picks a value.
//   • Text & numeric input capsules (Search, Character, price Min /
//     Max) — fire on debounced `input` (400 ms after typing stops),
//     so the puff goes off once per typed-string rather than once
//     per keystroke.
// CSS keyframes (under `.capsule-puff` near the end of the stylesheet)
// handle pop+fade; node auto-removes at 700 ms. Reduced-motion users
// see nothing — the puff stays in the DOM briefly but `display:none`.
(function setupCapsulePuff(){
  const root = document.getElementById('controls');
  if(!root) return;
  // Inline cloud-burst SVG with "BOM!" text. White fill, cyan stroke
  // for the cloud; scouter-yellow fill + red stroke for the text
  // (paint-order: stroke so the red ring sits underneath the yellow).
  const PUFF_SVG =
    '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">'
  +   '<path d="M50,8 C58,5 65,12 70,8 C77,5 82,12 80,20 C90,22 95,30 90,38 C95,45 92,55 84,58 C90,68 82,78 72,75 C70,85 58,90 50,82 C42,90 30,85 28,75 C18,78 10,68 16,58 C8,55 5,45 10,38 C5,30 10,22 20,20 C18,12 23,5 30,8 C35,12 42,5 50,8 Z" '
  +     'fill="#ffffff" stroke="#7fe5ff" stroke-width="4" stroke-linejoin="round"/>'
  +   '<g transform="translate(50 56) rotate(-6)">'
  +     '<text text-anchor="middle" dominant-baseline="central" '
  +       'font-family="Bebas Neue, system-ui, sans-serif" font-size="30" font-weight="900" '
  +       'fill="#ffc400" stroke="#dc2626" stroke-width="3" style="paint-order:stroke">BOM!</text>'
  +   '</g>'
  + '</svg>';
  // The same cloud, at any point and size, for the "owned" effect.
  window._bomPuff = (x, y, size) => {
    const puff = document.createElement('div');
    puff.className = 'capsule-puff';
    puff.style.left = x + 'px';
    puff.style.top  = y + 'px';
    if(size){ puff.style.width = size + 'px'; puff.style.height = size + 'px'; }
    puff.innerHTML = PUFF_SVG;
    document.body.appendChild(puff);
    setTimeout(() => puff.remove(), 700);
  };
  function spawn(capsule){
    if(!capsule) return;
    const r = capsule.getBoundingClientRect();
    // Anchor just past the right-side knob (cap protrudes ~25 px past
    // the capsule body — see ::after rule at top:50%; right:-25px).
    const x = r.right + 14;
    const y = r.top + r.height / 2;
    const puff = document.createElement('div');
    puff.className = 'capsule-puff';
    puff.style.left = x + 'px';
    puff.style.top  = y + 'px';
    puff.innerHTML = PUFF_SVG;
    document.body.appendChild(puff);
    setTimeout(() => puff.remove(), 700);
  }

  // 1. Toggle / button capsules — fire on click.
  const CLICK_SEL = '#lop-toggle, #grail-toggle, #controls .view-tab, #reset-btn';
  root.addEventListener('click', e => {
    const cap = e.target.closest(CLICK_SEL);
    if(cap) spawn(cap);
  });

  // 2. Dropdown capsules — fire on `change` (after a value is picked,
  //    not on the click that opens the menu).
  const CHANGE_SEL = '.ctrl-year, .ctrl-kuji-set, .ctrl-saga, .ctrl-anime, .ctrl-set-type';
  root.addEventListener('change', e => {
    const cap = e.target.closest(CHANGE_SEL);
    if(cap) spawn(cap);
  });

  // 3. Text / numeric input capsules — fire on debounced `input`
  //    so each typed-string yields one puff once typing settles.
  const INPUT_SEL = '.ctrl-search, .ctrl-character, .range-cap';
  const INPUT_DEBOUNCE_MS = 400;
  const textTimers = new WeakMap();
  root.addEventListener('input', e => {
    const cap = e.target.closest(INPUT_SEL);
    if(!cap) return;
    // Only fire when the input actually has a value — clearing the
    // field down to empty shouldn't trigger.
    const inp = e.target;
    if(!inp.value || !inp.value.trim()) {
      clearTimeout(textTimers.get(cap));
      textTimers.delete(cap);
      return;
    }
    clearTimeout(textTimers.get(cap));
    const id = setTimeout(() => {
      spawn(cap);
      textTimers.delete(cap);
    }, INPUT_DEBOUNCE_MS);
    textTimers.set(cap, id);
  });

  // 4. Toolbar currency picker — same dropdown semantics as the filter
  //    selects above. It lives outside #controls (in #toolbar) so it
  //    needs its own change listener. Puff is anchored on #toolbar so
  //    the cloud appears next to the toolbar's right-side knob.
  const toolbar = document.getElementById('toolbar');
  if(toolbar){
    toolbar.addEventListener('change', e => {
      if(e.target.id === 'currency-select') spawn(toolbar);
    });
  }
})();

(function setupAchievementToast(){
  // Milestone pop-up (redesigned 2026-12-01): a scouter readout in the
  // bottom-right corner that says what you reached, shows the figure / set /
  // rank it is about and what comes next. 7 seconds on screen, held while the
  // pointer is over it, ✕ to close; several queue up one after another.
  const toast = document.getElementById('achievement-toast');
  if(!toast) return;
  const artEl = document.getElementById('achievement-art'), picEl = toast.querySelector('.at-pic');
  const labelEl = document.getElementById('achievement-label'), titleEl = document.getElementById('achievement-title');
  const subEl = document.getElementById('achievement-sub'), nextEl = document.getElementById('achievement-next');
  const barEl = document.getElementById('achievement-bar'), closeEl = document.getElementById('achievement-close');
  const SHOW_MS = 7000;
  const queue = [];
  let active = false, lastTitle = null, currentAnim = null, timer = null, left = SHOW_MS, started = 0;
  const reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function animate(frames, duration){
    if(currentAnim) currentAnim.cancel();
    currentAnim = toast.animate(frames, {duration: reducedMotion() ? 200 : duration, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards'});
    return currentAnim;
  }
  function arm(ms){ clearTimeout(timer); left = ms; started = Date.now(); timer = setTimeout(hide, ms); }
  function show(p){
    labelEl.textContent = p.label || 'Achievement';
    titleEl.textContent = p.title || '';
    subEl.innerHTML = p.what || esc(p.sub || '');
    nextEl.innerHTML = p.next || ''; nextEl.hidden = !p.next;
    artEl.src = p.art || ''; artEl.alt = '';
    picEl.hidden = !p.art;
    const pr = p.progress == null ? null : Math.max(0, Math.min(1, p.progress));
    barEl.parentNode.hidden = pr == null; if(pr != null) barEl.style.width = (pr * 100).toFixed(1) + '%';
    toast.setAttribute('aria-hidden', 'false'); toast.classList.add('is-on');
    animate([{opacity: 0, transform: 'translateY(24px) scale(.95)'}, {opacity: 1, transform: 'none'}], 420);
    lastTitle = p.title + '|' + (p.what || p.sub || '');
    arm(SHOW_MS);
  }
  function hide(){
    clearTimeout(timer);
    animate([{opacity: 1, transform: 'none'}, {opacity: 0, transform: 'translateY(14px) scale(.98)'}], 300);
    setTimeout(() => {
      toast.setAttribute('aria-hidden', 'true'); toast.classList.remove('is-on');
      artEl.src = '';
      active = false;
      if(queue.length){ const next = queue.shift(); active = true; setTimeout(() => show(next), 500); }
    }, 320);
  }
  // hold while the pointer is over it; carry on afterwards
  toast.addEventListener('mouseenter', () => { if(!active) return; clearTimeout(timer); left = Math.max(1500, left - (Date.now() - started)); });
  toast.addEventListener('mouseleave', () => { if(active) arm(left); });
  if(closeEl) closeEl.addEventListener('click', () => { if(active) hide(); });
  window.showAchievement = function(payload, _later){
    if(!payload || !payload.title) return;
    // A rank-up or Shenron caused by the same click is queued a moment AFTER
    // the pop-up is asked for, so wait one tick before deciding; otherwise the
    // pop-up played hidden underneath the full-screen moment (2026-12-01).
    if(!_later){ setTimeout(() => window.showAchievement(payload, true), 0); return; }
    // Never pop up over the Shenron summon or the rank-up screen: wait
    // until they have finished, then show in the usual order.
    if(typeof _fxQueued !== 'undefined' && _fxQueued > 0){
      fxIdle().then(() => window.showAchievement(payload, true));
      return;
    }
    if(payload.title + '|' + (payload.what || payload.sub || '') === lastTitle && active) return;
    if(active){ queue.push(payload); return; }
    active = true;
    show(payload);
  };
})();

// ── Backup buttons (Export + Import in the footer) ────────────────────
document.getElementById('export-data-btn').addEventListener('click', exportBackupData);
document.getElementById('export-csv-btn').addEventListener('click', exportCollectionCsv);
document.getElementById('import-data-input').addEventListener('change', e => {
  const file = e.target.files && e.target.files[0];
  importBackupData(file);
  // Reset the input value so re-importing the same file fires `change` again.
  e.target.value = '';
});
// Keyboard support for the <label> wrapping the file-input — without
// this, Tab + Enter on the label does nothing because labels aren't
// inherently focusable buttons. Tabindex=0 on the markup makes it
// reachable; this listener triggers the file picker on Enter/Space.
document.querySelector('label[for="import-data-input"]').addEventListener('keydown', e => {
  if(e.key === 'Enter' || e.key === ' '){
    e.preventDefault();
    document.getElementById('import-data-input').click();
  }
});

/* ════════════════════════════════════════════════════════════════════════
   CHUNK 2: FEATURES — sparklines / set-completion / compare
   Defines: salesSparkSvg, isComparing/toggleCompare, renderCompareBar,
   openCompareModal/closeCompareModal, renderSetCompletion,
   updateCollectorPanelsVisibility. Wires event listeners and runs
   initial renders.
   ════════════════════════════════════════════════════════════════════════ */

// ── Sales history: one shared source for the row sparkline, the trend
//    arrow and the lightbox chart ──
// Everything here reads the same confirmed brand-new sales the headline
// price is built from (see typicalNewPrice), for both marketplaces, back
// to SALES_FLOOR_ISO. Older unverified rows are never plotted, so the
// chart, the arrow and the price can't disagree about what was sold.
const SALES_FLOOR_ISO = '2024-01-01';
const SALES_YEAR_ISO  = '2026-01-01';
const SALES_MARKETS = {
  ebay:    {label: 'eBay',       color: '#3a9fd6', cur: 'USD'},
  mercari: {label: 'Mercari JP', color: '#d07f24', cur: 'JPY'},
};
const SALES_TREND_DAYS = 90;      // recent window, compared with the 90 days before it
const SALES_TREND_MIN  = 3;       // sales needed in EACH window
const SALES_TREND_FLAT = 0.08;    // within ±8% counts as flat

function _median(arr){
  if(!arr.length) return null;
  const s = arr.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const _salesCache = new WeakMap();
function salesPoints(d, market){
  if(!d) return [];
  const src = market === 'ebay' ? d.ebayHistory : (d.mercariStats ? d.mercariHistory : null);
  if(!Array.isArray(src) || !src.length) return [];
  const hit = _salesCache.get(src);
  if(hit) return hit;
  const floor = Date.parse(SALES_FLOOR_ISO);
  const out = [];
  src.forEach(r => {
    if(!r || r.price == null || typeof r.date !== 'string') return;
    if(market === 'ebay' && r.condition !== 'new') return;
    const t = Date.parse(r.date), p = +r.price;
    if(isNaN(t) || t < floor || !isFinite(p) || p <= 0) return;
    let url = '';
    if(market === 'ebay'){
      if(typeof r.url === 'string' && /^https:\/\/www\.ebay\.com\//.test(r.url)) url = r.url;
    } else if(r.id && /^[A-Za-z0-9]+$/.test(String(r.id))){
      url = 'https://jp.mercari.com/' + (/^m\d+$/.test(String(r.id)) ? 'item/' : 'shops/product/') + r.id;
    }
    out.push({t, p, date: r.date, market, url,
              title: market === 'ebay' && typeof r.title === 'string' ? r.title : '',
              qty: market === 'ebay' ? Math.max(1, Math.round(+r.qty || 1)) : 1});
  });
  out.sort((a, b) => a.t - b.t);
  _salesCache.set(src, out);
  return out;
}
function salesAnchor(d, market, pts){
  const t = Date.parse((market === 'ebay' ? d.ebayUpdated : d.mercariUpdated) || '');
  const last = pts && pts.length ? pts[pts.length - 1].t : NaN;
  if(isNaN(t)) return last;
  return isNaN(last) ? t : Math.max(t, last);
}
// One median per period. A period only counts once it has `minN` sales,
// so a single odd sale can't bend the trend line.
function monthlyMedians(points, minN, byQuarter){
  const by = new Map();
  points.forEach(pt => {
    const k = byQuarter ? pt.date.slice(0, 4) + 'Q' + Math.floor((+pt.date.slice(5, 7) - 1) / 3) : pt.date.slice(0, 7);
    if(!by.has(k)) by.set(k, []);
    by.get(k).push(pt);
  });
  return Array.from(by.keys()).sort().map(k => {
    const a = by.get(k);
    return {key: k, t: a.reduce((s, x) => s + x.t, 0) / a.length, p: _median(a.map(x => x.p)), n: a.length};
  }).filter(m => m.n >= (minN || 1));
}
// Trend-line points: month by month where sales are frequent enough (2+
// months with 2+ sales each), otherwise quarter by quarter. Returns
// {pts, quarterly} or null when even quarters are too thin.
function trendLinePoints(points){
  const m = monthlyMedians(points, 2);
  if(m.length >= 2) return {pts: m, quarterly: false};
  const q = monthlyMedians(points, 2, true);
  return q.length >= 2 ? {pts: q, quarterly: true} : null;
}
// Typical price in the last 90 days against the 90 days before. Returns
// null unless both windows hold at least SALES_TREND_MIN sales.
function salesTrend(d, market){
  const pts = salesPoints(d, market);
  if(pts.length < SALES_TREND_MIN * 2) return null;
  const anchor = salesAnchor(d, market, pts);
  const c1 = anchor - SALES_TREND_DAYS * 864e5, c0 = anchor - 2 * SALES_TREND_DAYS * 864e5;
  const recent = [], prior = [];
  pts.forEach(x => { if(x.t >= c1) recent.push(x.p); else if(x.t >= c0) prior.push(x.p); });
  if(recent.length < SALES_TREND_MIN || prior.length < SALES_TREND_MIN) return null;
  const a = _median(recent), b = _median(prior);
  if(!(b > 0)) return null;
  const pct = (a - b) / b;
  return {pct, dir: Math.abs(pct) < SALES_TREND_FLAT ? 'flat' : (pct > 0 ? 'up' : 'down')};
}

// Row sparkline: the typical price over time for one marketplace (by
// month, or by quarter when sales are sparse). Returns '' when there
// isn't enough history, so those rows don't sprout an empty box.
function salesSparkSvg(d, market, figId){
  const pts = salesPoints(d, market);
  if(pts.length < 4) return '';
  const tl = trendLinePoints(pts);
  if(!tl) return '';
  const mm = tl.pts;
  const W = 72, H = 20, PAD = 2;
  const tMin = mm[0].t, tMax = mm[mm.length - 1].t;
  let pMin = Infinity, pMax = -Infinity;
  mm.forEach(m => { if(m.p < pMin) pMin = m.p; if(m.p > pMax) pMax = m.p; });
  const xRange = Math.max(1, tMax - tMin);
  const flat = pMax - pMin < pMax * 0.005;
  const yRange = Math.max(pMax * 0.005, pMax - pMin);
  const xs = mm.map(m => ({
    x: PAD + ((m.t - tMin) / xRange) * (W - 2 * PAD),
    y: flat ? H / 2 : PAD + (1 - (m.p - pMin) / yRange) * (H - 2 * PAD),
  }));
  const linePath = xs.map((pt, i) => (i === 0 ? 'M' : 'L') + pt.x.toFixed(2) + ' ' + pt.y.toFixed(2)).join(' ');
  const areaPath = linePath + ' L ' + xs[xs.length - 1].x.toFixed(2) + ' ' + H + ' L ' + xs[0].x.toFixed(2) + ' ' + H + ' Z';
  const tr = salesTrend(d, market);
  const cls = !tr || tr.dir === 'flat' ? 'sl-flat' : (tr.dir === 'up' ? 'sl-up' : 'sl-down');
  const end = xs[xs.length - 1];
  const name = SALES_MARKETS[market].label;
  const interactive = (figId != null && !isNaN(+figId));
  const a11y = interactive
    ? 'role="button" tabindex="0" data-fig-id="' + (+figId) + '" aria-label="Open ' + name + ' sales chart"'
    : 'aria-hidden="true"';
  return '<svg class="sparkline ' + cls + '" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" ' + a11y + '>'
    + '<title>' + name + ': typical price by ' + (tl.quarterly ? 'quarter' : 'month') + ', ' + pts.length + ' brand-new sales</title>'
    + '<path class="sl-area" d="' + areaPath + '"/>'
    + '<path class="sl-line" d="' + linePath + '"/>'
    + '<circle class="sl-end" cx="' + end.x.toFixed(2) + '" cy="' + end.y.toFixed(2) + '"/>'
    + '</svg>';
}

// ── Lightbox sales chart ──
// Every confirmed brand-new sale is one dot (eBay = circle, Mercari Japan
// = diamond), a line follows the month-by-month typical price, and a
// dashed line marks the headline price shown in the table. Hand-rolled
// inline SVG (no library) so the site stays a single static file. Drawn
// at the container's real pixel width so text stays readable on phones.
const LC_RANGES = [
  {key: '3m',  label: '3 MO'},
  {key: 'ytd', label: SALES_YEAR_ISO.slice(0, 4)},
  {key: 'all', label: 'ALL'},
];
let _lightboxChartState = null;

function _lcMoney(value, cur){
  try{ return formatCurrency(convertFromTo(+value, cur, displayCurrency), displayCurrency); }
  catch(e){ return String(Math.round(+value)); }
}
function _lcDisp(value, cur){
  try{ return convertFromTo(+value, cur, displayCurrency); }catch(e){ return +value; }
}
function _lcDate(t, withYear){
  const d = new Date(t);
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return months[d.getUTCMonth()] + ' ' + d.getUTCDate() + (withYear ? ', ' + d.getUTCFullYear() : '');
}
function _lcNiceStep(x){
  if(!isFinite(x) || x <= 0) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(x)));
  const f = x / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
}
function _lcMarker(market, x, y, r, extra){
  if(market === 'mercari'){
    const k = r * 1.25;
    return '<path ' + (extra || '') + ' d="M' + x.toFixed(1) + ' ' + (y - k).toFixed(1)
      + ' L' + (x + k).toFixed(1) + ' ' + y.toFixed(1)
      + ' L' + x.toFixed(1) + ' ' + (y + k).toFixed(1)
      + ' L' + (x - k).toFixed(1) + ' ' + y.toFixed(1) + ' Z"/>';
  }
  return '<circle ' + (extra || '') + ' cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r + '"/>';
}
function _lcKeySvg(market){
  const c = SALES_MARKETS[market].color;
  return '<svg class="lc-key-mark" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">'
    + _lcMarker(market, 6, 6, 4, 'fill="' + c + '"') + '</svg>';
}

function renderLightboxChart(figureId, d){
  const container = document.getElementById('lightbox-chart');
  if(!container) return;
  _disposeLightboxChartListeners();
  const series = Object.keys(SALES_MARKETS)
    .map(k => ({key: k, meta: SALES_MARKETS[k], all: salesPoints(d, k)}))
    .filter(s => s.all.length);
  container.hidden = false;
  if(!series.length){
    container.innerHTML = '<div class="lc-empty">No confirmed brand-new sales on file for this figure yet, so there is nothing to chart.</div>';
    return;
  }
  const state = {figId: figureId, range: 'all', hidden: {}, listeners: [], geo: null};
  _lightboxChartState = state;

  let anchor = -Infinity;
  series.forEach(s => { anchor = Math.max(anchor, salesAnchor(d, s.key, s.all)); });
  const typical = {
    ebay:    d.ebayStats    ? {price: d.ebayStats.price,    st: d.ebayStats}    : null,
    mercari: d.mercariStats ? {price: d.mercariStats.price, st: d.mercariStats} : null,
  };

  function rangeStart(key){
    if(key === '3m')  return anchor - 90 * 864e5;
    if(key === 'ytd') return Date.parse(SALES_YEAR_ISO);
    return Math.min.apply(null, series.map(s => s.all[0].t));
  }
  function visible(){
    let start = rangeStart(state.range);
    let vis = series.filter(s => !state.hidden[s.key]).map(s => ({key: s.key, meta: s.meta, pts: s.all.filter(p => p.t >= start)}));
    if(!vis.some(s => s.pts.length) && state.range !== 'all'){
      state.range = 'all';
      start = rangeStart('all');
      vis = series.filter(s => !state.hidden[s.key]).map(s => ({key: s.key, meta: s.meta, pts: s.all.slice()}));
    }
    return {start, vis};
  }

  function chartSvg(start, vis){
    const cw = container.clientWidth || 640;
    const W = Math.max(280, Math.min(720, Math.round(cw - 16)));
    const H = W < 460 ? 230 : 280;
    const padL = 50, padR = 46, padT = 14, padB = 30;
    const innerW = W - padL - padR, innerH = H - padT - padB;
    let tMin = start, tMax = anchor;
    if(tMax - tMin < 14 * 864e5) tMin = tMax - 14 * 864e5;
    const tPad = (tMax - tMin) * 0.03;
    tMin -= tPad; tMax += tPad;
    const vals = [];
    vis.forEach(s => {
      s.pts.forEach(p => vals.push(_lcDisp(p.p, s.meta.cur)));
      if(typical[s.key] && s.pts.length) vals.push(_lcDisp(typical[s.key].price, s.meta.cur));
    });
    let vMin = Math.min.apply(null, vals), vMax = Math.max.apply(null, vals);
    if(!isFinite(vMin) || !isFinite(vMax)){ vMin = 0; vMax = 1; }
    if(vMax - vMin < vMax * 0.1){ vMin = vMin * 0.9; vMax = vMax * 1.1; }
    const step = _lcNiceStep((vMax - vMin) / 4);
    const yLo = Math.max(0, Math.floor((vMin - step * 0.15) / step) * step);
    const yHi = Math.ceil((vMax + step * 0.15) / step) * step;
    const xPx = t => padL + ((t - tMin) / (tMax - tMin)) * innerW;
    const yPx = v => padT + (1 - (v - yLo) / (yHi - yLo)) * innerH;

    let grid = '';
    for(let v = yLo; v <= yHi + step * 0.001; v += step){
      const y = yPx(v);
      grid += '<line class="lc-grid-line" x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '"/>'
            + '<text class="lc-axis-label" x="' + (padL - 6) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end">'
            + esc(formatCurrency(v, displayCurrency)) + '</text>';
    }
    // Month ticks.
    const months = [];
    const c = new Date(tMin);
    let cur = Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + 1, 1);
    while(cur <= tMax){ months.push(cur); const n = new Date(cur); cur = Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 1); }
    const maxTicks = Math.max(3, Math.floor(innerW / 58));
    const every = Math.max(1, Math.ceil(months.length / maxTicks));
    const names = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    let xt = '', firstTick = true;
    months.forEach((m, i) => {
      if(i % every) return;
      const x = xPx(m), dt = new Date(m);
      const label = names[dt.getUTCMonth()] + (firstTick || dt.getUTCMonth() === 0 ? " '" + String(dt.getUTCFullYear()).slice(2) : '');
      firstTick = false;
      xt += '<line class="lc-axis-tick" x1="' + x.toFixed(1) + '" y1="' + (H - padB) + '" x2="' + x.toFixed(1) + '" y2="' + (H - padB + 4) + '"/>'
          + '<text class="lc-axis-label" x="' + x.toFixed(1) + '" y="' + (H - padB + 17) + '" text-anchor="middle">' + label + '</text>';
    });

    // Headline ("typical") reference lines, labelled at the right edge.
    let typ = '';
    const labels = [];
    vis.forEach(s => {
      const tp = typical[s.key];
      if(!tp || !s.pts.length) return;
      const y = yPx(_lcDisp(tp.price, s.meta.cur));
      typ += '<line class="lc-typ" stroke="' + s.meta.color + '" x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '"/>';
      labels.push({y, ly: y + 4, text: _lcMoney(tp.price, s.meta.cur)});
    });
    labels.sort((a, b) => a.y - b.y);
    if(labels.length === 2 && labels[1].ly - labels[0].ly < 13){
      const mid = (labels[0].ly + labels[1].ly) / 2;
      labels[0].ly = mid - 6.5; labels[1].ly = mid + 6.5;
    }
    labels.forEach(l => {
      const ly = Math.max(padT + 9, Math.min(H - padB, l.ly));
      typ += '<text class="lc-typ-label" x="' + (W - padR + 5) + '" y="' + ly.toFixed(1) + '">' + esc(l.text) + '</text>';
    });

    // Month-by-month typical-price line, then the individual sales on top.
    let lines = '', dots = '';
    const flatPts = [];
    vis.forEach(s => {
      const tl = trendLinePoints(s.pts);
      const mm = tl ? tl.pts : [];
      if(mm.length >= 2){
        lines += '<path class="lc-med" stroke="' + s.meta.color + '" d="'
          + mm.map((m, i) => (i ? 'L' : 'M') + xPx(m.t).toFixed(1) + ' ' + yPx(_lcDisp(m.p, s.meta.cur)).toFixed(1)).join(' ') + '"/>';
      }
      s.pts.forEach(p => {
        const x = xPx(p.t), y = yPx(_lcDisp(p.p, s.meta.cur));
        dots += _lcMarker(s.key, x, y, 4, 'class="lc-dot" fill="' + s.meta.color + '"');
        flatPts.push({x, y, p, meta: s.meta, key: s.key});
      });
    });
    state.geo = {W, H, padL, padT, innerW, innerH, pts: flatPts};

    const nSales = flatPts.length;
    return '<svg class="lc-svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="'
      + nSales + ' brand-new sold listings plotted by date and price">'
      + grid + typ
      + '<line class="lc-axis-tick" x1="' + padL + '" y1="' + (H - padB) + '" x2="' + (W - padR) + '" y2="' + (H - padB) + '"/>'
      + xt + lines + dots
      + '<circle class="lc-hl" cx="0" cy="0" r="8"/>'
      + '<rect class="lc-hit" x="' + padL + '" y="' + padT + '" width="' + innerW + '" height="' + innerH + '"/>'
      + '</svg>';
  }

  function chipsHtml(){
    function chip(label, value, sub, kind){
      return '<div class="lc-stat' + (kind ? ' lc-stat-' + kind : '') + '"><div class="lc-stat-label">' + label + '</div>'
        + '<div class="lc-stat-value">' + value + '</div>' + (sub ? '<div class="lc-stat-sub">' + sub + '</div>' : '') + '</div>';
    }
    let out = '';
    series.forEach(s => {
      const tp = typical[s.key];
      if(tp){
        const st = tp.st;
        const span = st.window === '3mo' ? 'last 3 mo' : st.window === 'ytd' ? 'since Jan ' + SALES_YEAR_ISO.slice(0, 4) : st.window === 'y24' ? 'since 2024' : 'since 2025';
        const range = st.n > 1 && st.hi > st.lo ? ' · ' + esc(_lcMoney(st.lo, s.meta.cur)) + '–' + esc(_lcMoney(st.hi, s.meta.cur)) : '';
        out += chip(s.meta.label + ' typical', esc(_lcMoney(tp.price, s.meta.cur)),
                    st.n + ' sale' + (st.n === 1 ? '' : 's') + range + ' · ' + span + (st.low ? ' · low confidence' : ''));
      }
      const tr = salesTrend(d, s.key);
      if(tr){
        const pct = Math.round(tr.pct * 100);
        const txt = tr.dir === 'flat' ? 'Steady' : (tr.dir === 'up' ? '▲ +' : '▼ ') + pct + '%';
        out += chip(s.meta.label + ' 3-mo trend', txt, 'vs the 3 months before', tr.dir === 'flat' ? null : tr.dir);
      }
    });
    const msrp = +d.bbts;
    if(msrp > 0 && typical.ebay && typical.ebay.price > 0){
      out += chip('vs MSRP', (typical.ebay.price / msrp).toFixed(1) + '×', 'eBay typical ÷ ' + esc(_lcMoney(msrp, 'USD')) + ' MSRP');
    }
    return out;
  }

  function salesListHtml(vis){
    const rows = [];
    vis.forEach(s => s.pts.forEach(p => rows.push({p, s})));
    rows.sort((a, b) => b.p.t - a.p.t);
    if(!rows.length) return '';
    const top = rows.slice(0, 6);
    return '<div class="lc-sales-title">Latest brand-new sales' + (rows.length > top.length ? ' <span>(' + top.length + ' of ' + rows.length + ')</span>' : '') + '</div>'
      + '<ul class="lc-sales">' + top.map(({p, s}) => {
        const native = s.meta.cur !== displayCurrency
          ? ' <span class="lc-sale-native">' + esc(formatCurrency(p.p, s.meta.cur)) + '</span>' : '';
        const title = p.title ? '<span class="lc-sale-title">' + esc(p.title) + '</span>' : '';
        const link = p.url ? '<a class="lc-sale-link" href="' + esc(p.url) + '" target="_blank" rel="noopener" aria-label="Open this ' + s.meta.label + ' listing">View ↗</a>' : '';
        return '<li>' + _lcKeySvg(s.key)
          + '<span class="lc-sale-date">' + _lcDate(p.t, true) + '</span>'
          + '<span class="lc-sale-mkt">' + s.meta.label + (p.qty > 1 ? ' ×' + p.qty : '') + '</span>'
          + '<span class="lc-sale-price">' + esc(_lcMoney(p.p, s.meta.cur)) + native + '</span>'
          + title + link + '</li>';
      }).join('') + '</ul>';
  }

  function buildHtml(){
    const {start, vis} = visible();
    const rangeBtns = LC_RANGES.map(r =>
      '<button type="button" data-range="' + r.key + '" class="' + (r.key === state.range ? 'is-active' : '') + '" aria-pressed="' + (r.key === state.range) + '">' + r.label + '</button>'
    ).join('');
    const keys = series.map(s => {
      const on = !state.hidden[s.key];
      const nS = s.all.reduce((n, p) => n + Math.min(3, p.qty), 0);
      const inner = _lcKeySvg(s.key) + '<span>' + s.meta.label + '</span><span class="lc-key-n">' + nS + ' sale' + (nS === 1 ? '' : 's') + '</span>';
      return series.length > 1
        ? '<button type="button" class="lc-key' + (on ? '' : ' is-off') + '" data-series="' + s.key + '" aria-pressed="' + on + '" title="Show or hide ' + s.meta.label + '">' + inner + '</button>'
        : '<span class="lc-key">' + inner + '</span>';
    }).join('');
    return '<div class="lc-head"><div class="lc-title">Sold prices <span>brand-new only</span></div>'
      + '<div class="lc-range" role="group" aria-label="Chart time range">' + rangeBtns + '</div></div>'
      + '<div class="lc-legend">' + keys + '<span class="lc-legend-note">Each mark is one sale · line = typical price over time · dashes = price shown in the table</span></div>'
      + chartSvg(start, vis)
      + '<div class="lc-stats">' + chipsHtml() + '</div>'
      + salesListHtml(vis)
      + '<div class="chart-tooltip" role="tooltip" aria-hidden="true"><div class="ct-price"></div><div class="ct-date"></div><div class="ct-title"></div></div>';
  }

  function rerender(){
    _disposeListenersOnly(state);
    container.innerHTML = buildHtml();
    attach();
  }
  function on(el, ev, fn, opts){ el.addEventListener(ev, fn, opts); state.listeners.push([el, ev, fn]); }

  function attach(){
    const svg = container.querySelector('svg.lc-svg');
    const tooltip = container.querySelector('.chart-tooltip');
    const hl = container.querySelector('.lc-hl');
    const hit = container.querySelector('.lc-hit');
    const geo = state.geo;
    if(svg && tooltip && hl && hit && geo && geo.pts.length){
      const show = ev => {
        const rect = svg.getBoundingClientRect();
        if(rect.width <= 0) return;
        const sx = geo.W / rect.width, sy = geo.H / rect.height;
        const px = (ev.clientX - rect.left) * sx, py = (ev.clientY - rect.top) * sy;
        let best = null, bd = Infinity;
        geo.pts.forEach(q => { const dd = (q.x - px) * (q.x - px) + (q.y - py) * (q.y - py); if(dd < bd){ bd = dd; best = q; } });
        if(!best) return;
        hl.setAttribute('cx', best.x.toFixed(1));
        hl.setAttribute('cy', best.y.toFixed(1));
        hl.setAttribute('stroke', best.meta.color);
        hl.classList.add('is-visible');
        const cRect = container.getBoundingClientRect();
        let left = rect.left - cRect.left + best.x / sx;
        const top = rect.top - cRect.top + best.y / sy;
        const half = Math.min(120, cRect.width / 2 - 4);
        left = Math.max(half + 4, Math.min(cRect.width - half - 4, left));
        tooltip.style.left = left + 'px';
        tooltip.style.top = top + 'px';
        tooltip.classList.toggle('is-below', top < 90);
        const native = best.meta.cur !== displayCurrency ? '  ' + formatCurrency(best.p.p, best.meta.cur) : '';
        tooltip.querySelector('.ct-price').textContent = _lcMoney(best.p.p, best.meta.cur) + native;
        tooltip.querySelector('.ct-date').textContent = best.meta.label + ' · ' + _lcDate(best.p.t, true) + (best.p.qty > 1 ? ' · ' + best.p.qty + ' sold' : '');
        const tt = tooltip.querySelector('.ct-title');
        tt.textContent = best.p.title ? (best.p.title.length > 110 ? best.p.title.slice(0, 108) + '…' : best.p.title) : '';
        tt.hidden = !best.p.title;
        tooltip.classList.add('is-visible');
        tooltip.setAttribute('aria-hidden', 'false');
      };
      const hide = () => {
        tooltip.classList.remove('is-visible');
        tooltip.setAttribute('aria-hidden', 'true');
        hl.classList.remove('is-visible');
      };
      on(hit, 'pointermove', show);
      on(hit, 'pointerdown', show);
      on(hit, 'pointerleave', ev => { if(ev.pointerType !== 'touch') hide(); });
    }
    container.querySelectorAll('.lc-range button').forEach(b => on(b, 'click', () => {
      const r = b.dataset.range;
      if(!r || r === state.range) return;
      state.range = r;
      rerender();
    }));
    container.querySelectorAll('button.lc-key').forEach(b => on(b, 'click', () => {
      const k = b.dataset.series;
      const others = series.filter(s => s.key !== k && !state.hidden[s.key]);
      if(!state.hidden[k] && !others.length) return;   // keep at least one marketplace on
      state.hidden[k] = !state.hidden[k];
      rerender();
    }));
    let lastW = container.clientWidth, raf = 0;
    on(window, 'resize', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if(_lightboxChartState !== state || container.clientWidth === lastW) return;
        lastW = container.clientWidth;
        rerender();
      });
    });
  }

  container.innerHTML = buildHtml();
  attach();
  // The lightbox may still be laying out on the first pass; redraw once at
  // the settled width so the chart never renders at the fallback size.
  const w0 = container.clientWidth;
  requestAnimationFrame(() => {
    if(_lightboxChartState === state && container.clientWidth !== w0) rerender();
  });
}

function _disposeListenersOnly(state){
  if(!state) return;
  for(const [el, ev, fn] of state.listeners){
    try{ el.removeEventListener(ev, fn); }catch(_){}
  }
  state.listeners = [];
}
function _disposeLightboxChartListeners(){
  if(!_lightboxChartState) return;
  _disposeListenersOnly(_lightboxChartState);
  _lightboxChartState = null;
}

// Global delegate so a clickable row sparkline opens its figure's
// lightbox. The sparkline carries data-fig-id when salesSparkSvg() is
// called with an id; clicking it locates the corresponding thumbnail
// (which already wires openLightbox via data-large) and triggers it.
document.addEventListener('click', e => {
  const sp = e.target.closest('.sparkline[data-fig-id]');
  if(!sp) return;
  e.stopPropagation();
  const id = +sp.dataset.figId;
  if(isNaN(id)) return;
  // Prefer a thumbnail that has data-large (visible image) so the
  // lightbox shows the figure photo; fall back to any element with
  // matching data-fig-id that openLightbox can read.
  const thumbWithLarge = document.querySelector(
    '.thumb-box[data-fig-id="' + id + '"][data-large], .fc-thumb[data-fig-id="' + id + '"][data-large]'
  );
  const target = thumbWithLarge
    || document.querySelector('.thumb-box[data-fig-id="' + id + '"], .fc-thumb[data-fig-id="' + id + '"]');
  if(target) target.click();
});
document.addEventListener('keydown', e => {
  if(e.key !== 'Enter' && e.key !== ' ') return;
  const sp = e.target.closest && e.target.closest('.sparkline[data-fig-id]');
  if(!sp) return;
  e.preventDefault();
  e.stopPropagation();
  // SVGElement.click() is not implemented in all browsers, so dispatch
  // a synthetic click that bubbles up to the global click delegate.
  sp.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true}));
});

// ── Compare state ──
// In-session only (sessionStorage). Survives a refresh inside the tab,
// resets on new session — matches how Pricecharting / e-commerce compare
// flows behave.
const COMPARE_KEY = 'kuji.compare.v1';
const COMPARE_MAX = 4;
const compareList = [];
try{
  const raw = sessionStorage.getItem(COMPARE_KEY);
  if(raw){
    const arr = JSON.parse(raw);
    if(Array.isArray(arr)){
      arr.filter(k => typeof k === 'string').slice(0, COMPARE_MAX).forEach(k => compareList.push(k));
    }
  }
}catch(e){}
function saveCompareList(){
  try{ sessionStorage.setItem(COMPARE_KEY, JSON.stringify(compareList)); }catch(e){}
}
function isComparing(id){
  const k = KEY_BY_ID[+id]; return !!k && compareList.indexOf(k) !== -1;
}
function syncCompareRowButtons(id){
  const on = isComparing(id);
  document.querySelectorAll('.compare-btn[data-fig-id="' + (+id) + '"]').forEach(b => {
    b.classList.toggle('is-comparing', on);
    b.setAttribute('aria-pressed', on);
    if(b.classList.contains('fig-action-btn')){
      // Icon-only table button — scale glyph stays the same; the
      // .is-comparing class provides the cyan active state.
      b.textContent = '⚖';
      b.title = on ? 'Remove from compare' : 'Add to compare';
    } else {
      // Labeled compare button (mobile card + lightbox actions) —
      // text label changes between Compare / Comparing.
      b.textContent = on ? '✓ Comparing' : '⚖ Compare';
      if(b.classList.contains('cmp-pill')) b.title = on ? 'Remove from compare' : 'Add to compare (up to 4 figures)';
    }
  });
}
function toggleCompare(id){
  const k = KEY_BY_ID[+id]; if(!k) return;
  const idx = compareList.indexOf(k);
  if(idx !== -1){
    compareList.splice(idx, 1);
  } else {
    if(compareList.length >= COMPARE_MAX){
      alert('Compare can hold up to ' + COMPARE_MAX + ' figures at a time. Remove one first.');
      return;
    }
    compareList.push(k);
  }
  saveCompareList();
  renderCompareBar();
  syncCompareRowButtons(id);
}
function clearCompareList(){
  const keys = [...compareList];
  compareList.length = 0;
  saveCompareList();
  renderCompareBar();
  keys.forEach(key => {
    const fig = DATA.find(x => x.key === key);
    if(fig) syncCompareRowButtons(fig.id);
  });
}
function renderCompareBar(){
  const bar = document.getElementById('compare-bar');
  const slots = document.getElementById('cb-slots');
  const btn = document.getElementById('cb-compare-btn');
  if(!bar || !slots || !btn) return;
  bar.hidden = compareList.length === 0;
  let html = '';
  for(let i = 0; i < COMPARE_MAX; i++){
    const key = compareList[i];
    if(!key){
      html += '<div class="cb-slot cb-empty" aria-hidden="true"></div>';
      continue;
    }
    const d = DATA.find(x => x.key === key);
    if(!d){ html += '<div class="cb-slot cb-empty" aria-hidden="true"></div>'; continue; }
    const img = d.dbKujiImg || d.setImg || null;
    html += '<div class="cb-slot" title="' + esc(d.character) + ' — ' + esc(d.set) + '">'
      + (img ? '<img loading="lazy" decoding="async" src="' + esc(img) + '" alt="' + esc(d.character) + '"/>' : '')
      + '<button type="button" class="cb-remove" data-key="' + esc(key) + '" aria-label="Remove from compare">✕</button>'
      + '</div>';
  }
  slots.innerHTML = html;
  btn.disabled = compareList.length < 1;
  btn.textContent = 'Compare (' + compareList.length + ')';
  slots.querySelectorAll('.cb-remove').forEach(rmBtn => {
    rmBtn.addEventListener('click', e => {
      e.stopPropagation();
      const key = rmBtn.dataset.key;
      const idx = compareList.indexOf(key);
      if(idx === -1) return;
      compareList.splice(idx, 1);
      saveCompareList();
      renderCompareBar();
      const fig = DATA.find(x => x.key === key);
      if(fig) syncCompareRowButtons(fig.id);
    });
  });
}
// One marketplace block inside a compare column: price, trend, how many
// confirmed-new sales it rests on, the range, and the trend line.
function cmpMarketHtml(d, market){
  const meta = SALES_MARKETS[market];
  const val = market === 'ebay' ? d.ebay : d.mercari;
  const st  = market === 'ebay' ? d.ebayStats : d.mercariStats;
  const has = val != null && val !== '' && +val > 0;
  const money = v => formatCurrency(convertFromTo(+v, meta.cur, displayCurrency), displayCurrency);
  const tr = salesTrend(d, market);
  const trend = !tr ? ''
    : tr.dir === 'flat' ? '<span class="cm-trend cm-flat" title="Last 3 months vs the 3 months before">Steady</span>'
    : '<span class="cm-trend cm-' + tr.dir + '" title="Last 3 months vs the 3 months before">' + (tr.dir === 'up' ? '▲ +' : '▼ ') + Math.round(tr.pct * 100) + '%</span>';
  let note;
  if(st){
    const span = st.window === '3mo' ? 'last 3 mo' : st.window === 'ytd' ? 'since Jan 2026' : st.window === 'y24' ? 'since 2024' : 'since 2025';
    const range = st.n > 1 && st.hi > st.lo ? ' · ' + esc(money(st.lo)) + '–' + esc(money(st.hi)) : '';
    note = st.n + ' new sale' + (st.n === 1 ? '' : 's') + range + ' · ' + span
         + (st.low ? ' <span class="price-lowconf" title="Fewer than 3 confirmed-new sales, or only one seller. Treat this price as a rough guide.">Low confidence</span>' : '');
  } else {
    note = has ? 'Older average, not from confirmed new sales' : (isUnreleased(d) ? 'Out ' + MON_SHORT[d.monthIdx || 0] + ' ' + d.year : 'No sales yet');
  }
  const native = has && meta.cur !== displayCurrency ? ' <span style="opacity:.75">(' + esc(formatCurrency(+val, meta.cur)) + ')</span>' : '';
  return '<div class="cm-mkt">'
    + '<div class="cm-mkt-head"><span class="k">' + meta.label + '</span>' + trend + '</div>'
    + '<div class="cm-mkt-line"><span class="cm-mkt-price' + (has ? '' : ' is-empty') + '">' + (has ? esc(money(val)) : '—') + '</span>' + salesSparkSvg(d, market) + '</div>'
    + '<div class="cm-mkt-note">' + note + native + '</div>'
    + '</div>';
}
// ── Figure height (data/figure-sizes.json: {key: {cm, kind, source, note}}) ──
// Collectors like to know how big a figure is before buying. Heights come
// from Bandai's own prize pages where possible ("official"), otherwise from a
// retailer's listing ("retailer"); figures with no trustworthy source show
// "not listed" rather than a guess.
function figureHeightText(d, short){
  const z = d && d.size;
  if(!z || !(+z.cm > 0)) return short ? '—' : 'not listed';
  const cm = +z.cm, inch = Math.round(cm / 2.54 * 10) / 10;
  const cmTxt = (Math.round(cm * 10) / 10).toString().replace(/\.0$/, '');
  return short ? cmTxt + ' cm / ' + inch + ' in' : 'about ' + cmTxt + ' cm (' + inch + ' in)';
}
function figureHeightTitle(d){
  const z = d && d.size;
  if(!z || !(+z.cm > 0)) return 'No height found in an official or retailer listing yet';
  return 'Height from ' + (z.kind === 'official' ? "Bandai's official prize page" : 'a retailer listing') + (z.note ? ' (' + z.note + ')' : '');
}
fetch('data/figure-sizes.json', {cache: 'no-cache'})
  .then(r => r.ok ? r.json() : null)
  .then(sizes => {
    if(!sizes || typeof sizes !== 'object') return;
    const byKey = new Map(DATA.map(d => [d.key, d]));
    Object.entries(sizes).forEach(([k, v]) => { const d = byKey.get(renamedKey(k)); if(d && v && +v.cm > 0) d.size = v; });
    const cm = document.getElementById('compare-modal');
    if(cm && cm.getAttribute('aria-hidden') === 'false' && typeof renderCompareModal === 'function') renderCompareModal();
  })
  .catch(() => {});
function renderCompareModal(){
  const grid = document.getElementById('cm-grid');
  if(!grid) return;
  const figs = compareList.map(k => DATA.find(x => x.key === k)).filter(Boolean);
  // Only the figures being compared get a column; the 'add' search box at the
  // top adds more. A lone figure gets a small add slot beside it.
  const cols = figs.length >= 2 ? figs.length : 2;
  grid.style.setProperty('--cm-cols', Math.max(2, cols));
  // Phones: figures sit side by side in a strip that swipes sideways; with
  // more than two columns the next one peeks in at the edge as the cue.
  grid.classList.toggle('cm-many', cols > 2);
  let html = figs.map(d => {
    const img = d.dbKujiImg || d.setImg || null;
    const thumb = img
      ? '<div class="cm-col-thumb"><img loading="lazy" decoding="async" src="' + esc(img) + '" alt="' + esc(d.character) + '"/></div>'
      : '<div class="cm-col-thumb thumb-empty"></div>';
    const msrp = +d.bbts > 0 ? +d.bbts : null;
    const msrpDisp = msrp ? formatCurrency(convertFromTo(msrp, 'USD', displayCurrency), displayCurrency) : '—';
    const times = msrp && +d.ebay > 0 ? ' · eBay price is ' + (d.ebay / msrp).toFixed(1) + '× MSRP' : '';
    return '<div class="cm-col ' + (d.isLOP ? 'cm-lop' : '') + '">'
      + '<button type="button" class="cm-remove" data-key="' + esc(d.key) + '" aria-label="Remove ' + esc(d.character) + ' from compare">✕ Remove</button>'
      + thumb
      + '<div class="cm-col-name">' + (d.isGrail ? GRAIL_MARK_HTML : '') + esc(d.character) + '</div>'
      + '<div class="cm-col-meta">' + esc(prizeName(d)) + ' · ' + esc(d.set) + (d.year != null ? ' · ' + d.year : '') + '</div>'
      + '<div class="cm-msrp">MSRP ' + esc(msrpDisp) + times + '</div>'
      + '<div class="cm-size" title="' + esc(figureHeightTitle(d)) + '">Height: ' + esc(figureHeightText(d)) + '</div>'
      + cmpMarketHtml(d, 'mercari')
      + cmpMarketHtml(d, 'ebay')
      + '<div class="cm-col-actions">'
      +   '<button type="button" class="cm-chart" data-fig-id="' + d.id + '">Sales chart and latest sales</button>'
      +   '<a href="' + mfcUrl(d) + '" target="_blank" rel="noopener noreferrer">MFC</a>'
      +   '<a href="' + ebaySearchUrl(d) + '" target="_blank" rel="noopener noreferrer">eBay</a>'
      +   '<a href="' + mercariJpSearchUrl(d) + '" target="_blank" rel="noopener noreferrer">Mercari</a>'
      + '</div>'
      + '</div>';
  }).join('');
  if(figs.length < 2){
    html += '<button type="button" class="cm-slot-empty" id="cm-slot-add"><b>+</b>Add a figure<span style="font-weight:600;font-size:11.5px">Search by character, set or prize</span></button>';
  }
  grid.innerHTML = html;
  renderCompareVerdict(figs);
  const input = document.getElementById('cm-add-input');
  const count = document.getElementById('cm-add-count');
  const full = figs.length >= COMPARE_MAX;
  if(input){ input.disabled = full; input.placeholder = full ? 'Remove a figure to add another' : 'Type a character, set or prize…'; }
  if(count) count.textContent = figs.length + ' of ' + COMPARE_MAX + ' figures' + (full ? ' · remove one to add another' : '');
}
// ── Compare: the verdict, the row-by-row match-up, more of this character ──
function _cmShort(d){ return d.set + ' · ' + prizeName(d); }
function _cmSales(d){
  let n = 0, any = false;
  [d.ebayStats, d.mercariStats].forEach(st => { if(st && st.n){ n += st.n; any = true; } });
  return any ? n : null;
}
function renderCompareVerdict(figs){
  const box = document.getElementById('cm-h2h'), more = document.getElementById('cm-more');
  if(!box || !more) return;
  const money = (v, cur) => formatCurrency(convertFromTo(+v, cur, displayCurrency), displayCurrency);
  if(figs.length < 2){ box.innerHTML = ''; }
  else {
    const usd = figs.map(d => (+d.ebay > 0) ? +d.ebay : null);
    const yen = figs.map(d => (+d.mercari > 0) ? +d.mercari : null);
    const sales = figs.map(_cmSales);
    const minIdx = arr => { let b = -1; arr.forEach((v, i) => { if(v != null && (b < 0 || v < arr[b])) b = i; }); return arr.filter(v => v != null).length > 1 ? b : -1; };
    const maxIdx = arr => { let b = -1; arr.forEach((v, i) => { if(v != null && (b < 0 || v > arr[b])) b = i; }); return arr.filter(v => v != null).length > 1 ? b : -1; };
    const cheapE = minIdx(usd), cheapM = minIdx(yen), mostSold = maxIdx(sales);
    // one-line verdict
    let verdict = '';
    const sameChar = figs.every(d => d.character === figs[0].character);
    const useE = usd.every(v => v != null), useM = !useE && yen.every(v => v != null);
    const base = useE ? usd : useM ? yen : null;
    if(base){
      const lo = minIdx(base), hi = maxIdx(base);
      if(lo >= 0 && hi >= 0 && base[hi] > base[lo]){
        const diff = base[hi] - base[lo], pct = Math.round(diff / base[hi] * 100);
        const where = useE ? 'on eBay' : 'on Mercari JP';
        verdict = (sameChar ? 'Same character, ' + figs.length + ' figures: ' : '')
          + '<b>' + esc(_cmShort(figs[lo])) + '</b> is '
          + (figs.length === 2 ? '<b>' + esc(money(diff, useE ? 'USD' : 'JPY')) + ' cheaper</b> (' + pct + '% less) ' + where
                               : 'the cheapest ' + where + ', <b>' + esc(money(diff, useE ? 'USD' : 'JPY')) + ' less</b> than the priciest');
        if(figs.length === 2 && sales[lo] != null && sales[hi] != null && sales[hi] > 0){
          const r = sales[lo] / sales[hi];
          if(r >= 1.3) verdict += ' and sells about <b>' + r.toFixed(1) + '× as often</b>';
          else if(r <= 0.77) verdict += ', but <b>' + esc(_cmShort(figs[hi])) + '</b> sells about <b>' + (1 / r).toFixed(1) + '× as often</b>';
        }
        verdict += '.';
      } else {
        verdict = 'These are priced about the same ' + (useE ? 'on eBay' : 'on Mercari JP') + '.';
      }
    } else {
      verdict = 'Not every figure here has a confirmed price yet, so there is no clear winner on price.';
    }
    const LINE = {'masterlise': 'Masterlise', 'non-masterlise': 'Non-Masterlise', 'smsp': 'SMSP', '40th': '40th Anniversary'};
    const cell = (txt, win) => '<td' + (win ? ' class="win"' : '') + '>' + txt + '</td>';
    const row = (label, cells) => '<tr><td>' + label + '</td>' + cells.join('') + '</tr>';
    const trendTxt = d => {
      const tr = salesTrend(d, +d.ebay > 0 ? 'ebay' : 'mercari');
      return !tr ? '—' : tr.dir === 'flat' ? 'Steady' : (tr.dir === 'up' ? '▲ +' : '▼ ') + Math.round(tr.pct * 100) + '%';
    };
    box.innerHTML = '<div class="h2h"><div class="h2h-verdict">' + verdict + '</div><div class="h2h-scroll"><table>'
      + row('', figs.map(d => '<td><b>' + esc(_cmShort(d)) + '</b></td>'))
      + row('eBay, new', figs.map((d, i) => cell(usd[i] != null ? esc(money(usd[i], 'USD')) : '—', i === cheapE)))
      + row('Mercari JP, new', figs.map((d, i) => cell(yen[i] != null ? esc(money(yen[i], 'JPY')) : '—', i === cheapM)))
      + row('Recent new sales', figs.map((d, i) => cell(sales[i] != null ? sales[i] + ' sale' + (sales[i] === 1 ? '' : 's') : '—', i === mostSold)))
      + row('Price trend', figs.map(d => cell(trendTxt(d))))
      + row('Against MSRP', figs.map(d => cell(+d.bbts > 0 && +d.ebay > 0 ? (d.ebay / d.bbts).toFixed(1) + '× its ' + esc(money(d.bbts, 'USD')) + ' MSRP' : (+d.bbts > 0 ? 'MSRP ' + esc(money(d.bbts, 'USD')) : 'No MSRP on file'))))
      + row('Height', figs.map(d => cell(esc(figureHeightText(d, true)))))
      + row('Line', figs.map(d => cell(esc(d.line || LINE[d.type] || '—'))))
      + row('Released', figs.map(d => cell(esc(d.dateStr || (d.year != null ? String(d.year) : '—')))))
      + '</table></div><div class="h2h-key"><span class="win">Tick</span> = the cheaper price, or the one that sells more often.</div></div>';
  }
  // more figures of the same character, cheapest first
  const full = figs.length >= COMPARE_MAX;
  const who = figs.length ? figs[0].character : null;
  const sameAll = figs.length && figs.every(d => d.character === who);
  if(!who || full || !sameAll){ more.innerHTML = ''; return; }
  const others = DATA.filter(d => d.character === who && compareList.indexOf(d.key) === -1)
    .map(d => ({d, v: figureValueUsd(d).usd || 0})).sort((a, b) => (a.v || 1e9) - (b.v || 1e9));
  if(!others.length){ more.innerHTML = ''; return; }
  const shown = others.slice(0, 10);
  more.innerHTML = '<div class="cm-more"><b>' + others.length + ' more ' + esc(who) + ' figure' + (others.length === 1 ? '' : 's') + '</b> · tap one to add it<br>'
    + shown.map(x => '<button type="button" data-fig-id="' + x.d.id + '">' + esc(_cmShort(x.d)) + (x.v ? '<i>' + esc(formatCurrency(convertFromTo(x.v, 'USD', displayCurrency), displayCurrency)) + '</i>' : '') + '</button>').join('')
    + (others.length > shown.length ? '<span class="cm-more-rest">+' + (others.length - shown.length) + ' more in the search box above</span>' : '') + '</div>';
  more.onclick = e => {
    const b = e.target.closest('button[data-fig-id]');
    if(!b) return;
    toggleCompare(+b.dataset.figId);
    renderCompareModal();
  };
}
function renderCompareSearch(){
  const input = document.getElementById('cm-add-input');
  const list = document.getElementById('cm-add-results');
  if(!input || !list) return;
  const terms = input.value.toLowerCase().split(/\s+/).filter(Boolean);
  if(!terms.length){ list.hidden = true; list.innerHTML = ''; return; }
  const hits = [];
  for(const d of DATA){
    if(compareList.indexOf(d.key) !== -1) continue;
    const hay = (d.character + ' ' + d.set + ' ' + d.prize + ' ' + d.year).toLowerCase();
    if(terms.every(t => hay.indexOf(t) !== -1)){ hits.push(d); if(hits.length >= 8) break; }
  }
  list.innerHTML = hits.length ? hits.map(d => {
    const img = d.dbKujiImg || d.setImg || null;
    const {usd, source} = figureValueUsd(d);
    const price = usd === null ? '' : (source === 'mercari' ? '~' : '') + formatCurrency(convertFromTo(usd, 'USD', displayCurrency), displayCurrency);
    return '<li><button type="button" data-fig-id="' + d.id + '">'
      + (img ? '<img loading="lazy" decoding="async" src="' + esc(img) + '" alt=""/>' : '')
      + '<span class="cm-r-text">' + esc(d.character) + '<span class="cm-r-sub">' + esc(d.set) + ' · ' + esc(prizeName(d)) + '</span></span>'
      + '<span class="cm-r-price">' + esc(price) + '</span></button></li>';
  }).join('') : '<li class="cm-r-none">No figures match that search.</li>';
  list.hidden = false;
}
// ── Scouter lock-on (pictures) ──────────────────────────────────────────
const MOTION_OK = () => !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const LOCK_PIC = '.thumb-box:not(.thumb-empty), .figure-card .fc-thumb, .t10-img, .top3-pic, .cm-col-thumb';
const LOCK_HOST = 'tr, .figure-card, .t10-card, .top3-tile, .cm-col';
function lockOverlay(big, tag){
  const o = document.createElement('span');
  o.className = 'lockon' + (big ? ' lockon-big' : '');
  o.setAttribute('aria-hidden', 'true');
  o.innerHTML = '<i class="lk-tint"></i><i class="lk-ret"></i><i class="lk-line"></i><i class="lk-br lk-a"></i><i class="lk-br lk-b"></i><i class="lk-br lk-c"></i><i class="lk-br lk-d"></i>' + (tag ? '<i class="lk-tag">▶ TARGET LOCKED</i>' : '');
  return o;
}
function scouterLockOn(pic){
  if(!pic || pic._locking || !MOTION_OK()) return;
  pic._locking = true;
  const o = lockOverlay(false, false);
  pic.appendChild(o);
  setTimeout(() => { o.remove(); pic._locking = false; }, 1250);
}
// Whole card for the Top 3 tiles and the Top 10 cards, the picture itself
// everywhere else. Fires once per visit of the pointer, and on tap.
function lockTargetFor(node){
  if(!node || !node.closest) return null;
  const card = node.closest('.top3-tile, .t10-card');
  if(card) return {zone: card, pic: card.querySelector('.top3-pic, .t10-img')};
  const pic = node.closest(LOCK_PIC);
  return pic ? {zone: pic, pic} : null;
}
document.addEventListener('pointerover', e => {
  if(e.pointerType === 'touch') return;
  const t = lockTargetFor(e.target);
  if(t && !(e.relatedTarget && t.zone.contains(e.relatedTarget))) scouterLockOn(t.pic);
});
document.addEventListener('pointerdown', e => {
  if(e.pointerType !== 'touch') return;
  const t = lockTargetFor(e.target);
  if(t) scouterLockOn(t.pic);
}, {passive: true});
// Figure pop-up: a bigger lock-on over the large picture. Prices never move.
function lockLightbox(){
  if(!MOTION_OK()) return;
  const inner = document.getElementById('lightbox-inner'), img = document.getElementById('lightbox-img');
  if(!inner || !img || img.style.display === 'none') return;
  const run = () => {
    inner.querySelectorAll('.lockon').forEach(x => x.remove());
    if(!img.offsetWidth) return;
    const o = lockOverlay(true, true);
    o.style.cssText = 'inset:auto;left:' + img.offsetLeft + 'px;top:' + img.offsetTop + 'px;width:' + img.offsetWidth + 'px;height:' + img.offsetHeight + 'px;border-radius:6px';
    inner.appendChild(o);
    setTimeout(() => o.remove(), 1700);
  };
  if(img.complete && img.naturalWidth) setTimeout(run, 60);
  else img.addEventListener('load', run, {once: true});
}
// ── Versus screen (Compare) ─────────────────────────────────────────────
function openCompareModal(){
  if(compareList.length < 1) return;
  const modal = document.getElementById('compare-modal');
  if(!modal) return;
  const wasOpen = modal.classList.contains('open');
  renderCompareModal();
  const input = document.getElementById('cm-add-input');
  if(input) input.value = '';
  renderCompareSearch();
  modal.classList.add('open');
  modal.setAttribute('aria-hidden','false');
}
// Compare window: search-and-add, remove, and "sales chart" buttons.
(function wireCompareModal(){
  const modal = document.getElementById('compare-modal');
  const input = document.getElementById('cm-add-input');
  const list = document.getElementById('cm-add-results');
  if(!modal || !input || !list) return;
  input.addEventListener('input', renderCompareSearch);
  input.addEventListener('keydown', e => {
    if(e.key === 'Enter'){ const first = list.querySelector('button'); if(first){ e.preventDefault(); first.click(); } }
    if(e.key === 'Escape' && input.value){ e.stopPropagation(); input.value = ''; renderCompareSearch(); }
  });
  list.addEventListener('click', e => {
    const b = e.target.closest('button[data-fig-id]');
    if(!b || compareList.length >= COMPARE_MAX) return;
    toggleCompare(+b.dataset.figId);
    input.value = '';
    renderCompareSearch();
    renderCompareModal();
    input.focus();
  });
  // Listen on the inner panel: it stops clicks from reaching the backdrop
  // (which closes the window), so a listener on the backdrop never fires.
  (modal.querySelector('.cm-inner') || modal).addEventListener('click', e => {
    const rm = e.target.closest('.cm-remove');
    if(rm){
      e.stopPropagation();
      const fig = DATA.find(x => x.key === rm.dataset.key);
      if(fig) toggleCompare(fig.id);
      if(!compareList.length){ closeCompareModal(); return; }
      renderCompareModal();
      renderCompareSearch();
      return;
    }
    const ch = e.target.closest('.cm-chart');
    if(ch){ e.stopPropagation(); closeCompareModal(); openFigure(ch.dataset.figId); return; }
    if(e.target.closest('#cm-slot-add')){ e.stopPropagation(); input.focus(); input.scrollIntoView({block: 'center'}); }
  });
})();
function closeCompareModal(){
  const modal = document.getElementById('compare-modal');
  if(!modal) return;
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden','true');
}

// ── Set completion progress panel ──

// Panel preferences — persist in localStorage so they survive reloads.
// (Defaults restore the original behavior: groupable, "all" filter,
// "most complete first" sort.)
const SC_PREFS_KEY = 'kuji.sc.prefs.v1';
let scFilter = 'all';        // 'all' | 'incomplete' | 'almost'
let scSort   = 'completion-desc';
// Per-row collapse state (session-only — re-applied on every render).
const scCollapsedRows = new Set();
// Panel always starts collapsed on every page load — the user can
// expand it mid-session, but reloading resets to collapsed. (Persisting
// collapsed state caused returning visitors to land on a pre-expanded
// panel even after we changed the new-visitor default.) Filter + sort
// preferences still persist in localStorage; only the collapsed flag is
// session-local.
let scCollapsed = true;
(function loadScPrefs(){
  try{
    const raw = localStorage.getItem(SC_PREFS_KEY);
    if(!raw) return;
    const p = JSON.parse(raw);
    if(p && typeof p === 'object'){
      if(typeof p.filter === 'string')   scFilter = p.filter;
      if(typeof p.sort === 'string')     scSort = p.sort;
    }
    // The "grails" filter was removed; fall back to "all" rather than
    // silently filter with no UI to undo it.
    if(scFilter === 'grails') scFilter = 'all';
    // The "almost" filter was replaced by "complete"; map the prior
    // state to "incomplete" since that's the closest semantic match
    // (almost-done rows were a subset of incomplete) and is still a
    // valid chip the user can re-toggle.
    if(scFilter === 'almost') scFilter = 'incomplete';
  }catch(e){}
})();
function saveScPrefs(){
  try{
    localStorage.setItem(SC_PREFS_KEY, JSON.stringify({
      filter: scFilter, sort: scSort
    }));
  }catch(e){}
}

// Short label for a prize tile: "Prize A" → "A", "LOP" → "★",
// numbered prize names (SMSP, e.g. "01 The Brush") → leading code.
// Anything else falls back to the first two characters so the tile
// stays a uniform width.
function prizeShortLabel(prizeName){
  if(prizeName === 'LOP') return '★';
  const letter = /^Prize ([A-Z])$/.exec(prizeName);
  if(letter) return letter[1];
  const numCode = /^([\d.]+)/.exec(prizeName);
  if(numCode) return numCode[1];
  return prizeName.slice(0, 2).toUpperCase();
}

function renderSetCompletion(){
  const sec = document.getElementById('set-completion-section');
  const list = document.getElementById('sc-list');
  const summary = document.getElementById('sc-summary');
  const controls = document.getElementById('sc-controls');
  if(!sec || !list || !summary) return;

  // Always show the panel — when the collection is empty we render an
  // inviting empty state instead of hiding the feature entirely.
  sec.hidden = false;

  if(collection.size === 0){
    summary.innerHTML = '';
    if(controls) controls.hidden = true;
    list.innerHTML =
      '<div class="sc-empty">'
      + '<div class="sc-empty-icon"><img src="img/opt/dragonball-128.webp" alt="" /></div>'
      + '<div class="sc-empty-text">'
      +   '<strong>Start your collection</strong>'
      +   '<span>Tap the <img class="copy-icon" src="img/opt/dragonball-128.webp" alt="Collection"/> on any figure below to mark it as owned. '
      +   'Your set-by-set progress will appear here.</span>'
      + '</div>'
      + '</div>';
    updateCollectorPanelsVisibility();
    return;
  }

  // Group: for every set in DATA, count owned vs total prizes and stash
  // per-prize info plus the bits needed for sort (year, month).
  const setCounts = {};
  const setOrder = [];
  DATA.forEach(d => {
    if(!setCounts[d.set]){
      setCounts[d.set] = {
        owned: 0, total: 0, setName: d.set,
        setImg: d.setImg || null,
        year: d.year || 0, monthIdx: d.monthIdx || 0,
        prizes: [],
      };
      setOrder.push(d.set);
    }
    const c = setCounts[d.set];
    const isOwned = collection.has(d.key);
    c.total++;
    if(isOwned) c.owned++;
    c.prizes.push({
      id: d.id,
      key: d.key,
      prize: d.prize,
      character: d.character,
      isGrail: !!d.isGrail,
      isLOP: !!d.isLOP,
      owned: isOwned,
      count: getOwnedCount(d.key),
    });
  });

  // All sets the user owns at least one prize from — this is the
  // unfiltered universe the chips and sort operate over.
  const ownedRows = setOrder.map(sn => setCounts[sn]).filter(r => r.owned > 0);

  if(ownedRows.length === 0){
    list.innerHTML =
      '<div class="sc-empty">'
      + '<div class="sc-empty-icon">★</div>'
      + '<div class="sc-empty-text"><strong>No progress to show yet</strong>'
      + '<span>Mark figures from the table below to start tracking sets.</span></div>'
      + '</div>';
    summary.innerHTML = '';
    if(controls) controls.hidden = true;
    updateCollectorPanelsVisibility();
    return;
  }

  // Summary line — totals are always across the user's whole collection,
  // not affected by the active filter. (Filter narrows the visible list,
  // not the headline number.)
  const totalOwned = ownedRows.reduce((n, r) => n + r.owned, 0);
  const totalAcrossSets = ownedRows.reduce((n, r) => n + r.total, 0);
  // Estimated collection value — sum each owned figure's eBay price
  // (preferring eBay USD; falling back to Mercari JPY → USD if no eBay).
  // Multiplied by the owned-count so doubles / triples / etc. contribute
  // their full value. Tracks how many figures had a price vs how many
  // were skipped so the user can see how complete the estimate is.
  let valueUsd = 0, valuedCount = 0, missingCount = 0, totalCopies = 0;
  DATA.forEach(d => {
    const n = getOwnedCount(d.key);
    if(n === 0) return;
    totalCopies += n;
    const usd = ownValueUsd(d).usd;
    if(usd != null){ valueUsd += usd * n; valuedCount += n; }
    else missingCount += n;
  });
  const valueConverted = convertFromTo(valueUsd, 'USD', displayCurrency);
  const valueStr = formatCurrency(valueConverted, displayCurrency);
  const missingNote = missingCount > 0
    ? ` <span class="sc-value-missing">(${missingCount} without market data)</span>`
    : '';
  // If the user has any doubles, mention total copy count so the number
  // is unambiguous (otherwise it looks like the price doesn't match
  // the prize count above).
  const copiesNote = totalCopies > collection.size
    ? ` <span class="sc-value-missing">(${totalCopies} copies total)</span>`
    : '';
  summary.innerHTML =
      '<div class="sc-summary-line">'
    +   '<strong>' + totalOwned + '</strong> / ' + totalAcrossSets
    +   ' prizes across <strong>' + ownedRows.length + '</strong> set' + (ownedRows.length===1?'':'s')
    + '</div>'
    + '<div class="sc-summary-line sc-value-line">'
    +   '<span class="sc-value-label">Estimated value</span> '
    +   '<strong class="sc-value-amount">~' + esc(valueStr) + '</strong>'
    +   copiesNote
    +   missingNote
    + '</div>';
  if(controls){
    controls.hidden = false;
    // Sync the controls' visual state to the saved prefs (only needed on
    // first paint; subsequent user clicks update the DOM directly).
    controls.querySelectorAll('.sc-chip').forEach(c => {
      c.classList.toggle('active', c.dataset.filter === scFilter);
    });
    const sel = document.getElementById('sc-sort-select');
    if(sel && sel.value !== scSort) sel.value = scSort;
  }

  // Apply the active filter chip.
  function passesFilter(r){
    if(scFilter === 'incomplete') return r.owned < r.total;
    if(scFilter === 'complete')   return r.owned === r.total;
    return true; // 'all'
  }
  const filteredRows = ownedRows.filter(passesFilter);

  if(filteredRows.length === 0){
    list.innerHTML = '<div class="sc-empty-filter">No sets match this filter. Try a different chip above.</div>';
    updateCollectorPanelsVisibility();
    return;
  }

  // Apply the active sort. When the sort is the default "most complete",
  // we also group results into Completed / Almost there / In progress.
  // Any other sort produces a flat list.
  const sorters = {
    'completion-desc': (a, b) => (b.owned/b.total) - (a.owned/a.total) || b.owned - a.owned,
    'completion-asc':  (a, b) => (a.owned/a.total) - (b.owned/b.total) || a.owned - b.owned,
    'owned-desc':      (a, b) => b.owned - a.owned || (b.owned/b.total) - (a.owned/a.total),
    'newest':          (a, b) => (b.year - a.year) || (b.monthIdx - a.monthIdx) || a.setName.localeCompare(b.setName),
    'alpha':           (a, b) => a.setName.localeCompare(b.setName),
  };
  const sortFn = sorters[scSort] || sorters['completion-desc'];
  const sortedRows = filteredRows.slice().sort(sortFn);

  // Seven dragon balls for the set, the same rule as the set headings.
  function scBallsHtml(owned, total){
    const lit = owned >= total ? 7 : Math.min(6, Math.max(1, Math.floor(7 * owned / total)));
    let h = '<span class="set-balls' + (lit === 7 ? ' is-full' : '') + '" title="' + owned + ' of ' + total + ' owned">';
    for(let n = 1; n <= 7; n++) h += '<i class="' + (n <= lit ? 'on' : '') + '" style="--i:' + (n - 1) + '">' + dragonBallSvg(n) + '</i>';
    return h + '</span>';
  }
  // What the missing figures would cost today.
  function scCostHtml(r){
    const missing = r.prizes.filter(p => !p.owned);
    if(!missing.length) return '<span class="sc-cost is-done">Set complete</span>';
    let usd = 0, unpriced = 0;
    missing.forEach(p => { const d = DATA.find(x => x.key === p.key); const v = d ? ownValueUsd(d).usd : null; if(v) usd += v; else unpriced++; });
    const money = usd ? 'about <b>' + esc(formatCurrency(convertFromTo(usd, 'USD', displayCurrency), displayCurrency)) + '</b> to finish' : '';
    const noPrice = unpriced ? (usd ? ' + ' : '') + unpriced + ' with no price yet' : '';
    return '<span class="sc-cost">' + missing.length + ' to go' + (money || noPrice ? ' · ' : '') + money + noPrice + '</span>';
  }
  // One album card per set: every figure in the set as a small picture,
  // owned ones in colour, missing ones dark with today's price on them.
  const _byId = new Map(DATA.map(d => [d.id, d]));
  function renderRow(r){
    const isComplete = r.owned === r.total;
    const isAlmost = !isComplete && (r.owned/r.total) >= 0.75;
    const setSlug = SLUG_BY_SET[r.setName] || slugifySetName(r.setName);
    const thumbStyle = r.setImg ? ' style="background-image:url(\'' + esc(r.setImg) + '\')"' : '';
    const figs = r.prizes.map(p => {
      const d = _byId.get(p.id) || {};
      const usd = p.owned ? null : (ownValueUsd(d) || {}).usd;
      const price = usd ? formatCurrency(Math.round(convertFromTo(usd, 'USD', displayCurrency)), displayCurrency).replace(/\.00$/, '') : '';
      const label = p.isLOP ? 'LOP' : prizeShortLabel(p.prize);
      const title = [p.prize, p.character || '', p.isGrail ? '(grail)' : '', p.owned ? '· owned' : '· missing' + (price ? ' · about ' + price : '')].filter(Boolean).join(' ');
      const img = d.dbKujiImg || d.setImg || '';
      // Missing figures get an "Own" button right on the picture: it shows on
      // hover (or as a small + on touch screens), so nobody has to open the
      // figure and scroll to mark it.
      return '<span class="sc-fig-wrap">'
        + '<button type="button" class="sc-fig ' + (p.owned ? 'owned' : 'missing') + '" data-fig-id="' + p.id + '" title="' + esc(title) + '" aria-label="' + esc(title) + '">'
        + (img ? '<img src="' + esc(img) + '" alt="" loading="lazy" decoding="async" onerror="this.style.display=\'none\'">' : '')
        + '<i>' + esc(label) + '</i>'
        + (p.owned ? '' : '<u>' + esc(price || '?') + '</u>')
        + '</button>'
        + (p.owned ? '' : '<button type="button" class="sc-own" data-own-id="' + p.id + '" title="I own this" aria-label="Mark ' + esc([p.prize, p.character || ''].join(' ').trim()) + ' as owned"><span aria-hidden="true">+</span><b> Own</b></button>')
        + '</span>';
    }).join('');
    return '<div class="sc-card' + (isComplete ? ' complete' : '') + (isAlmost ? ' almost' : '') + '">'
      + '<div class="sc-card-head">'
      +   '<a class="sc-card-thumb" href="#/sets/' + setSlug + '" aria-hidden="true" tabindex="-1"' + thumbStyle + '></a>'
      +   '<a class="sc-card-name" href="#/sets/' + setSlug + '">' + esc(r.setName) + '</a>'
      +   '<span class="sc-card-frac">' + r.owned + ' / ' + r.total + '</span>'
      + '</div>'
      + '<div class="sc-figs' + (r.prizes.length > 9 ? ' many' : '') + '">' + figs + '</div>'
      + '<div class="sc-prog">' + scBallsHtml(r.owned, r.total) + scCostHtml(r) + '</div>'
      + '</div>';
  }

  const parts = [];
  // The album is one even grid: a finished set has a green edge and an
  // almost-finished one a gold edge, so the old group headings are not used.
  const useGroups = false;
  if(useGroups){
    const complete = sortedRows.filter(r => r.owned === r.total);
    const almost   = sortedRows.filter(r => r.owned < r.total && (r.owned/r.total) >= 0.75);
    const inProg   = sortedRows.filter(r => r.owned < r.total && (r.owned/r.total) <  0.75);
    if(complete.length){
      parts.push('<div class="sc-group-label sc-group-complete">✓ Completed</div>');
      parts.push(complete.map(renderRow).join(''));
    }
    if(almost.length){
      parts.push('<div class="sc-group-label sc-group-almost">★ Almost there</div>');
      parts.push(almost.map(renderRow).join(''));
    }
    if(inProg.length){
      if(complete.length || almost.length){
        parts.push('<div class="sc-group-label">In progress</div>');
      }
      parts.push(inProg.map(renderRow).join(''));
    }
  } else {
    parts.push(sortedRows.map(renderRow).join(''));
  }
  list.innerHTML = parts.join('');
  updateCollectorPanelsVisibility();
}

function updateCollectorPanelsVisibility(){
  const wrap = document.getElementById('collector-panels');
  if(!wrap) return;
  const sc = document.getElementById('set-completion-section');
  const anyVisible = (sc && !sc.hidden);
  // Show the wrap iff the set-completion child has content.
  wrap.hidden = !anyVisible;
}

// ── Event wiring (idempotent — runs once at boot) ──
// Compare button click: delegated on body so it fires for buttons in
// rebuilt rows, mobile cards, and set-detail prizes.
document.body.addEventListener('click', e => {
  const btn = e.target.closest && e.target.closest('.compare-btn');
  if(!btn) return;
  e.stopPropagation();
  const id = +btn.dataset.figId;
  if(!isNaN(id)) toggleCompare(id);
});
// Compare bar action buttons.
const _cbBtn = document.getElementById('cb-compare-btn');
if(_cbBtn) _cbBtn.addEventListener('click', openCompareModal);
const _cbClr = document.getElementById('cb-clear-btn');
if(_cbClr) _cbClr.addEventListener('click', clearCompareList);
// Compare modal: backdrop closes; inner content stops propagation in HTML.
const _cmpModalEl = document.getElementById('compare-modal');
if(_cmpModalEl) _cmpModalEl.addEventListener('click', closeCompareModal);
const _cmpCloseBtn = document.getElementById('cm-close-btn');
if(_cmpCloseBtn) _cmpCloseBtn.addEventListener('click', e => { e.stopPropagation(); closeCompareModal(); });
document.addEventListener('keydown', e => {
  const m = document.getElementById('compare-modal');
  if(m && m.classList.contains('open') && e.key === 'Escape') closeCompareModal();
});
// Collector panel collapse toggle — persists across reloads (V2).
const _scToggle = document.getElementById('sc-toggle');
const _scSection = document.getElementById('set-completion-section');
if(_scSection && scCollapsed){
  _scSection.classList.add('collapsed');
  if(_scToggle) _scToggle.setAttribute('aria-expanded', 'false');
}
if(_scToggle) _scToggle.addEventListener('click', () => {
  const sec = document.getElementById('set-completion-section');
  if(!sec) return;
  sec.classList.toggle('collapsed');
  scCollapsed = sec.classList.contains('collapsed');
  _scToggle.setAttribute('aria-expanded', !scCollapsed);
  saveScPrefs();
});

// Filter chips
document.querySelectorAll('#sc-controls .sc-chip').forEach(chip => {
  chip.addEventListener('click', () => {
    scFilter = chip.dataset.filter || 'all';
    saveScPrefs();
    renderSetCompletion();
  });
});
// Sort dropdown
const _scSort = document.getElementById('sc-sort-select');
if(_scSort){
  _scSort.value = scSort;
  _scSort.addEventListener('change', () => {
    scSort = _scSort.value || 'completion-desc';
    saveScPrefs();
    renderSetCompletion();
  });
}
// Per-row collapse toggle (event-delegated since rows are re-rendered
// on every render pass). Click "▼" → row collapses (tiles + qty editor
// + bar hide). Click "▲" → row expands.
document.addEventListener('click', e => {
  const btn = e.target.closest && e.target.closest('.sc-row-collapse');
  if(!btn) return;
  e.preventDefault();
  e.stopPropagation();
  const setName = btn.dataset.collapseSet;
  if(!setName) return;
  if(scCollapsedRows.has(setName)) scCollapsedRows.delete(setName);
  else scCollapsedRows.add(setName);
  if(typeof renderSetCompletion === 'function') renderSetCompletion();
});
// View-tab switch + hash change: refresh whether the collector panels show.
document.querySelectorAll('.view-tab').forEach(tab => {
  tab.addEventListener('click', () => setTimeout(updateCollectorPanelsVisibility, 0));
});
window.addEventListener('hashchange', () => setTimeout(updateCollectorPanelsVisibility, 0));

/* ════════════════════════════════════════════════════════════════════════
   /CHUNK 2
   ════════════════════════════════════════════════════════════════════════ */

const SAGAS = [
  "Emperor Pilaf Saga","21st Tenkaichi Budokai Saga","Red Ribbon Army Saga",
  "Fortuneteller Baba Saga","22nd Tenkaichi Budokai Saga","King Piccolo Saga",
  "23rd Tenkaichi Budokai Saga","Saiyan Saga","Namek Saga","Android Saga","Cell Saga","Buu Saga",
  "Beerus Saga","Resurrection F Saga","Universe 6 Saga","Future Saga",
  "Tournament of Power Saga","Movies Saga","Bardock Saga","Daima Saga",
  "Black Star Dragon Ball Saga","Baby Saga","Super 17 Saga","Shadow Dragon Saga",
  "Galactic Patrol Saga","Super Dragon Ball Heroes Saga","Dragon Ball Legends Saga"
];

const ANIMES = [
  "Dragon Ball","Dragon Ball Z","Dragon Ball GT",
  "Super Dragon Ball Heroes","Dragon Ball Super","Dragon Ball Daima",
  "Dragon Ball Legends"  // game; one collab prize (Shallot)
];

// MONTH_IDX, JPY_PER_USD, and figureValueUsd are defined elsewhere in this script.

const GRAIL_FIGURES = {
  "Dragon Ball Memories": ["A","B","C","LOP"],
  "The Greatest Saiyan": ["A","B","C","LOP"],
  "Extreme Saiyan": ["A","B","C","LOP"],
  "History of Rivals": ["B","LOP"],
  "Ultimate Variation": ["LOP"],
  "Strong Chains!!": ["A","B","C","D","LOP"],
  "Dragon Ball VS Omnibus": ["B","E","F","LOP"],
  "Super Dragon Ball Heroes Saga": ["LOP"],
  "EX: Warriors Who Protect the Earth": ["C","D","LOP"],
  "Dragon Ball vs Omnibus Z": ["D","LOP"],
  "EX: Super Decisive Battle of the World": ["A","C"],
  "Back to the Film": ["A","F","LOP"],
  "Super Dragon Ball Heroes: 3rd Mission": ["E"],
  "Dragon Ball vs Omnibus Super": ["A","D","E","F","LOP"],
  "EX: Fear of Androids": ["B","D","E"],
  "Dragon Ball Super: Super Hero": ["LOP"],
  "History of the Film": ["LOP"],
  "Dragon Ball vs Omnibus Ultra": ["LOP"],
  "EX: Fear!! Frieza Army": ["B"],
  "Dragon Ball vs Omnibus Brave": ["C","E"],
  "Super Dragon Ball Heroes: 5th Mission": ["D"],
  "EX: Temple Above the Clouds": ["LOP"],
  "Dragon Ball vs Omnibus Cross": ["D"],
  "SMSP — The Vegeta": ["02 The Original","03 The Tones"],
  "SMSP — The Son Goku": ["01 The Brush","02 The Original","04 Two Dimensions","1.5 Original II"],
  "Dragon Ball Genkidamatsuri": ["Goku SSJ","Vegeta SSJ","Goku Ultra Instinct"],
};


// Sort RAW_SETS by date descending (newest first).
RAW_SETS.sort((a,b) => {
  function parseDate(s){
    if(!s) return {month:0, year:0};
    const parts = s.split(' ');
    if(parts.length===2) return {month: MONTH_IDX[parts[0]]||0, year: +parts[1]};
    return {month: 0, year: +parts[0]};
  }
  const da = parseDate(a.dateStr), db = parseDate(b.dateStr);
  return (db.year-da.year) || (db.month-da.month);
});

// Build flat data array
let DATA = [];
let idCounter = 0;
RAW_SETS.forEach(s=>{
  let mo, yr;
  const parts = s.dateStr.split(' ');
  if(parts.length===2){ mo = parts[0]; yr = parts[1]; }
  else { mo = 'January'; yr = parts[0]; }
  s.prizes.forEach(prize=>{
    const [prizeName, character, mfcId, bbts, mercari, ebay, sagaO, animeO, bbtsLink, dbKujiImg, priceMeta] = prize;
    let saga = sagaO || s.saga || null;
    let anime = animeO || s.anime || null;
    let sagaUncertain = false, animeUncertain = false;
    if(saga && saga.endsWith('?')){ saga = saga.slice(0,-1); sagaUncertain = true; }
    if(anime && anime.endsWith('?')){ anime = anime.slice(0,-1); animeUncertain = true; }
    const pm = (priceMeta && typeof priceMeta === 'object') ? priceMeta : {};
    const figureKey = `${s.set}|${prizeName}|${character}`;
    DATA.push({
      id: idCounter++,
      key: figureKey,
      set: s.set,
      setNameJP: s.setNameJP || null,
      dateStr: s.dateStr,
      type: s.type,
      year: +yr,
      monthIdx: MONTH_IDX[mo]||0,
      prize: prizeName,
      character,
      mfcId: mfcId||null,
      bbts: bbts||null,
      bbtsLink: bbtsLink||null,
      mercari: mercari||null,
      ebay: ebay||null,
      mercariUpdated: pm.mercariUpdated || null,
      ebayUpdated:    pm.ebayUpdated    || null,
      line: typeof pm.line === 'string' ? pm.line : null,   // official product line when it differs from the set's label
      mercariHistory: Array.isArray(pm.mercariHistory) ? pm.mercariHistory : null,
      ebayHistory:    Array.isArray(pm.ebayHistory)    ? pm.ebayHistory    : null,
      saga, sagaUncertain,
      anime, animeUncertain,
      dbKujiImg: dbKujiImg||null,
      setImg: s.setImg||null,
      isLOP: prizeName==='LOP',
      // Every SMSP figure is automatically a grail — the entire SMSP
      // line is considered grail-tier on this site. All other set
      // types fall back to the explicit GRAIL_FIGURES lookup table.
      isGrail: s.type === 'smsp' || isGrailFigure(s.set, prizeName)
    });
  });
});

// Note: userEdits + slugifySetName are still declared at their original
// position higher up in this script; do not re-declare them here.
const SET_BY_SLUG = {};
const SLUG_BY_SET = {};
RAW_SETS.forEach(s=>{
  const slug = slugifySetName(s.set);
  SET_BY_SLUG[slug] = s.set;
  SLUG_BY_SET[s.set] = slug;
});
// Sets that are not out yet start folded under a "Coming soon" heading, so the
// first rows people see have prices. A tap on the heading opens them.
RAW_SETS.forEach(s => { const d = DATA.find(x => x.set === s.set); if(d && isUnreleased(d)) collapsedSets.add(s.set); });

const KEY_BY_ID = {};
DATA.forEach(d => { KEY_BY_ID[d.id] = d.key; });

// Legacy numeric-id wishlist/collection data can now be resolved safely.
_flushPendingIdMigrations();

// Populate the <select> filter dropdowns (Year, Kuji Set, Saga, Anime)
// with their <option> children. Without this the dropdowns only show
// their placeholder "All Years" / "All Sagas" / etc. text and clicking
// them feels broken because there's nothing to drop down to.
populateFilters();

// Read URL state AFTER filters are populated so saved <select> values find
// the matching <option> to select.
readUrlState();
refreshRangeCurrencyLabels();
if(sortCol){
  const th = document.querySelector(`thead th.sortable[data-col="${sortCol}"]`);
  if(th) th.classList.add(sortDir==='asc'?'sort-asc':'sort-desc');
}
updateViewCounts();
renderStats();
renderTop10();
renderTable();
refreshFxRates();
renderCompareBar();
renderSetCompletion();
updateCollectorPanelsVisibility();

// ── External eBay price feed (data/ebay-prices.json) ──────────────────
// On-demand snapshots maintained per figure — refreshed when Claude is
// asked to scrape a specific figure / set, NOT on a schedule. We merge
// the file's contents into the in-memory DATA array on boot so the
// table / sparklines / Top 10 reflect the latest refresh as soon as
// it lands. If the file is missing or empty the site keeps using
// whatever is baked into the HTML — graceful degradation.
// Compute a true trailing-3-month average from a sales history, so the
// displayed number matches its "Last 3-mo avg" caption.
//
// The 90-day window ends at the figure's most recent recorded sale rather
// than at today. Prices are refreshed in manual batches, so anchoring to
// today would blank every figure whose last sale predates the window and
// empty most of the table. Each row already renders its own "Last updated"
// date next to the price, so the window's end is visible to the reader.
//
// Rows are sorted before use: the previous code took history[length-1] as
// "latest", which silently produced a wrong headline if a back-dated sale
// was ever appended by hand.
function trailing3moAvg(history){
  if(!Array.isArray(history) || !history.length) return null;
  // Drop unparseable dates up front. Sorting them in would let a single
  // malformed row sit at the end of the list and blank out the figure's
  // price entirely, since the window is anchored to the last row's date.
  const rows = history
    .filter(r => r && r.price != null && !isNaN(+r.price) && typeof r.date === 'string')
    .map(r => ({price: +r.price, t: Date.parse(r.date)}))
    .filter(r => !isNaN(r.t))
    .sort((a, b) => a.t - b.t);
  if(!rows.length) return null;
  const cutoff = rows[rows.length - 1].t - 90 * 864e5;
  const win = rows.filter(r => r.t >= cutoff);
  if(!win.length) return null;
  const mean = win.reduce((sum, r) => sum + r.price, 0) / win.length;
  return Math.round(mean * 100) / 100;
}

// "Freshest typical price" for CONFIRMED-NEW eBay sales (rows carrying
// condition:"new" in data/ebay-prices.json).
//   - Prefer sales from the 90 days before the figure's last refresh
//     (needs 5+ sales from 3+ listings).
//   - Otherwise use this year's sales (3+ sales from 2+ listings).
//   - Otherwise use the sales since PRICE_RECENT_START (3+ sales from 2+
//     listings).
//   - Otherwise, for rare figures, reach back to PRICE_FLOOR_DATE, but only
//     when that adds up to 3+ sales from 2+ listings. If it does not, the
//     few sales since PRICE_RECENT_START stand on their own (low confidence).
//   - The headline is the MEDIAN (middle sale), so one freak auction can't
//     drag it. Sale count, low-high range and the window used are shown;
//     fewer than 3 sales, or a single listing, is flagged low confidence.
// A row may carry qty (several sales of one listing, at its average price);
// one listing counts as at most 3 sales, and a price needs at least 2 listings
// behind it, so a single seller cannot set the price.
// Figures with no confirmed-new rows return null and keep their old price.
const PRICE_FLOOR_DATE = '2024-01-01';   // never look further back than this
const PRICE_RECENT_START = '2025-01-01'; // preferred floor; 2024 is only for rare figures
const PRICE_YEAR_START = '2026-01-01';   // "this year" window
const PRICE_FRESH_DAYS = 90;
const PRICE_MIN_SALES  = 3;
function typicalNewPrice(history, anchorIso){
  if(!Array.isArray(history)) return null;
  const floor = Date.parse(PRICE_FLOOR_DATE);
  const listings = [];
  history.forEach(r => {
    if(!r || r.condition !== 'new' || r.price == null || isNaN(+r.price) || typeof r.date !== 'string') return;
    const t = Date.parse(r.date);
    if(isNaN(t) || t < floor) return;
    // one listing counts as 3 sales at most, so a single seller cannot set the price
    listings.push({price: +r.price, t, q: Math.max(1, Math.min(3, Math.round(+r.qty || 1)))});
  });
  if(!listings.length) return null;
  let anchor = Date.parse(anchorIso || '');
  if(isNaN(anchor)) anchor = Math.max.apply(null, listings.map(r => r.t));
  const count = arr => arr.reduce((n, r) => n + r.q, 0);
  // 1) last 90 days, if it holds 5+ sales from 3+ listings
  // 2) otherwise this year, if it holds 3+ sales from 2+ listings
  // 3) otherwise since PRICE_RECENT_START, if it holds 3+ sales from 2+ listings
  // 4) otherwise everything since PRICE_FLOOR_DATE, if THAT holds 3+ from 2+
  // 5) otherwise the few sales since PRICE_RECENT_START (or, failing that, all)
  const fresh  = listings.filter(r => r.t >= anchor - PRICE_FRESH_DAYS * 864e5);
  const year   = listings.filter(r => r.t >= Date.parse(PRICE_YEAR_START));
  const recent = listings.filter(r => r.t >= Date.parse(PRICE_RECENT_START));
  const solid  = arr => count(arr) >= PRICE_MIN_SALES && arr.length >= 2;
  let use, win;
  if(count(fresh) >= 5 && fresh.length >= 3){ use = fresh; win = '3mo'; }
  else if(solid(year)){ use = year; win = 'ytd'; }
  else if(solid(recent)){ use = recent; win = 'y25'; }
  else if(solid(listings) || !recent.length){ use = listings; win = recent.length === listings.length ? 'y25' : 'y24'; }
  else { use = recent; win = 'y25'; }
  const p = [];
  use.forEach(r => { for(let i = 0; i < r.q; i++) p.push(r.price); });
  p.sort((a, b) => a - b);
  const mid = p.length >> 1;
  const median = p.length % 2 ? p[mid] : (p[mid - 1] + p[mid]) / 2;
  return {
    price: Math.round(median * 100) / 100,
    n: p.length, lo: p[0], hi: p[p.length - 1],
    window: win,
    low: p.length < PRICE_MIN_SALES || use.length < 2
  };
}

fetch('data/ebay-prices.json', {cache: 'no-cache'})
  .then(r => r.ok ? r.json() : null)
  .then(prices => {
    if(!prices || typeof prices !== 'object') return;
    let merged = 0;
    Object.entries(prices).forEach(([key, payload]) => {
      if(!payload || typeof payload !== 'object') return;
      const d = DATA.find(f => f.key === renamedKey(key));
      if(!d) return;
      if(Array.isArray(payload.ebayHistory)) d.ebayHistory = payload.ebayHistory;
      if(typeof payload.ebayUpdated === 'string') d.ebayUpdated = payload.ebayUpdated;
      // Headline eBay value = mean of sales in the trailing 3-month window.
      // This previously took the single most recent sale while the cell was
      // captioned "Last 3-mo avg", so one unusually high or low bid was shown
      // to collectors as an average — often 2-3x off the real figure.
      if(Array.isArray(payload.ebayHistory) && payload.ebayHistory.length){
        const tp = typicalNewPrice(payload.ebayHistory, payload.ebayUpdated);
        if(tp){
          d.ebay = tp.price;
          d.ebayStats = tp;
        } else {
          // No confirmed-new sales on file: keep the older trailing average.
          const avg = trailing3moAvg(payload.ebayHistory);
          if(avg != null) d.ebay = avg;
        }
      }
      merged++;
    });
    if(merged > 0){
      // Re-render the dependent surfaces with the new prices.
      renderTable();
      renderStats();
      renderTop10();
      if(typeof renderSetCompletion === 'function') renderSetCompletion();
    }
    renderRefreshBadge();
  })
  .catch(() => { renderRefreshBadge(); /* graceful: keep in-HTML data */ })
  .finally(() => _priceFeedDone());

// Shop prices (data/retail-prices.json): {key: {usd, store, url, inStock, checked}}.
// Only used for what a figure counts for in a collection; see ownValueUsd().
fetch('data/retail-prices.json?d=' + new Date().toISOString().slice(0, 10))
  .then(r => r.ok ? r.json() : null)
  .then(shops => {
    if(!shops || typeof shops !== 'object') return;
    let merged = 0;
    Object.entries(shops).forEach(([key, v]) => {
      const d = DATA.find(f => f.key === renamedKey(key));
      if(d && v && typeof v === 'object'){ d.retail = v; merged++; }
    });
    if(merged){
      if(typeof renderSetCompletion === 'function') renderSetCompletion();
      if(typeof updateScouterBtnPower === 'function') updateScouterBtnPower();
    }
  })
  .catch(() => {})
  .finally(() => _priceFeedDone());

// Mercari Japan: same method as eBay above. data/mercari-prices.json holds
// only brand-new ("新品、未使用") sold listings, one row per sale
// ({date, price in yen, id}), so every row counts as condition "new".
// Figures missing from the file keep the older Mercari number.
fetch('data/mercari-prices.json', {cache: 'no-cache'})
  .then(r => r.ok ? r.json() : null)
  .then(prices => {
    if(!prices || typeof prices !== 'object') return;
    let merged = 0;
    Object.entries(prices).forEach(([key, payload]) => {
      if(!payload || !Array.isArray(payload.mercariHistory) || !payload.mercariHistory.length) return;
      const d = DATA.find(f => f.key === renamedKey(key));
      if(!d) return;
      const rows = payload.mercariHistory.map(r => ({date: r.date, price: r.price, condition: 'new'}));
      const tp = typicalNewPrice(rows, payload.mercariUpdated);
      if(!tp) return;
      d.mercari = Math.round(tp.price);
      d.mercariStats = tp;
      d.mercariHistory = payload.mercariHistory;
      if(typeof payload.mercariUpdated === 'string') d.mercariUpdated = payload.mercariUpdated;
      merged++;
    });
    if(merged > 0){
      renderTable();
      renderStats();
      renderTop10();
      if(typeof renderSetCompletion === 'function') renderSetCompletion();
    }
    renderRefreshBadge();
  })
  .catch(() => { /* graceful: keep the older Mercari numbers */ })
  .finally(() => _priceFeedDone());

// Cheap insurance: surface any unhandled promise rejections in the
// console instead of letting them disappear. Useful during the maintainer's
// hiatus periods when bugs may otherwise sit undiagnosed.
window.addEventListener('unhandledrejection', ev => {
  console.warn('Unhandled promise rejection:', ev.reason);
});

// Manually-bumped on each deploy so visitors see when the static site
// itself was last refreshed (distinct from the price-data refresh,
// which comes from DATA's per-prize ebayUpdated / mercariUpdated).
const SITE_BUILD_DATE = '2026-12-01';

// Populate the footer "Site status" strip: Mercari JP + eBay refresh
// pills with staleness-tiered dot color, plus the latest set name
// and the site build date. Replaces the older single-pill
// refresh-badge. Each pill is hidden individually if its source
// has no dates; the whole strip is hidden if nothing resolves at all.
function renderRefreshBadge(){
  const block = document.getElementById('site-status');
  if(!block) return;
  // Compute most-recent date per source in a single DATA pass.
  let latestEbay = '';
  let latestMercari = '';
  for(const d of DATA){
    if(typeof d.ebayUpdated === 'string' && d.ebayUpdated > latestEbay) latestEbay = d.ebayUpdated;
    if(typeof d.mercariUpdated === 'string' && d.mercariUpdated > latestMercari) latestMercari = d.mercariUpdated;
  }
  function renderPill(prefix, dateStr){
    const pill = document.getElementById(prefix);
    const valueEl = document.getElementById(prefix + '-text');
    const dotEl = pill && pill.querySelector('.status-dot');
    if(!pill || !valueEl || !dotEl) return false;
    if(!dateStr){ pill.hidden = true; return false; }
    const parsed = new Date(dateStr + 'T00:00:00Z');
    if(isNaN(parsed.getTime())){ pill.hidden = true; return false; }
    const diffDays = Math.max(0, Math.floor((Date.now() - parsed.getTime()) / 86400000));
    let when;
    if(diffDays === 0) when = 'today';
    else if(diffDays === 1) when = 'yesterday';
    else if(diffDays < 14) when = `${diffDays}d ago`;
    else when = parsed.toLocaleDateString(undefined, {year:'numeric', month:'short', day:'numeric'});
    // Staleness color tier.
    let dotColor;
    if(diffDays <= 3)       dotColor = 'var(--green)';
    else if(diffDays <= 7)  dotColor = 'var(--cyan)';
    else if(diffDays <= 14) dotColor = 'var(--orange)';
    else                    dotColor = 'var(--red)';
    dotEl.style.color = dotColor;
    valueEl.textContent = when;
    pill.title = `Last refresh: ${dateStr}`;
    pill.hidden = false;
    return true;
  }
  const hasEbay     = renderPill('status-ebay', latestEbay);
  const hasMercari  = renderPill('status-mercari', latestMercari);
  // Site build date.
  const buildEl = document.getElementById('status-build-date');
  if(buildEl) buildEl.textContent = SITE_BUILD_DATE;
  // Reveal the strip if at least one field is populated.
  block.hidden = !(hasEbay || hasMercari || SITE_BUILD_DATE);
}
// First paint uses in-HTML data; the fetch then re-renders with fresh
// dates once data/ebay-prices.json arrives.
renderRefreshBadge();

// Hide the side watermarks (Cell on right, Shenron on left) once the
// user scrolls down to the Toriyama manga-spine art. Without this,
// Shenron's coiled body would scroll under the Capsule Corp ink in
// the footer and the spine banner, distorting both. IntersectionObserver
// flips a `below-fold` class on <body>; CSS handles the fade.
(function(){
  const spine = document.getElementById('art-shelf') || document.getElementById('toriyama-spine');
  if(!spine || !('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      // Hide when the spine intersects the viewport OR is above it
      // (we've scrolled past it). Show when it's fully below us still.
      const past = entry.isIntersecting || entry.boundingClientRect.top <= 0;
      document.body.classList.toggle('below-fold', past);
    });
  }, { threshold: 0, rootMargin: '0px' });
  io.observe(spine);
})();


// ── Since your last visit (2026-12-01) ────────────────────────────────
// Once all three price files have loaded, compare the wishlist and
// collection with what this browser saw last time. Only after a new price
// refresh, and only when something moved, a pop-up says what changed.
let _priceFeedsLeft = 3;
function _priceFeedDone(){ if(--_priceFeedsLeft === 0) setTimeout(_sinceLastVisit, 1200); }
function _sinceLastVisit(){
  const KEY = 'kuji.lastSeen.v1';
  let checked = '';
  DATA.forEach(d => [d.ebayUpdated, d.mercariUpdated].forEach(v => { if(typeof v === 'string' && v > checked) checked = v; }));
  checked = checked.slice(0, 10);
  const price = d => { const v = ownValueUsd(d); return v && v.usd ? Math.round(v.usd) : null; };
  const now = {checked, w: {}, c: {}};
  DATA.forEach(d => {
    if(watchlist.has(d.key)){ const p = price(d); if(p) now.w[d.key] = p; }
    if(collection.has(d.key)){ const p = price(d); if(p) now.c[d.key] = p * (getOwnedCount(d.key) || 1); }
  });
  let prev = null;
  try{ prev = JSON.parse(localStorage.getItem(KEY) || 'null'); }catch(e){}
  try{ localStorage.setItem(KEY, JSON.stringify(now)); }catch(e){}
  if(!prev || !prev.checked || !checked || prev.checked >= checked) return;
  let cheaper = 0, pricier = 0, cDelta = 0;
  Object.entries(prev.w || {}).forEach(([k, p]) => { const n = now.w[k]; if(!n) return; if(n < p * .97) cheaper++; else if(n > p * 1.03) pricier++; });
  Object.entries(prev.c || {}).forEach(([k, p]) => { const n = now.c[k]; if(n) cDelta += n - p; });
  cDelta = Math.round(cDelta);
  const parts = [];
  if(cheaper) parts.push('<b>' + cheaper + '</b> wishlist figure' + (cheaper > 1 ? 's' : '') + ' got cheaper');
  if(pricier) parts.push('<b>' + pricier + '</b> went up');
  if(Math.abs(cDelta) >= 1) parts.push('your collection is ' + (cDelta > 0 ? 'up' : 'down') + ' <b>' + _usd0(Math.abs(cDelta)) + '</b>');
  if(!parts.length || !window.showAchievement) return;
  const day = new Date(checked + 'T00:00:00').toLocaleDateString('en-GB', {day: 'numeric', month: 'short'});
  window.showAchievement({
    label: 'Since your last visit',
    title: 'Prices refreshed',
    what: parts.join(' · ') + '.',
    next: 'New prices checked ' + day + '. Open Wishlist or Collection to see them.',
    art: 'img/scouter-bg-reticle.jpg',   // the scouter taking a new reading
  });
}

// ── Move my collection to another device (2026-12-01) ─────────────────
// No accounts: the wishlist and collection are packed into a link (each
// figure as a 3-byte fingerprint of its key), shown as a QR code to scan
// with a phone. Opening the link offers to add them in that browser.
function _fp(key){ let h = 0x811c9dc5; for(let i = 0; i < key.length; i++){ h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 8) & 0xffffff; }
function _b64u(bytes){ let s = ''; bytes.forEach(b => s += String.fromCharCode(b)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function _unb64u(t){ const s = atob(t.replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, c => c.charCodeAt(0)); }
function packCollection(){
  const out = [1], vint = n => { while(n > 127){ out.push((n & 127) | 128); n >>>= 7; } out.push(n); };
  const fp3 = k => { const h = _fp(k); out.push(h >>> 16, (h >>> 8) & 255, h & 255); };
  const owned = DATA.filter(d => collection.has(d.key)), watched = DATA.filter(d => watchlist.has(d.key));
  vint(owned.length); owned.forEach(d => fp3(d.key));
  const multi = owned.map((d, i) => [i, getOwnedCount(d.key) || 1]).filter(x => x[1] > 1);
  vint(multi.length); multi.forEach(([i, n]) => { vint(i); out.push(Math.min(255, n)); });
  vint(watched.length); watched.forEach(d => fp3(d.key));
  return {code: _b64u(out), owned: owned.length, watched: watched.length};
}
function unpackCollection(code){
  const b = _unb64u(code); let p = 0;
  const vint = () => { let n = 0, sh = 0, x; do{ x = b[p++]; n |= (x & 127) << sh; sh += 7; } while(x & 128); return n; };
  const fp3 = () => (b[p++] << 16) | (b[p++] << 8) | b[p++];
  if(b[p++] !== 1) throw new Error('version');
  const byFp = {}; DATA.forEach(d => { byFp[_fp(d.key)] = d.key; });
  const owned = []; for(let n = vint(), i = 0; i < n; i++) owned.push(byFp[fp3()] || null);
  const counts = {}; for(let n = vint(), i = 0; i < n; i++){ const ix = vint(); counts[ix] = b[p++]; }
  const watched = []; for(let n = vint(), i = 0; i < n; i++) watched.push(byFp[fp3()] || null);
  return {owned: owned.map((k, i) => k && [k, counts[i] || 1]).filter(Boolean), watched: watched.filter(Boolean)};
}
function _kModal(html){
  const ov = document.createElement('div'); ov.className = 'k-modal'; ov.innerHTML = '<div class="k-modal-box" role="dialog" aria-modal="true">' + html + '</div>';
  ov.addEventListener('click', e => { if(e.target === ov || e.target.closest('[data-k-close]')) ov.remove(); });
  document.addEventListener('keydown', function esc(e){ if(e.key === 'Escape'){ ov.remove(); document.removeEventListener('keydown', esc); } });
  document.body.appendChild(ov); return ov;
}
function openMoveCollection(){
  const pk = packCollection();
  if(!pk.owned && !pk.watched){ _kModal('<h3>Move to another device</h3><p>Your collection and wishlist are empty on this device, so there is nothing to move yet.</p><div class="k-modal-btns"><button type="button" data-k-close>OK</button></div>'); return; }
  const url = location.origin + location.pathname + '#/move/' + pk.code;
  let qr = ''; try{ qr = qrSvg(url); }catch(e){ qr = ''; }
  const ov = _kModal('<h3>Move to another device</h3>'
    + '<p>' + pk.owned + ' figure' + (pk.owned === 1 ? '' : 's') + ' in your collection and ' + pk.watched + ' on your wishlist.</p>'
    + (qr ? '<div class="k-qr">' + qr + '</div><p class="k-small">Point your phone\'s camera at the code. The site opens and asks to add them; nothing is removed from either device.</p>'
          : '<p class="k-small">Your collection is too big for a code, so send yourself this link instead.</p>')
    + '<div class="k-modal-btns"><button type="button" class="k-copy">🔗 Copy link</button><button type="button" data-k-close>Done</button></div>');
  ov.querySelector('.k-copy').addEventListener('click', async ev => {
    const btn = ev.currentTarget;
    if(window.matchMedia('(pointer:coarse)').matches && navigator.share){ try{ await navigator.share({title: 'My Ichiban Kuji collection', url}); }catch(e){} return; }
    try{ await navigator.clipboard.writeText(url); btn.textContent = '✓ Link copied'; }catch(e){ prompt('Copy this link:', url); }
  });
}
function offerMovedCollection(code){
  try{ history.replaceState(null, '', location.pathname + location.search); }catch(e){}
  let data; try{ data = unpackCollection(code); }catch(e){ return; }
  const newOwned = data.owned.filter(([k, n]) => !collection.has(k) || (getOwnedCount(k) || 1) < n);
  const newWatch = data.watched.filter(k => !watchlist.has(k));
  if(!newOwned.length && !newWatch.length){ _kModal('<h3>Already here</h3><p>Everything in that link is already on this device.</p><div class="k-modal-btns"><button type="button" data-k-close>OK</button></div>'); return; }
  const ov = _kModal('<h3>Add a moved collection?</h3><p>This link adds <b>' + newOwned.length + '</b> figure' + (newOwned.length === 1 ? '' : 's') + ' to your collection and <b>' + newWatch.length + '</b> to your wishlist on this device. Nothing already here is removed.</p>'
    + '<div class="k-modal-btns"><button type="button" class="k-yes">Add them</button><button type="button" data-k-close>Cancel</button></div>');
  ov.querySelector('.k-yes').addEventListener('click', () => {
    newOwned.forEach(([k, n]) => { collection.add(k); if(n > 1) collectionCounts.set(k, Math.max(n, collectionCounts.get(k) || 1)); });
    newWatch.forEach(k => watchlist.add(k));
    saveFigureSet(COLLECTION_KEY, collection); saveCollectionCounts(); saveFigureSet(WATCHLIST_KEY, watchlist);
    ov.remove();
    updateViewCounts(); renderTable(); if(typeof renderSetCompletion === 'function') renderSetCompletion(); updateCollectorPanelsVisibility();
    window.showAchievement && window.showAchievement({label: 'Collection moved', title: 'Added to this device',
      what: '<b>' + newOwned.length + '</b> to your collection, <b>' + newWatch.length + '</b> to your wishlist.', art: 'img/empty-collection-capsules.jpg'});
  });
}

// ── QR code (byte mode, error level L, versions 1–20) ─────────────────
// Small self-contained encoder for the move-collection link.
function qrSvg(text){
  const L = {1:[7,[[1,19]]],2:[10,[[1,34]]],3:[15,[[1,55]]],4:[20,[[1,80]]],5:[26,[[1,108]]],6:[18,[[2,68]]],7:[20,[[2,78]]],8:[24,[[2,97]]],9:[30,[[2,116]]],10:[18,[[2,68],[2,69]]],11:[20,[[4,81]]],12:[24,[[2,92],[2,93]]],13:[26,[[4,107]]],14:[30,[[3,115],[1,116]]],15:[22,[[5,87],[1,88]]],16:[24,[[5,98],[1,99]]],17:[28,[[1,107],[5,108]]],18:[30,[[5,120],[1,121]]],19:[28,[[3,113],[4,114]]],20:[28,[[3,107],[5,108]]]};
  const AL = {2:[6,18],3:[6,22],4:[6,26],5:[6,30],6:[6,34],7:[6,22,38],8:[6,24,42],9:[6,26,46],10:[6,28,50],11:[6,30,54],12:[6,32,58],13:[6,34,62],14:[6,26,46,66],15:[6,26,48,70],16:[6,26,50,74],17:[6,30,54,78],18:[6,30,56,82],19:[6,30,58,86],20:[6,34,62,90]};
  const bytes = Array.from(new TextEncoder().encode(text));
  let ver = 0;
  for(let v = 1; v <= 20; v++){ const cap = L[v][1].reduce((a, [n, c]) => a + n * c, 0) * 8; if(4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= cap){ ver = v; break; } }
  if(!ver) throw new Error('too long');
  const [ecLen, groups] = L[ver], dataCw = groups.reduce((a, [n, c]) => a + n * c, 0), size = 17 + 4 * ver;
  const bits = [], put = (v, n) => { for(let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
  put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach(b => put(b, 8));
  put(0, Math.min(4, dataCw * 8 - bits.length)); while(bits.length % 8) bits.push(0);
  const data = []; for(let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for(let pad = 0xEC; data.length < dataCw; pad ^= 0xEC ^ 0x11) data.push(pad);
  const mul = (x, y) => { let z = 0; for(let i = 7; i >= 0; i--){ z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z; };
  const div = []; for(let i = 0; i < ecLen - 1; i++) div.push(0); div.push(1);
  for(let i = 0, root = 1; i < ecLen; i++){ for(let j = 0; j < div.length; j++){ div[j] = mul(div[j], root); if(j + 1 < div.length) div[j] ^= div[j + 1]; } root = mul(root, 2); }
  const rem = blk => { const r = div.map(() => 0); blk.forEach(b => { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); }); return r; };
  const blocks = []; let off = 0;
  groups.forEach(([n, c]) => { for(let i = 0; i < n; i++){ const d = data.slice(off, off + c); off += c; blocks.push({d, e: rem(d)}); } });
  const final = [], maxD = Math.max(...blocks.map(b => b.d.length));
  for(let i = 0; i < maxD; i++) blocks.forEach(b => { if(i < b.d.length) final.push(b.d[i]); });
  for(let i = 0; i < ecLen; i++) blocks.forEach(b => final.push(b.e[i]));
  const M = [...Array(size)].map(() => Array(size).fill(false)), F = [...Array(size)].map(() => Array(size).fill(false));
  const set = (x, y, d) => { M[y][x] = d; F[y][x] = true; };
  for(let i = 0; i < size; i++){ set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  [[3, 3], [size - 4, 3], [3, size - 4]].forEach(([cx, cy]) => { for(let dy = -4; dy <= 4; dy++) for(let dx = -4; dx <= 4; dx++){ const x = cx + dx, y = cy + dy; if(x >= 0 && x < size && y >= 0 && y < size){ const dist = Math.max(Math.abs(dx), Math.abs(dy)); set(x, y, dist !== 2 && dist !== 4); } } });
  const al = AL[ver] || [], last = al.length - 1;
  al.forEach((ax, i) => al.forEach((ay, j) => { if((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return; for(let dy = -2; dy <= 2; dy++) for(let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  const fmt = mask => { const d = (1 << 3) | mask; let r = d; for(let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = ((d << 10) | r) ^ 0x5412, g = i => ((b >>> i) & 1) === 1;
    for(let i = 0; i <= 5; i++) set(8, i, g(i)); set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8)); for(let i = 9; i < 15; i++) set(14 - i, 8, g(i));
    for(let i = 0; i < 8; i++) set(size - 1 - i, 8, g(i)); for(let i = 8; i < 15; i++) set(8, size - 15 + i, g(i)); set(8, size - 8, true); };
  fmt(0);
  if(ver >= 7){ let r = ver; for(let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1F25); const b = (ver << 12) | r;
    for(let i = 0; i < 18; i++){ const c = ((b >>> i) & 1) === 1, a = size - 11 + i % 3, bb = Math.floor(i / 3); set(a, bb, c); set(bb, a, c); } }
  let k = 0;
  for(let right = size - 1; right >= 1; right -= 2){ if(right === 6) right = 5;
    for(let vert = 0; vert < size; vert++) for(let j = 0; j < 2; j++){ const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
      if(!F[y][x] && k < final.length * 8){ M[y][x] = ((final[k >>> 3] >>> (7 - (k & 7))) & 1) === 1; k++; } } }
  const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0, (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
  const applyMask = m => { for(let y = 0; y < size; y++) for(let x = 0; x < size; x++) if(!F[y][x] && MASKS[m](x, y)) M[y][x] = !M[y][x]; };
  const penalty = () => { let p = 0, dark = 0;
    for(let pass = 0; pass < 2; pass++) for(let a = 0; a < size; a++){ let run = 1; for(let b = 1; b <= size; b++){ const cur = b < size && (pass ? M[b][a] : M[a][b]) === (pass ? M[b - 1][a] : M[a][b - 1]); if(cur) run++; else { if(run >= 5) p += run - 2; run = 1; } } }
    for(let y = 0; y < size - 1; y++) for(let x = 0; x < size - 1; x++){ const c = M[y][x]; if(c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) p += 3; }
    const pat = [1,0,1,1,1,0,1,0,0,0,0], tap = pat.slice().reverse();
    for(let y = 0; y < size; y++) for(let x = 0; x <= size - 11; x++) [pat, tap].forEach(q => { if(q.every((v, i) => M[y][x + i] === !!v)) p += 40; if(q.every((v, i) => M[x + i][y] === !!v)) p += 40; });
    M.forEach(r => r.forEach(c => { if(c) dark++; })); p += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10; return p; };
  let best = 0, bestP = Infinity;
  for(let m = 0; m < 8; m++){ applyMask(m); fmt(m); const pn = penalty(); if(pn < bestP){ bestP = pn; best = m; } applyMask(m); }
  applyMask(best); fmt(best);
  let path = ''; for(let y = 0; y < size; y++) for(let x = 0; x < size; x++) if(M[y][x]) path += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + (size + 8) + ' ' + (size + 8) + '" shape-rendering="crispEdges" aria-label="QR code"><rect width="100%" height="100%" fill="#fff"/><path d="' + path + '" fill="#000"/></svg>';
}
document.addEventListener('click', e => { if(e.target.closest('[data-move-collection]')) openMoveCollection(); });


// ── Release calendar (2026-12-01) ─────────────────────────────────────
// Upcoming sets get their exact Japanese release date (RAW_SETS releaseDate,
// "YYYY-MM-DD", or releaseNote such as "Early" when Bandai only gives part of
// a month). Shown as a date + countdown on their set headings, and as
// "Next kuji" inside the Top 10 bar, which opens the next three releases.
function _monthsUp(){ return ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC']; }
function _daysUntil(iso){
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((new Date(iso + 'T00:00:00') - t) / 86400000);
}
function upcomingReleases(){
  const out = [];
  RAW_SETS.forEach(s => {
    const d = DATA.find(x => x.set === s.set);
    if(!d || !isUnreleased(d) && !(s.releaseDate && _daysUntil(s.releaseDate) > 0)) return;
    const p = String(s.dateStr || '').split(' '), mi = ['January','February','March','April','May','June','July','August','September','October','November','December'].indexOf(p[0]), yr = +p[p.length - 1];
    if(s.releaseDate && _daysUntil(s.releaseDate) < 0) return;
    const sortKey = s.releaseDate || (yr + '-' + String(mi + 1).padStart(2, '0') + '-' + (s.releaseNote === 'Early' ? '05' : s.releaseNote === 'Late' ? '25' : '15'));
    out.push({set: s.set, date: s.releaseDate || null, note: s.releaseNote || '', month: mi, year: yr, prizes: s.prizes.length, sortKey,
      slug: SLUG_BY_SET[s.set] || slugifySetName(s.set)});
  });
  return out.sort((a, b) => a.sortKey < b.sortKey ? -1 : 1);
}
function _relLabel(r){
  const _MONTHS_UP = _monthsUp();
  if(r.date){ const dt = new Date(r.date + 'T00:00:00'); return {top: _MONTHS_UP[dt.getMonth()] + ' ' + dt.getFullYear(), big: String(dt.getDate()), line: dt.getDate() + ' ' + _MONTHS_UP[dt.getMonth()] + ' ' + dt.getFullYear()}; }
  const top = _MONTHS_UP[r.month] + ' ' + r.year;
  return {top, big: r.note ? r.note.toUpperCase() : '—', line: (r.note ? r.note.toUpperCase() + ' ' : '') + top};
}
function _countdown(r){
  if(!r.date) return '';
  const n = _daysUntil(r.date);
  return n <= 0 ? 'out now' : n === 1 ? 'tomorrow' : 'in ' + n + ' days';
}
// Set heading date: an exact date and countdown for upcoming sets, else the month.
function setDateHtml(sn, dateStr){
  const r = upcomingReleases().find(x => x.set === sn);
  if(!r || (!r.date && !r.note)) return esc(dateStr);
  const cd = _countdown(r);
  return '<span class="sh-date">' + esc(_relLabel(r).line) + '</span>' + (cd ? ' <span class="sh-count">' + esc(cd) + '</span>' : '');
}
function renderReleaseCalendar(){
  const sec = document.getElementById('top10-section');
  if(!sec) return;
  const list = upcomingReleases().slice(0, 3);
  let chip = document.getElementById('cal-chip'), pop = document.getElementById('cal-pop');
  if(!list.length){ if(chip) chip.remove(); if(pop) pop.remove(); return; }
  const next = list[0], nl = _relLabel(next), ncd = _countdown(next);
  const short = next.set.replace(/^Dragon Omnibus: |^Dragonball |^Dragon Ball |^Ichiban Kuji DRAGON BALL /, '');
  if(!chip){
    chip = document.createElement('button'); chip.type = 'button'; chip.id = 'cal-chip';
    chip.setAttribute('aria-expanded', 'false'); chip.setAttribute('aria-controls', 'cal-pop');
    sec.insertBefore(chip, document.getElementById('top10-body'));
    chip.addEventListener('click', () => {
      const open = chip.getAttribute('aria-expanded') !== 'true';
      chip.setAttribute('aria-expanded', open ? 'true' : 'false');
      document.getElementById('cal-pop').hidden = !open;
    });
  }
  chip.title = 'Next Ichiban Kuji releases in Japan';
  chip.innerHTML = '<svg class="cc-ico" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 2a1 1 0 0 1 1 1v1h8V3a1 1 0 1 1 2 0v1h1a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h1V3a1 1 0 0 1 1-1zm13 8H4v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9zM8 13h3v3H8v-3z"/></svg><b>Next kuji</b><span class="cc-name">' + esc(short) + '</span><span class="cc-d">' + esc(next.date ? nl.big + ' ' + nl.top.split(' ')[0] : nl.line) + '</span>'
    + (ncd ? '<small>' + esc(ncd) + '</small>' : '') + '<i aria-hidden="true">▾</i>';
  if(!pop){ pop = document.createElement('div'); pop.id = 'cal-pop'; pop.hidden = true; chip.after(pop); }
  pop.innerHTML = list.map(r => { const l = _relLabel(r), cd = _countdown(r);
    return '<a class="cal-i" href="#/sets/' + r.slug + '"><span class="cal-d">' + esc(l.top) + '<b>' + esc(l.big) + '</b></span>'
      + '<img src="img/opt/sets/' + r.slug + '.webp" alt="" loading="lazy" width="72" height="45"><span class="cal-t">' + esc(r.set)
      + '<small>' + r.prizes + ' prize' + (r.prizes === 1 ? '' : 's') + (cd ? ' · ' + esc(cd) : '') + '</small></span></a>'; }).join('');
}
renderReleaseCalendar();

// ── Phone order, 2026-12-02 (Cole) ──────────────────────────────────
// On phones the Top 10 bar sits right under the Top 3 (it is the rest of
// that list), then the totals line, Collection | Profile, Next Kuji, then
// Search. Computers and tablets keep the original order. The pieces are
// moved (not copied), so their buttons keep working; crossing 700px puts
// them back.
(function(){
  const tiles = document.getElementById('top3-tiles');
  const line = document.querySelector('#stats-bar .top3-line');
  const t10 = document.getElementById('top10-section');
  const toggle = document.getElementById('top10-toggle');
  const panels = document.getElementById('collector-panels');
  const chip = document.getElementById('cal-chip');
  const pop = document.getElementById('cal-pop');
  if(!tiles || !line || !t10 || !toggle || !panels || !chip || !window.matchMedia) return;
  const home = document.createComment('top10 home');
  t10.before(home);
  const nk = document.createElement('div');
  nk.id = 'next-kuji-phone';
  const phone = window.matchMedia('(max-width:700px)');
  function place(){
    if(phone.matches){
      line.before(t10);
      panels.after(nk);
      nk.append(chip);
      if(pop) nk.append(pop);
    } else {
      home.after(t10);
      toggle.after(chip);
      if(pop) chip.after(pop);
      nk.remove();
    }
    document.body.classList.toggle('phone-order', phone.matches);
  }
  place();
  if(phone.addEventListener) phone.addEventListener('change', place);
})();
