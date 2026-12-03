# scripts/

Maintenance notes for Ichiban Kuji Scouter: how prices are collected and
calculated, the rules every change follows, and a dated history of changes
(newest sections at the bottom).

Prices are refreshed **only when the site owner asks**. The tools that collect
and check sales live in the private repo `kuji-scouter-price-tools` (cloned
into `.claude/pricing/` inside this folder); see its `HANDOVER.md`.

How a change reaches the live site (since 2026-11-30):

```
Change made in the local folder and committed
        │
        ▼
Owner clicks "Push origin" in GitHub Desktop
        │
        ▼
GitHub Pages publishes main (about a minute); the "Site check"
workflow runs scripts/check_site.py and emails the owner if it fails
```

## Files

| File | Role |
| --- | --- |
| `check_site.py` | Runs on every push (and locally: `python3 scripts/check_site.py`). Fails if a picture, page, font or data file the site points to is missing, misspelled or unreadable; warns about set pages or price keys that do not match the catalogue. |
| `test_prices.js` | Tests for the site's price maths (see "Price tests" below). |

## When to ask Claude for a refresh

There's no rule — typical triggers:

- A grail figure you're tracking just had its first sale in a month.
- You spotted a sketchy lot listing in the data and want it scrubbed.
- A new Kuji set's secondary market has finally activated and needs
  initial prices populated.
- A figure's existing data is 3+ months old and you want a refresh.

Tell Claude which figures (by name, set, or "all grails in X set") and
let it work. The footer's freshness badge ("eBay prices last refreshed
X days ago") pulls from whatever `ebayUpdated` values are in the data,
so you always see how stale the feed is across the catalogue.

## Images: stored in this repo, never linked from another site

Every figure and set picture lives in this repo under `img/` and
`data/raw-sets.js` points at it with a relative path such as
`img/figures-2026/spectacle-battle--prize-a.webp`. In November 2026 the
site was showing broken pictures because it loaded them straight from
MyFigureCollection (which began blocking other sites) and Kuji Collection
(which renames its files whenever it re-uploads). A picture stored here
cannot be broken by another website.

Standing instructions when adding or changing a figure or set:

1. **Never put an `http` image address in `raw-sets.js`.** Download the
   picture, save it into the repo, and reference the saved file.
2. Figure pictures go in `img/figures-<year of release>/` (older years
   are grouped: `figures-2016-2019`, `figures-2020-2021`,
   `figures-2022-2023`). Set banners go in `img/sets/`.
3. Name the file `<set>--<prize>.<ext>` in lower case with hyphens, e.g.
   `back-to-the-film--prize-c.jpg`. Set banners are `<set>.<ext>`.
4. Save real JPEG, PNG or WebP files, about 800px on the long side and
   under 200 KB. Kuji Collection's `..._avif/...` addresses return AVIF
   data under a `.jpg` name; use the matching `..._jpg/...` address.
5. Do not download from MyFigureCollection; it sits behind a bot check.
   Use Kuji Collection, the official Dragon Ball site, a retailer's
   product photo, or a photo the site owner supplies.
6. (Retired 2026-11-30: the 100-files-per-folder limit only applied to
   GitHub's web uploader; changes now go out with GitHub Desktop.)
7. To replace a picture, save it under a **new file name** and update
   `raw-sets.js`. Visitors' browsers keep old pictures cached by name.
8. If no trustworthy picture can be found, leave the image slot `null`
   (the site then shows the set banner) and tell the site owner which
   figure needs a photo.
9. Finish by running `python3 scripts/check_site.py`; it must print
   "All good". Then commit and ask the site owner to push.

Three figures currently have no picture of their own and show their set
banner: SMSP — The Son Goku "Lunar New Year Ver." and "Xenoverse 2
Collectors Edition", and BWFC 10th — Son Goku "Daimatsuri Ver.".

## Output schema

`data/ebay-prices.json` is keyed by `figureKey` — same string
`index.html` already uses internally (`${set}|${prize}|${character}`):

```json
{
  "Dragon Ball Memories|LOP|Super Saiyan Blue Vegeta": {
    "ebayHistory": [
      {"date":"2026-05-12","price":268.99,"title":"...","url":"...","condition":"new"},
      {"date":"2026-05-13","price":245.00,"title":"...","url":"...","condition":"new"}
    ],
    "ebayUpdated": "2026-05-15"
  }
}
```

Every sale added from now on carries `"condition":"new"`. Rows without a
`condition` field are older sales whose condition was never checked;
replace them with verified new sales when that figure is next refreshed.
A row may also carry `"qty"`: eBay's research tool reports one row per
listing, so a listing that sold several units appears once with its
average price, its last sale date and the number sold.

## How the site turns sales into a price (since November 2026)

The goal is a price a collector can trust when buying a **new** figure.

1. Only rows with `"condition":"new"` count.
2. Use the sales from the 90 days before `ebayUpdated` when that window
   holds 5 or more sales from 3 or more listings. Otherwise use this
   year's sales (3+ sales from 2+ listings, `PRICE_YEAR_START`).
   Otherwise use the sales since 1 January 2025 (`PRICE_RECENT_START`,
   again 3+ sales from 2+ listings). For rare figures only, reach back
   to 1 January 2024 (`PRICE_FLOOR_DATE`), and only when that adds up
   to 3+ sales from 2+ listings; if it does not, the one or two sales
   since 2025 stand alone with a Low confidence tag. The caption under
   the price says which window was used ("last 3 mo", "since Jan 2026",
   "since 2025", "since 2024"). Move the dates forward when a new year
   starts.
3. The price shown is the **median** (middle sale), not the average, so
   one freak auction cannot drag it.
4. One listing counts as at most 3 sales, however many units it sold,
   and a price needs at least 2 different listings behind it. The same
   test decides whether the 90-day window has "enough" sales.
5. The site shows the number of sales and the low-high range under the
   price, and a "Low confidence" tag when there are fewer than 3 sales
   or only one listing.

Rules agreed with the site owner on 2026-11-27:

- **Ichibansho is the same product.** A US-release "Ichibansho" box is
  treated as the same figure as its Ichiban Kuji prize.
- **Not enough data means no change.** A figure that already has a price
  is only updated when 3 or more confirmed-new sales from at least 2
  listings are found. Otherwise its existing price stays as it is (still captioned "Last 3-mo
  avg") and it goes on a list for the owner to check by hand if needed.
- A figure with **no** price at all may be shown from 1-2 sales, with the
  "Low confidence" tag.
- Prices are the sold price **without shipping**. Listings that move the
  price into shipping ($40 or more shipping on an item under $300, and
  the $1-start auction sellers whose titles begin with a code such as
  "F79 BANDAI") are left out.
- Within one figure, a listing priced below 0.4x or above 2.5x the middle
  listing is treated as a mismatch and left out (needs 3+ listings).

## Mercari Japan prices (`data/mercari-prices.json`)

Same idea and same maths as eBay, in yen. The file is keyed by the same
figure key and holds one row per sale: `{"date","price","id"}` (the
listing is `https://jp.mercari.com/item/<id>`), plus `mercariUpdated`.
Every row is a sold listing in Mercari's "new, unused" condition, so the
site treats all rows as new. Figures missing from the file keep the older
Mercari number stored in `raw-sets.js`.

How to collect: search `jp.mercari.com/search` with
`status=sold_out&item_condition_id=1&sort=created_time&order=desc&price_min=1000`
and the keyword `一番くじ ドラゴンボール <set name in Japanese>`. No sign-in
is needed. Each result carries its yen price and last-updated date (the
sale date) in the page's own data. Items whose status is "trading" are
sold too. Sort listings into figures by the prize letter in the title
(`A賞` ... `ラストワン賞`), and check the character named in the title
matches. Titles often leave the set name out; a listing found only by
the set search must name the right character for that prize letter.
Leave out sets (`セット`, `まとめ`), listings naming two prize letters,
opened or box-less items, and small goods (towels, plates, acrylic).
Keep the 40 most recent sales per figure.

Mercari is the Japanese domestic price and usually runs at about half
the eBay price for the same figure. That gap is real, not an error.

## Double-checks before any price goes live

The site owner asked for this on 2026-11-27 after spotting prices that
looked far off. Do all of them on every refresh and tell the owner the
results:

1. **eBay against Mercari.** Mercari normally sits at 0.4-0.65 of the
   eBay price. If a figure's ratio is below 0.15 or above 2.0, one side is
   wrong: read the listings, and do not publish the side with fewer
   listings until it is explained.
2. **Named against implied (Mercari).** Sales whose title names the set
   must agree (within 25%) with sales that only matched through the set
   search. If they disagree, drop the implied ones.
3. **Open real listings.** Open a random sample of about 50 matched
   Mercari listings and confirm the description names the right set and
   prize. On 2026-11-27 this was 48 of 48.
4. **Read every big mover.** Any price that changes by more than 2x, or
   whose low-high range is wider than 3.5x, gets its listings read by eye.
5. Only one listing, or fewer than 3 sales, never replaces an existing
   price.

Known and accepted: a US "Ichibansho" box often sells for much less than
the Japanese prize box of the same figure (the owner counts them as the
same product), so some eBay prices sit below what the Mercari price would
suggest and show a wide range.

## Where the eBay sales come from

eBay's ordinary sold-listings search only reaches back about 90 days and
hides the real price of "Best offer accepted" sales. Use eBay's research
tool instead (Seller Hub > Research, the owner's account has it):

`https://www.ebay.com/sh/research?marketplace=EBAY-US&keywords=<words>&dayRange=CUSTOM&startDate=<ms>&endDate=<ms>&conditionId=1000&offset=0&limit=200&tabName=SOLD`

It gives new-condition sales with real sold prices for any date range,
but returns at most 4,000 listings per search: split a busy search by
date or add set-name searches.
Search broadly (`dragon ball ichiban`, `dragon ball ichibansho`,
`dragon ball masterlise`, `super master stars piece`, plus each set's
name), page through with `offset`, then sort the listings into figures
by set name, prize letter and character. When a title does not make the
figure certain, leave the sale out.

`index.html` fetches this file at boot and merges it onto the in-HTML
catalog. If the fetch fails or the file is empty, the site keeps using
its baked-in price history — graceful degradation.

## Quality bar Claude applies when scraping

The whole point of the on-demand model is **precision over volume**.
Standing instructions:

1. Exclude obvious mismatches: lots, multi-figure bundles, broken /
   parts / repair listings, empty-box-only, accessory-only, and any
   title that doesn't pair "Ichiban Kuji", "Ichibansho" or "Masterlise"
   with the figure's set or character.
2. **New figures only.** The site tracks new/sealed prices because used
   prices vary too much with the figure's condition. Search with eBay's
   "New" condition filter (`LH_ItemCondition=1000`) and reject any listing
   whose condition or title says used, pre-owned, opened, displayed,
   loose, no box, or damaged box. If the condition can't be confirmed as
   new, leave the sale out. Record `"condition":"new"` on every accepted
   sale.
3. Resolve sale dates to YYYY-MM-DD. Drop anything missing a clear date.
4. Dedupe by listing URL on every refresh so a re-run is idempotent.
5. Trim each figure's history to the most recent ~60 sales so the file
   stays small and the sparkline range stays meaningful.
6. Report the diff before writing: how many new sales accepted, how
   many rejected, with the rejected titles listed so you can sanity-
   check the filter.

## Sales chart, trend lines and trend arrows (added 2026-11-28)

The pop-up chart, the small trend line beside each price and the ▲▼ arrows all
read the same confirmed brand-new sales that the price itself is built from
(`ebayHistory` rows marked `"condition": "new"`, and every row of
`mercariHistory`), back to 1 January 2024. Nothing else is plotted.

- **Chart:** one mark per sale (eBay circle, Mercari Japan diamond), a line for
  the typical price over time, a dashed line at the price shown in the table,
  and the six latest sales with links to the listings.
- **Trend line / chart line:** month by month when there are 2+ months with 2+
  sales each, otherwise quarter by quarter; no line when even that is too thin.
- **Arrow:** typical price of the last 90 days against the 90 days before. Needs
  3+ sales in each period and a change of 8% or more; otherwise it shows "—".
- `data/mercari-prices.json` now keeps every kept sale per figure (it used to
  keep only the latest 40), because the chart plots them all.

## SMSP hand-check and the "far off" rule (added 2026-11-29)

The big SMSP statues share one name across several editions that sell for very
different money (first edition, ver. 1.5, the BWFC "Bye-Bye Goku" set, the GT
Super Saiyan 4 set, the BWFC Super Saiyan 4 set, overseas "Manga Dimensions"
boxes). The general matcher mixed some of them up, and the first Mercari crawl
only reached back a few months for these, so the top of the Top 10 rested on
old typed-in yen averages.

What was done:

- Mercari Japan was searched again for sold, brand-new SMSP listings priced
  ¥25,000 and up (Vegeta, Son Goku), which reaches back to late 2025.
- A sale is counted only when its title names both the edition and the version
  (01/A = Brush, 02/B = Original, 03/C = Tones, 04/D = Two Dimensions).
  Overseas editions, bundles, repaints and titles that leave the edition open
  are left out. Ten listings were opened by hand to confirm.
- Rows for these five families in `data/mercari-prices.json` were replaced
  with the result: SMSP The Vegeta, SMSP The Son Goku, SMSP Super Saiyan 4
  (GT), BWFC Son Goku, BWFC Super Saiyan 4.

The "far off" rule (owner's instruction, 2026-11-28): when one marketplace has
a confirmed-new price and the other has only an old unverified number that is
$100 or more away, the unverified number is removed (the cell shows a dash) or,
where one or two confirmed-new sales exist, replaced by those and tagged Low
confidence. Applied to: Dragon Ball Memories A, B, C and Last One; Saiyajin Koko
ni Kiwamareri B; SMSP Son Goku 03, 04 and 1.5 Brush II; SMSP Super Saiyan 4 (GT)
04; SMSP Vegeta 01 and 03.

Not resolved: the two Gogeta SMSP sets (titles and box photos do not separate
them reliably) keep their old numbers.

## MSRP fill-in (added 2026-11-29)

MSRP on this site is BigBadToyStore's list price for the US "Ichibansho"
release, with a link to that product page. 52 more figures were filled in from
BBTS product pages (the title had to name the same set and character; six were
re-opened by hand). Where a sold-out page now shows a clearance or a raised
price, the list price from the page's own data was used. Left blank: sets BBTS
never carried, most Last One prizes, and EX Fear of Androids (BBTS only sold a
dearer "PX Previews Exclusive" edition). Note: some older MSRPs already in
`data/raw-sets.js` are BBTS sale prices rather than list prices and have not
been corrected.

## MSRP = list price (corrected 2026-11-29)

All 136 older MSRPs that carry a BigBadToyStore link were re-read from the
store's product pages. 32 had been saved while the item was on sale (for
example King Piccolo at $29.24 against a $44.99 list price) and were changed to
the list price. 94 already matched. 10 (Daima 2 and Dragon History II) show a
number slightly above the store's list price and were left alone. The 16 MSRPs
with no store link could not be checked. Table headers now read "Mercari JP —
New" and "eBay — New", since the number is a typical brand-new sale price.

## Artwork and animation added 2026-11-29

- `img/rank-1-…` to `img/rank-9-…`: one picture per power-level rank, shown
  in the profile (current rank large, the other eight in a ladder; ranks not
  reached yet are blurred and show the value needed).
- `img/empty-*.jpg`: pictures for the no-results, empty-wishlist and
  empty-collection messages (they alternate with the art that was already
  there) and behind the empty Compare slot.
- `img/shenron-01.jpg` to `img/shenron-20.jpg`: the seven balls plus a
  nineteen-frame summoning shot, played by `summonShenron()` when a set is
  completed, and from "Summon Shenron" in the profile once at least one set
  is complete. The files are not numbered in playing order; the order is the
  `SHENRON_ORDER` list in `index.html`. Frames blend into each other and the
  whole picture keeps moving (camera, light rays, lightning, embers) so it
  reads as one shot rather than a slideshow.
- All were chosen by the owner from candidates on the Dragon Ball fan wiki
  (frames and scans of official artwork); the source links are kept in
  `.claude/pricing/ui/art_candidates.json` and `shenron_frames.json`.
- Animations: the title ball flies in on the first page view of a visit, a
  scouter lock-on plays over figure pictures, and Compare opens with a versus
  screen. All are skipped when the visitor's device asks for reduced motion.

## Saga banner and gallery shelf (added 2026-11-29)

- **Saga banner.** Picking a saga in the Saga filter shows a banner above the
  table: saga name, figure and set counts, the most valuable figure, and three
  pictures from that saga shown whole (never cropped) as pinned snapshots.
  Drawn by `renderSagaCard()` in `index.html`, called from `renderTable()`.
- **Saga pictures.** `SAGA_ART` in `index.html` lists `[file, caption]` for
  every saga; the files are `img/saga-<saga>-<n>.jpg` (92 anime stills and
  Toriyama design sheets from the Dragon Ball fan wiki, 900 px wide) plus a few
  of the existing `img/art-*.jpg` Toriyama pieces where the piece clearly
  belongs to that saga. Rule: a picture only goes under a saga it is really
  from, and every saga keeps at least three.
- **Gallery shelf.** "The Gallery" above the footer is one
  sideways-scrolling row of every picture: the Toriyama art first, then each
  saga in filter order, with an orange divider per chapter. Tapping a picture
  opens it full size with previous/next. Built by `initArtShelf()`; the list
  comes from `GALLERY_ART` + `SAGA_ART`. Left out on purpose so they stay
  rewards: the nine rank pictures and the four achievement-only pieces
  (`art-reaching-for-grail`, `art-goku-f1-victory`, `art-bulma-nimbus`,
  `art-dragon-ride`).
- **Profile.** The random gallery picture was removed from the profile; a
  "Browse the art gallery" button jumps to the shelf instead.
- **Saga filter list.** The dropdown now offers only sagas that have figures.
  Added because their figures could not be reached before: Cell Saga, Bardock
  Saga, Super Dragon Ball Heroes Saga, Dragon Ball Legends Saga. "Blackstar"
  was renamed "Black Star Dragon Ball Saga" to match the data. Universe 6 and
  Galactic Patrol are kept in the `SAGAS` list but hidden until a figure uses
  them.
- **Earthling rank picture** is now the farmer with the shotgun
  (`img/rank-1-earthling-farmer.jpg`).
- **Manga-spine art** moved from above the footer to under the top-3 tiles,
  now that the gallery shelf sits at the bottom.

## Show-and-game effects (added 2026-11-29, "round 3")

All of these live in `index.html`; the styles sit together under the comment
"Round 3 effects". None plays for visitors who ask for reduced motion.

- **Eyecatch.** Switching between All figures, Wishlist and Collection plays
  one of ten real eyecatch cards from the show (`img/eyecatch-01…10.jpg`: four
  from Dragon Ball, four from Dragon Ball Z, two from Super) for about a second
  and a half; the view swaps while the card covers the screen. A tap skips it.
  `playEyecatch(label, onCovered)`.
- **Dragon radar ping.** Adding a figure to the wishlist ripples three green
  rings from where you tapped. `radarPing()`.
- **Owned.** Marking a figure owned pops the same "BOM!" cloud the filter
  capsules use, at the tap, and slides in a "GET!!" bar with the figure's
  picture and name. `ownFx(d)`.
- **Seven-ball set progress.** Every set heading you have started shows seven
  dragon balls (one to seven stars, drawn in the page). They stand for the
  whole set whatever its size: at least one lit once you own a figure, all
  seven only when the set is complete. `setBallsHtml()`, `refreshSetBalls()`.
- **Rank-up.** When your collection value crosses into a higher rank, a
  full-screen sequence modelled on the Budokai 3 level-up screen plays: cut-in
  across the old rank picture, flash, new rank picture, then the blue panel
  with "Rank Up!!", old and new rank, power level, and the next rank.
  `_checkRankUp()` queues `showRankUp()`.
- **Shenron.** Rebuilt again: the page goes dark from the top, a pillar of
  light erupts, the camera travels up the tall anime painting of the dragon
  (`img/shenron-rise.jpg`) in one move, and it ends on his face
  (`img/shenron-face.jpg`) with the eyes glowing. The earlier twenty frames
  (`img/shenron-01…20.jpg`) are kept but no longer loaded.
- When one tap sets off several of these (for example the figure that
  completes a set and also raises your rank), they queue: Shenron first, then
  the rank-up.
- Tabled for later, not built: the hold-to-charge Kamehameha, the scouter
  loading screen, and the rotating silhouette.
- **Back to top.** A round badge of kid Goku sitting on the Nimbus
  (`img/nimbus-goku.jpg`, an anime still) appears bottom-right once you have
  scrolled down; tapping it sends him flying up and jumps the page to the top.

## Changes after the first look at the live effects (2026-11-29, later)

- **Owned.** The "GET!!" bar was removed; the "BOM!" cloud alone marks a figure
  as owned.
- **Own all.** Every set heading has an "Own all" button (it shows how many are
  left once you have started the set, and "All owned" when done). One tap marks
  the whole set; it only ever adds, it never removes. `ownAllInSet()`.
- **Nimbus button.** Now a cut-out of kid Goku on the Nimbus
  (`img/nimbus-goku.png`, transparent, cut from the anime still
  `img/nimbus-goku.jpg`) instead of a round badge.
- **Shenron.** The opening stays (dark sky, pillar of light, the climb up the
  painting); the second half is the earlier twenty-frame animation again
  (uncoil, hold with the message, lunge). `img/shenron-face.jpg` is no longer
  used.
- **Manga-spine art** moved out of its own row and into the free space beside
  the Collection Progress and Profile buttons, so it adds no height above the
  figures.
- **Top 10, #4 to #10.** Seven equal tiles in one row on wide screens (a plain
  list below 1100 px), instead of a row of four and a row of three.
- **Top of the page tidied (2026-11-29).** Title and scouter about 20% smaller;
  the tagline is one colour in a readable font with an orange line each side
  (it used to change colour mid-word); the currency picker floats in the
  top-right corner instead of sitting in its own empty strip; the top-3 tiles
  run to the same edges as everything below; the Collection Progress and
  Profile buttons are the same height and level with the manga-spine banner,
  which now stretches to fill the free space beside them.
- **Title dragon ball (2026-11-29).** In the anime opening the "Z" scrolls
  across the dragon ball. The five stills were split in a browser canvas into
  one clean ball (`img/ball-plate.jpg`) and the Z from each still
  (`img/ball-z1…5.png`); the Z layers now glide down through the positions
  they were photographed at, cross-fading as they go (`dbZ1…dbZ5`), instead
  of the five whole stills fading in turn. The original stills
  (`img/art-ball-frame-1…5.jpg`) are kept. No further frames of that shot
  were found online (the fan wiki has two, Kanzenshuu's opening guide none).
- **Device buttons (2026-11-29).** Collection Progress is drawn as the Dragon
  Radar (radar icon, white casing with the button on top, green grid screen)
  and Profile as the scouter (the scouter picture, and a lens that shows the
  visitor's power level once they own a figure; `updateScouterBtnPower()`).
  Styles under "The two device buttons" (`.dev-btn`).
- **Top-3 tiles slimmer (2026-11-29).** On screens 1400 px and wider the price
  sits at the right edge of each tile and the picture is smaller, so the row
  is about a quarter shorter; narrower screens keep the stacked tile. Gaps at
  the top of the page now follow one rule (8 px within a group, 16 px between
  blocks).

## Profile, Compare and Collection Progress (2026-11-29)

- **Power level thresholds raised.** 0 / 250 / 750 / 1,500 / 3,000 / 5,000 /
  9,001 / 15,000 / 30,000 (the "over 9000!" joke now sits on Super Saiyan 3).
  The whole catalogue is worth about $52,700, so Ultra Instinct takes more
  than half of it.
- **Rank pictures replaced** with sharper ones, 1280 px wide
  (`img/rank-hd-1…9-*.jpg`). Rule from Cole: anime frames only, never from a
  video game. The older `img/rank-1…9-*.jpg` files are kept but unused.
- **Shop price for the power level.** `ownValueUsd(d)`: if a shop has the
  figure in stock or open for pre-order, it counts at that shop's price;
  otherwise at the resale price. Used for the power level, the collection
  value and the cost to finish a set. The prices shown in the table are not
  affected. Shop data lives in `data/retail-prices.json`
  (`{key: {usd, store, url, inStock, status, checked}}`) and is refreshed by
  re-checking each figure's shop page.
- **Compare.** With two or more figures it now shows a one-line verdict, a
  row-by-row match-up (eBay, Mercari JP, recent sales, trend, against MSRP,
  line, release) with a tick on the cheaper or better-selling one, and, when
  every figure compared is the same character, a list of that character's
  other figures to add with one tap (`renderCompareVerdict()`).
- **Collection Progress.** Each set row shows seven dragon balls instead of a
  green bar, and what the missing figures would cost today
  ("2 to go · about $419 to finish").

### More filters drop-down (2026-11-29)

On screens wider than a phone, the second row of filters (Saga, Anime, Set type, Secondary market range, MSRP range, All, Reset) is folded behind a small "More filters" button on the count line, closed on every visit like the Top 10. There are never more than two rows of capsules. The button shows how many hidden filters are in use and opens by itself when a link or the address bar sets one. Tapping the active Wishlist or Collection capsule again returns to All, so All and Reset can stay hidden. Phones keep their own "Filters" accordion unchanged. Code: CSS block "More filters", JS block "More filters" in `index.html`.

### Anime-style capsules (2026-11-29)

The search and filter capsules are painted the way the show draws them (reference: the capsule cases in Dragon Ball episodes 2 and 9 and Trunks' case in Z): flat white body with a lavender cel shadow, one wide flat colour label carrying the words, black ink outline, white neck and push-button cap. Sizes and positions are the same as the older silver version, which is still in the stylesheet underneath; the new paint is the CSS block "Capsules, anime style". On narrower desktops the label widens and the lettering shrinks slightly so no word is cut off.

### Collection Progress album (2026-11-29)

Each set the visitor has started is a card in an even grid (three across on a desktop, two on a tablet, one on a phone): the set's figures in a row (owned in colour, missing ones dark with today's price), then the seven dragon balls and the cost to finish. A finished set has a green edge, an almost-finished one a gold edge. Tapping a figure opens it. Code: `renderRow` inside `renderSetCompletion`, CSS block "Collection Progress: album cards".

### Calmer Shenron, slower Z (2026-11-29)

The Shenron frames now cross-fade into each other; the full-screen flashes, the screen shake and the camera jolts were removed at Cole's request ("less like an impact, more of a seamless transition"). The Z on the title dragon ball takes 4.2 s per pass instead of 2.7 s.

### Amazon as a second shop (2026-11-29)

`data/retail-prices.json` may also hold Amazon entries (`"store": "Amazon"`). Rule used: only when BigBadToyStore does not have the figure, and only a listing that is in stock and sold by Amazon.com itself (not a marketplace seller), matched by set name and character in the listing title. On 2026-11-29 a search found 226 Ichibansho listings; 16 matching ones were sold by Amazon itself, 14 of them for figures BigBadToyStore already had, so two figures were added (Daima 2 Porunga and Daima 2 Vegeta mini). About 40 other matches were marketplace sellers, most above the eBay price; those are not counted.

### Headline effects, podium, smaller buttons (2026-11-29)

- **Headline.** The per-letter wave was removed at Cole's request. When the page opens the name punches in with manga impact lines behind it (once); after that a green scouter beam sweeps the name every nine seconds and the scouter lens blinks twice. Elements `.fx-lines` and `.fx-scan` inside `.hero-title-text`; CSS block "Headline: speed lines on arrival, then a scouter scan". Skipped for visitors who ask for reduced motion.
- **Top 3 as a podium.** From 1001px wide the three tiles sit together in the middle (max 1320px) on one base line (from 1400px the name and price share a line so the tiles stay short; laptops stack them): #1 centre and tallest, #2 left a step shorter, #3 right shorter again. Nothing is drawn under the tiles (Cole rejected podium blocks). Tablets and phones are unchanged.
- **Collection Progress and Profile buttons** are 44px tall instead of 54px with 16px lettering set closer together, because the words looked stretched.

### Shop prices are fetched fresh (2026-11-29)

`sw.js` now treats `data/retail-prices.json` as network-first, like the eBay and Mercari price files. Before this a returning visitor kept the copy cached earlier the same day, so a second shop-price update on one day did not show until the next day.

### Sharper saga pictures (2026-11-29)

Cole found the saga pictures blurry. All 92 now have a full-size copy for the gallery viewer (`img/saga-<saga>-<n>-hd.jpg`, up to 1600px wide, exported from the original frames), and the 30 whose source was low resolution were replaced with high-resolution anime frames of the same saga (`img/saga-<saga>-<n>b.jpg` for the banner and shelf, plus `…b-hd.jpg`). The banner and the gallery shelf keep using the 900px files so the page stays light; `openGalView` loads the `-hd` file and falls back to the normal one. New file names were used because pictures are served cache-first. The list of sources is in `.claude/pricing/ui/saga-hd/plan.json`. One scene was dropped for lack of a sharp source: "Goku leaves with Shenron" (GT finale).

### "Own" on album pictures, capsule second pass (2026-11-29)

- **Collection Progress album.** Each missing figure has an "Own" button on its picture: it appears on hover on a computer and is a small green + on the corner on touch screens. It calls `toggleOwn` and keeps the table's Own buttons in step. Tapping the picture itself still opens the figure.
- **Capsules.** Re-checked against single-capsule close-ups from the anime (Bulma's No. 7 capsule, General Blue's capsule, the Red Ribbon capsule) and the manga, not only the capsule cases: icy blue-white body, a pinstripe inside each label edge, and a smaller push-button (short neck, low rounded cap). The manga only draws capsules as tiny plain pills, so the anime is the model. One deliberate difference from the show: the label is wider than on a real capsule so the filter words fit without being cut off.

### Button row: two small buttons close under the top 3, no manga strip (2026-11-29)

Cole asked for the manga strip to come out of the top of the page and for the gap under the top 3 to close. The strip (`img/manga-spine.png`) now appears only in the art gallery, as the last Toriyama picture (`GALLERY_ART` ends with `"manga-spine.png"`; `_artSrc` accepts a name that already has an extension, and the shelf sizes it by width with `.as-wide`); the file was not deleted. Collection Progress and Profile sit side by side at the left edge of the search row (36px tall from 701px; phones keep 44px, stacked). From 1400px wide they are lifted onto the counts line ("71 sets · 408 figures …") at its left end, so there is no separate row and the Top 10 bar sits right under the top 3; below 1400px the counts and the buttons would touch, so the buttons keep a slim row of their own. The Collection Progress panel opens under them as before.

The Profile button no longer shows the power level number (removed at Cole's request the same day); the number is inside the profile.

### Buttons the size of the search capsules (2026-11-29)

From 901px wide, Collection Progress and Profile are the same size as the search capsules: 36px tall, and as wide as the Search and Character capsules, standing directly above them with the same gap. A small script ("Buttons the size of the capsules") copies the width and gap from the capsules onto the button row (`--cap-w`, `--cap-gap`, class `cap-sized`) and re-measures on resize. On narrower laptops, where a capsule is shorter than the words "Collection Progress" need, the lettering tightens (`cap-tight`); if it still would not fit (small tablets), the buttons fall back to their own natural width so no word is ever cut off. Phones are unchanged.

### More saga pictures, and a banner that rotates (2026-11-29)

The saga banner shows three pictures at a time. Eleven sagas only had three pictures, so the banner always looked the same; 45 more high-resolution anime frames were added across 17 sagas (most sagas now have six or seven; sources in `.claude/pricing/ui/saga-hd/plan2.json`). Each has a 900px file for the banner and shelf and a `-hd` file for the full-size view. The banner no longer picks at random: `_nextSagaPicks` keeps a shuffled order and a bookmark per saga in this browser (`kuji.sagaRot.v1`), shows the next three each time the banner comes up, and gives every picture a turn before any repeats. The two game-based sagas (Super Dragon Ball Heroes, Dragon Ball Legends) still have three pictures each, since their only sources are game art.

### Saga banner shows what fits; footer; Top 10; button widths (2026-11-29)

- **Saga banner.** No longer a fixed three pictures: `_sagaFitCount` works out how many fit beside the title at the current window width (using the picture proportions in `SAGA_AR`, so nothing jumps while pictures load), shows that many starting at the saga's bookmark, and moves the bookmark on by that many. On a 1635px screen that is four ordinary frames or three widescreen ones; it re-counts when the window is resized. `SAGA_AR` must be regenerated when saga pictures are added (width ÷ height of each `img/<name>.jpg`).
- **Footer.** The faded colour picture in the bottom-right corner was removed at Cole's request; nothing replaces it. The Capsule Corp ink drawing on the bottom left stays.
- **Top 10 list (#4 to #10).** Seven across in one row on a computer, always (Cole: it must never break into two rows except on phones, where it is the one-column list); pictures run closer to the card edges and the lettering and prices are larger.
- **Buttons.** On wide screens Collection Progress takes 1.16 and Profile 0.84 of a capsule's width (the longer label gets more room); together they still span exactly the Search and Character capsules.

### Banners for Kuji sets, characters and anime; bigger top 3 (2026-11-29)

- **One banner, four kinds.** The saga banner (`#saga-card`) now also appears for a Kuji set, a character and an anime. `_bannerSubject()` picks the most specific filter in use (set, then character, then saga, then anime), so there is only ever one banner. `_bannerPool()` chooses its pictures: a set shows its own figure photos (tap one to open the figure) with the set poster blurred behind; an anime shows the saga pictures of every saga in that anime; a character shows saga pictures whose caption names the character and, if there are fewer than four of those, the character's figures, most valuable first. All four use the same "as many as fit" count and the same rotation. The character banner needs at least three typed letters and waits for a pause in typing. Set banners also show the release date, line and what the whole set is worth.
- **Top 3.** From 1400px wide the three figures are bigger (pictures 116 / 94 / 78px, larger names and prices) and the group is up to 1420px wide; on laptops the pictures are 100 / 76 / 62px.

## Full price double-check with a 2024 lookback (2026-11-29, evening)

Cole asked for one more thorough check of eBay, Mercari Japan and shop
prices, and allowed going back another 12 months for rare figures.

**What was collected.** eBay research tool, new condition, all of 2024
(34 searches, 6,711 listings), a 27-30 November 2026 top-up, and 23
targeted three-year searches for figures that were still thin. Mercari
Japan: targeted sold-and-new searches for every figure still short of
three sales. Mercari returns the whole history when a search is narrow
(set name plus prize), so rare figures do not need a price floor trick.

**New rules, on top of "Double-checks before any price goes live".**
- 2024 sales only count when they make a solid price (3+ sales, 2+
  listings). One or two sales from 2024 alone are not published.
- A 2024-based eBay price is not published when a 2026 sale sits
  outside half-to-double of it (the market has moved), or when it
  disagrees with a solid Mercari price (Mercari / eBay outside
  0.25-1.0). The old number stays.
- A low-confidence eBay price is not written when it disagrees with the
  Mercari price by more than the usual band (0.15-2.0).
- Mercari re-stamped thousands of old listings between 14 and 19
  February 2024. A row "sold" that week but created before 2024 has no
  real sale date and is dropped.
- When a title cannot tell two figures apart, open the listing: the
  description usually names the set. Such readings are saved in
  `.claude/pricing/m_manual.json` and `audit/smsp_manual.json`
  (listing id -> figure, or left out) and win over the matcher.

**Matcher bugs found and fixed (Mercari).** "カカロット" and
"シャロット" were thrown out as junk because they contain "ロット"
(lot); "未開封品" (unopened) was read as "開封品" (opened); "第2弾" was
not recognised after spaces are inserted between digits and Japanese;
"Omnibus Beast / Ultimate" in the set name was read as a Beast /
Ultimate form of the character; "ギガントネーム" clashed with the
40th-anniversary "ギガ" figure; blue-hair / gold-hair Broly ('93 / '94)
and plain Cooler vs Meta Cooler were not told apart.

**Hand-read findings.**
- Two Last One prizes are both titled "ゴジータ:ゼノ": the 2019 Heroes
  one and the 4th Mission one (超フルパワーサイヤ人4限界突破). 23
  listings were opened and sorted by their description.
- SMSP Vegeta 04 Two Dimensions: the ¥100,000 sale on file was the
  overseas "Manga Dimensions" box. Three Japanese first-edition sales
  (¥400,000, ¥450,000, ¥784,999) were opened and confirmed; it is now
  the most valuable figure on the site.
- SMSP statues sell for much less on eBay than on Mercari because eBay
  is mostly the overseas release. Both are real prices; a single eBay
  sale far below Mercari is not published.
- eBay rows for ASSEMBLE Prize D Oolong were the EX Goku Training
  "Oolong & Puar" figure and were removed.

**Result.** eBay: 301 -> 322 figures with a solid confirmed price (15 of
them captioned "since 2024"). Mercari: 358 -> 375. Every price the
build writes was recomputed with a copy of the site's own function and
matched exactly.

**Shop prices.** All 188 BigBadToyStore pages were read again the same
evening: no change. The page's visible list price, not the
`non_sale_price` field, is the MSRP (ten figures differ). A site search
for the 15 figures that had a list price but no shop link found five
listings (four in stock below list); they were added to
`data/raw-sets.js` and `data/retail-prices.json`.

Scripts: `.claude/pricing/audit/` (`run_e.py`, `stats2.py`,
`build_all.py`, `propose_m.py`), plus the edited `mclassify.py` and
`smsp_hi.py`. The files as they were before this pass are in
`audit/published-before/`.


## Official product line per figure (2026-11-30)

Cole noticed the GT Last One prize (THE GIGANT NAME logo) sitting under a
"Masterlise" label. A set's label only describes the set; individual
prizes can belong to another line.

- **Source:** Bandai's own site, `1kuji.com/products/<slug>` (the list of
  every Dragon Ball kuji comes from `/products/more?index_master_search=35`).
  Each prize name carries its line from about 2021 on ("E賞 パン＆ギル
  MASTERLISE PLUS", "ラストワン賞 ドラゴンボールGT THE GIGANT NAME"); on
  older pages the line is in the prize description. The two Daima pages
  redirect elsewhere, so Daima uses seller titles instead.
- **Data:** a prize whose line differs from its set label carries
  `"line":"…"` in the last object of its row in `data/raw-sets.js`
  (101 figures: Masterlise Plus, Masterlise Emoving, King Clustar, Sofvics,
  The Gigant Name, Burstant, Diorama Figure, Revible Moment, Snap Figure,
  Assemble, Figure Vignette, Giga Manga Structure, 40th Anniversary Figure,
  and "Figure (no line name)" for prizes Bandai sells without one).
- **Site:** `lineTagHtml(d)` prints a small tag under the figure's name in
  the table and on phone cards (skipped when the name already says it, and
  for "no line name"); the Compare table's "Line" row shows the figure's
  own line. Set badges and the set-type filter are unchanged.
- History of Son Goku is marked King Clustar from seller titles and box
  wording; Bandai's page does not name the line.

**Series labels.** 28 figures from Dragon Ball Super films (Super Hero,
Broly) were filed under "Dragon Ball Z" and now read "Dragon Ball Super ·
Movies Saga" (Super Hero set, Omnibus Beast / Brave / Great / Ultra,
Back to the Film D and Last One, 20th Film C and Last One, Ultimate
Variation D, Omnibus Super A, BWFC Gogeta SSGSS).

## Dragon Ball Super pictures come from the 2026 remake (2026-11-30)

Cole's rule: Dragon Ball Super pictures must come from *Dragon Ball
Super: Beerus* (the enhanced remake airing since 11 October 2026), not
the 2015 broadcast, whose early arcs were poorly drawn.

- The fan wiki has 1920x1080 stills per remake episode (files named
  `DBSB 06 01.jpg`, `Dragon-ball-super-beerus-episode-5-82.jpg`; list a
  page's files with `generator=images&titles=<episode page>`). Episodes
  1-6 are the Beerus arc, 7-12 the Golden Frieza arc.
- Replaced: all Beerus Saga pictures (`saga-beerus-r1…r8`), all
  Resurrection F Saga pictures (`saga-resurrection-f-r1…r8`, episodes 7-8
  only: Golden Frieza himself has not aired yet in the remake) and the
  Super Saiyan God rank picture (`rank-hd-8b-super-saiyan-god.jpg`).
  The 2015 files stay in `img/` but are no longer used.
- **To do when they air:** add Golden Frieza fight pictures from remake
  episodes 9-12, and Universe 6 if the remake continues.
- Not affected: Future Saga, Tournament of Power and the Ultra Instinct
  rank picture (later seasons, not remade), and film stills.

## Phone pass (2026-11-30)

Cole saw a phone screenshot he did not like and asked for the phone view
to be tidied, with the smaller Profile button above Collection Progress.
All rules live in one block, "Phone pass", and apply at 700px and below.

- **Buttons:** Profile on top, Collection Progress under it, both centred.
- **Top 3:** #2 and #3 are slim rows under #1 (picture, name, set, price)
  instead of two tall tiles, so the search bar is on the first screen.
- **Figure cards:** about 158px tall instead of about 345px. The set name
  and Year are dropped (the set header above the cards already says both),
  prices sit in one row (Mercari, eBay, MSRP), and the five shop/search
  links fold behind a "Links" button (`.fc-more` toggles `.links-open` on
  the card). The whole page is about half as long (161,700px to 78,500px
  on a 375px phone).
- **Caption on cards:** "39 sales · last 3 mo" / "6 sales · in 2026"
  (shorter than the table's wording so it stays on one line).
- **Fixes:** the search capsule's end cap ran off the right edge, and the
  headline's speed lines made the page slide 4px sideways; both fixed.
  Checked at 320, 375 and 430px wide: nothing runs past the edge.

## Follow-up pass (2026-11-30, later): phones part 2, Gogeta statues, labels

**Phones, the other screens** (same "Phone pass" block, 700px and below):
Collection Progress album shows five larger pictures per row; the Compare
head-to-head table fits two figures with no sideways scroll (three or more
scroll inside the table); Profile ranks sit in an even 3 x 3; the figure
pop-up's picture is shorter so prices and the chart come sooner; a set
page's four stat tiles sit two by two, and opening a set page on a phone
jumps straight to it instead of leaving the visitor mid-list. The figure
pop-up also names the product line.

**The two Gogeta SMSP sets are now priced (Mercari).** Titles alone cannot
separate them, so 102 listings were opened and sorted by their
description: "BWFC / 造形天下一 / Ronald Gebilaguin" = the BWFC set;
"山下マナブ / THE BRUSH II / III" = the 2019 film set. Only sales with one
of those markers count (67 of 143); the sorted rows are in
`.claude/pricing/audit/gogeta_rows.json` and `build_all.py` reads them.
Seven of the eight figures now have a solid price; the film set's 04 has
only two sales and keeps its old number. Reading descriptions without
leaving the page: load `/item/<id>` in a hidden same-origin iframe on a
jp.mercari.com tab and read its text.
- Open label question: sellers and boxes call the film set's versions
  THE BRUSH / THE BRUSH II / THE BRUSH III, while the site calls 02 and
  03 "The Original" and "The Tones". Renaming them changes the figure key
  that saved collections use, so it needs a carry-over map first. Not done.

**eBay.** One more round of 14 searches with unusual seller wording found
nothing new. It did expose about 16 rows that counted one listing twice
(a three-year total next to its yearly rows); those are removed and
`run_e.py` now skips them.

**Fantastic Adventure 3** (released 28 November): 100 Mercari sales in
its first two days are in; no eBay sales yet.

**Labels.** Daima line names now come from Bandai's own Daima pages
(`sf.1kuji.com/1kuji_db/db_d/` and `db_d2/`, prize names are in the image
alt text): Daima 2 B and C are Masterlise Emoving; the Daima and Daima 2
Last Ones, Daima E and Daima 2 D have no line name. The "Set type" filter
now works per figure (`figureLineType`): a prize with another line inside
a Masterlise set is listed under Non-Masterlise.

**Golden Frieza pictures:** still none. The remake's episode 9 had only a
title card on the fan wiki on 30 November.

## Per-set pages and sitemap (2026-11-30)

`sets/` holds one plain page per set (`sets/<set-slug>.html`, the same slug the tracker uses in `#/sets/<slug>`) plus a list of every set (`sets/index.html`). They exist so a set can be found and shared as a real link; the tracker itself is unchanged. Each page shows the set banner, every prize with its picture, line, eBay and Mercari typical price (with sale count, period, range and Low-confidence tag) and MSRP, and a button that opens the set in the tracker.

The prices on these pages are **baked in**, so rebuild them after every price refresh or set change, or they will disagree with the tracker:

1. Serve the project locally and open `index.html` (the build helper `serve.py` in the local work folder `.claude/pricing/setpages/` serves it and accepts the data dump).
2. On that page, collect `RAW_SETS` / `DATA` after prices have merged (every figure's `ebayStats` / `mercariStats`, as computed by the page's own `typicalNewPrice`) and save it as `dump.json`. Using the page's own numbers means the two can never differ.
3. Run `build.py <as-of date>`: it writes `sets/*.html`, `sets/index.html` and `sitemap.xml` (home page, set list, every set page; real links only, because search engines ignore anything after `#`).
4. Upload the `sets` folder and `sitemap.xml`.

Same day: the page description shown by search engines and link previews no longer says "Live … price averages" (prices are typical brand-new sold prices, refreshed by hand), the footer note says the same, the footer has a small "All sets" link, and `SITE_BUILD_DATE` is 2026-11-30.

## Site files and automatic check (2026-11-30)

The page used to be one ~590 KB `index.html`. It is now three files, with no visible change:

- `index.html` — the page itself (about 47 KB): layout, the small start-up scripts (font loading, title letters, service-worker registration) and the search-engine data.
- `site.css` — all the styling that used to sit in the big `<style>` block.
- `site.js` — the whole app (the old big `<script>` block). It still loads right after `data/raw-sets.js`, at the same spot, so nothing runs in a different order.

**Rule when changing `site.css` or `site.js`:** bump the `?v=` on BOTH in `index.html` (e.g. `site.css?v=2026-11-30a` → `?v=2026-12-05a`) and in the `PRECACHE` list in `sw.js`. The service worker serves these files cache-first by their full address, so a new `?v=` is what makes returning visitors download the new version. When the list of cached files changes, also bump `VERSION` in `sw.js` (now `kuji-v5`) so old caches are cleared.

**Automatic check:** `.github/workflows/site-check.yml` ("Site check") runs `scripts/check_site.py` after every push to `main`, and can be run by hand from the repo's **Actions** tab. It fails (and GitHub emails the repo owner) when a data file is no longer valid JSON, when a picture/font/script/page that the site points to is missing or spelled with different capital letters (GitHub Pages is case-sensitive, a Mac is not), or when a sitemap entry has no page. It warns, without failing, when a set has no page in `sets/` or a price entry matches no figure. Run it locally with `python3 scripts/check_site.py`.

## Lighter pictures (2026-11-30)

- Pictures the page shows small are served as resized WebP copies in
  `img/opt/` (logo, the two watermarks, the five title-ball frames, the
  Nimbus, the Wishlist / Collection / LOP icons). The originals stay in
  `img/` untouched. App and tab icons are `favicons/site-icon-*.png`.
- The gallery shelf and the saga banner use 420px-tall WebP copies in
  `img/opt/thumb/<name>.webp` (via `_artThumb()` in `site.js`, falling back
  to the original if a copy is missing). The full picture loads only in the
  viewer. **When adding a gallery or saga picture, also add its thumb copy.**
- Result: pictures on the first screen went from about 4.3 MB to 1.0 MB, and
  for a visitor who scrolls the whole page from 5.8 MB to 2.0 MB.

## Price tests (2026-11-30)

`scripts/test_prices.js` runs on every push (Actions → "Site check"):

1. Small hand-made examples pin down each price rule (windows, median,
   new-only, 2024 floor, 3-sales-per-listing cap, low confidence).
2. Every figure's eBay and Mercari price is recomputed with the site's own
   code and compared with `tests/expected-prices.json`, which the separate
   Python price tools write (`audit/expected_prices.py` in the private
   tools repo). Two independent implementations must agree to the cent.

After a price refresh, regenerate `tests/expected-prices.json` before pushing,
or the check fails. On its first run the test caught one Mercari sale that
the outlier rule should already have removed (VS Omnibus D Broly, ¥15,555).
Prices are rounded the way the site does (halves round up).

## Code cleanup (2026-11-30)

Removed CSS for classes the site no longer produces (old Top-10 list, old
set-progress tiles, the first sales chart, unused Shenron and podium
variants), 2 duplicate rules, 4 empty media blocks and 15 unused animations,
plus 3 unused JS functions (`priceTier`, `startEdit`, `LC_SURFACE`).
`site.css` is 16 KB smaller. Old and new computed styles were compared on
desktop and phone across 14 screens: no visible change.

Still to tidy: some selectors are redefined up to 10 times because later
passes overrode earlier ones (e.g. `#controls .view-tab`,
`#controls .prize-filter-buttons button`, `.ctrl-*::after`). Fold these
together one block at a time, with the same before/after style comparison.

## Visitor counter (2026-11-30)

Every page loads Cloudflare Web Analytics (`static.cloudflareinsights.com`,
no cookies, no cross-site tracking); the privacy policy says so. Visits show
in the owner's Cloudflare account under Observability → Analytics → Web
analytics. The beacon only reports from the real address, not from a local
test server. New set pages get it from `setpages/build.py`.

## Celebrations, Compare, character banners (2026-11-30)

- **Celebrations take turns.** Full-screen moments (the Shenron summon for a
  completed set, the rank-up screen) go through `queueTakeover()` and play one
  after another; achievement pop-ups wait until none is playing
  (`_fxQueued`). Shenron is summoned for the first set completed on a visit
  only (`celebrateSetComplete`); later completions get the pop-up. Pop-ups
  with the same title but a different set are no longer dropped as
  duplicates.
- **Compare cards line up** row for row (CSS subgrid on `.cm-col`, 8 rows:
  picture, name, details, MSRP, height, Mercari, eBay, buttons). Adding a row
  to the card means changing `span 8` in `site.css`.
- **Figure height** comes from `data/figure-sizes.json`
  (`{key: {cm, kind: official|retailer, source, note}}`), shown on the
  Compare cards and table and as the "Height" tile in the figure pop-up
  (it replaced "Year", which the line above already shows). Unknown heights
  say "not listed"; nothing is estimated.
- **Character banners** show that character's own figures, most traded
  first (`figurePopularity`: confirmed new sales on both markets in the last
  12 months), so the figures people collect most are the ones that fit.
  The site cannot see what visitors own (collections stay in each browser),
  so sales volume stands in for "most owned".
- **"Gohan" means Goku's son**: the character search and banner leave out
  Grandpa Gohan unless "grandpa" is typed (`characterMatches`).

## Label audit and figure heights (2026-11-30)

- **Saga names:** "Dragon Ball Saga" → **Emperor Pilaf Saga**, "Piccolo Daimao
  Saga" → **King Piccolo Saga**, "23rd Tenkaichi Budokai" → **23rd Tenkaichi
  Budokai Saga**. Old shared links (`?sg=`) are translated on load.
- **Every figure checked** (prize, character, anime, saga, line) against
  Bandai's official prize pages (1kuji.com, incl. the `am_db…` amusement-kuji
  pages for SMSP / BWFC) and the figure pictures: 182 figures corrected.
  Highlights: Cell-era figures moved from Android Saga to Cell Saga; Bardock
  figures to Bardock Saga; Super: Broly / Super Hero figures to Dragon Ball
  Super; "Kid Goku" for kid Goku; "Son" dropped from names (Goku, Gohan,
  Goten); spelled-out forms (Ultra Instinct, Super Saiyan Blue, Limit Breaker,
  Full Power, Evolved); the BWFC "Son Goku" statue is base-form Goku; the
  2019 SMSP Gogeta is Super Saiyan Blue; the four BWFC sets' release months
  fixed from Bandai's pages (June 2020, Jan 2021, July 2021, Oct 2021).
  Working files: `.claude/pricing/labels/` (brief, proposals, decisions,
  `apply.py`) in the private tools repo.
- **Renames keep saved data:** 119 figure keys changed; `KEY_RENAMES` in
  `site.js` moves visitors' Wishlist, Collection (with counts) and Compare,
  and every data loader translates old keys too. When renaming a figure, run
  `apply.py` (it renames keys in the price, shop and size files and adds the
  `KEY_RENAMES` entries), then regenerate `tests/expected-prices.json`.
- **`data/raw-sets.js` now loads with `?v=`** like `site.css` / `site.js`:
  bump all three tags in `index.html` (and `sw.js` PRECACHE) when any of them
  change, so the page and its catalogue always match.
- **Heights:** `data/figure-sizes.json`, 392 of 408 figures, 391 from Bandai's
  official pages and 1 from a retailer. Notes cover two-figure prizes (tallest
  figure given), pieces with effect parts, and vehicles (Bandai's single size).
  The 16 without a height: 12 ASSEMBLE D–G figures (Bandai gives only a range
  per tier), the two GIGANT NAME logos (widths only), SMSP Son Goku "Lunar New
  Year Ver." and "1.5 Brush II" (no source found). Set pages show the height
  too.

## Character box: type or browse (2026-11-30)

The Character capsule opens a list (`#char-suggest`) of the characters and
forms that have figures, with counts: empty box = everything A–Z then forms;
typing filters it; a form typed in full or as community shorthand ("ssj3",
"SSB", "UI", "LSSJ") shows that form and who has it; "goku ssj3" suggests
"Goku · Super Saiyan 3". Picking an entry filters exactly (a duo counts for
both characters; Goku Black, Grandpa Gohan and King Piccolo are their own
characters). Unpicked free text still filters by name. The Search box also
understands the shorthand.

How figures are sorted into characters and forms: `CHARACTER_DEFS` and
`FORM_DEFS` in `site.js` (one pattern per character / form, matched against
the figure's name). **When adding a set, check every new figure lands on at
least one character** (a new character needs a line in `CHARACTER_DEFS`).

## Search words, filter lists, popularity order (2026-11-30)

- **Search box words** (`parseSearchQuery` in `site.js`):
  - series: DB, DBZ, GT / DBGT, DBS, Daima / DBD, SDBH / DBH / Heroes (the
    figure's anime, or the word in its own name, e.g. "Trunks GT");
  - kuji terms: LOP / LO / Last One (Last One Prizes), Grail, ML / Masterlise
    (Masterlise line only), SMSP;
  - films: BoG → Beerus Saga, RoF / Res F → Resurrection F Saga;
  - other spellings (`NAME_ALIASES`, also used by the Character box): Freeza /
    Freezer, Bills, Hercule, Kuririn, Tenshinhan, Chaozu, Shenlong, Boo,
    Vegetto, Muten Roshi / Kame Sennin, Mirai Trunks, Piccolo Daimao, Lunch,
    Karin, C17 / #17, "Son Goku";
  - plus the Super Saiyan shorthand from before (SSJ3, SSB, UI …).
  Words can be combined: "dbz lop", "ssj4 vegeta", "ml goku".
- **Filter lists:** Year, Kuji set, Saga, Anime and Set type open a list in the
  site's own style (counts; sagas grouped by series; Kuji sets grouped by year,
  newest first, each with its banner from `img/opt/sets/<slug>.webp`, 128×80).
  A see-through button over each capsule opens it; the `<select>` underneath
  still holds the value. **New set: add its `img/opt/sets/` thumbnail.**
- **Character list order:** the top 10 of Dragon Ball's official worldwide
  popularity poll (DRAGON BALL THE ONE, results 24 Jan 2026: Goku, Vegeta,
  Gohan, Piccolo, Vegito, Trunks, Bardock, Android 18, Cell, Frieza), then the
  rest by number of figures (`CHAR_POPULARITY`).

## Scouter reading instead of scrambled prices (2026-11-30)

Visitors read the old hover effect (random digits flickering) as the price
itself changing. Now, like a scouter in the anime, a price climbs up in green
to its value and locks in ("▲ SCANNING" → "▶ LOCKED" on the line under it):
`scouterReading()` in `site.js`. It runs once per visit where a price first
appears: the Top 3 tiles on load, the Top 10 the first time it is opened, and
a figure's pop-up prices the first time that figure is opened (not the Height
tile). Hovering a picture still shows the green lock-on over the picture, but
no price ever changes on hover. Skipped for visitors who ask for less motion.

## Consistency pass (2026-11-30)

- **Search box** now opens the same kind of list as the Character box: with
  an empty box it shows example shortcuts (dbz lop, ssj4, grail, ml goku, gt,
  freeza); while typing it offers "Search for …" with the number of matches,
  then matching characters, Kuji sets (with banner) and sagas. Picking one sets
  that filter.
- **Currency picker** (top right) uses the same list style.
- **Figures with no price** no longer show "$ —" with a "Last 3-mo avg"
  caption: unreleased sets say "Out Mar 2027", released figures with nothing
  found say "No sales yet" (`noPriceNoteHtml`), in the table and on phone cards.

## Sleeker table and Compare (2026-11-30, later)

- **Prices never count up or climb.** Every price shows its real number at
  once (the scouter reading was removed at Cole's request: "Just have all
  prices always at the fixed/locked position of their actual price"). Count-ups
  remain only for non-price numbers (site stats, power level).
- **Sets not out yet start folded** under their heading with a "Coming soon"
  tag (`isUnreleased`), so the first rows visitors see have prices.
- **Rows don't repeat the set name** under the set's own heading; the column
  is titled "Saga" in that view. When sorted by a column (rows from many sets
  mixed), the set name comes back and the column is "Ichiban Kuji Set".
- **Compare** opens straight to the comparison (the full-screen VS splash was
  removed), shows only the figures being compared (no empty fourth column; the
  "Add a figure" box at the top adds more), with pictures capped at 240px.
  The old face-off picture behind the empty slot (`img/empty-compare-faceoff.jpg`)
  is no longer used but kept.
- **No "Last updated: …" line under each price** in the table: the date
  repeated in every cell, and the page header already says when prices were
  checked. (The per-figure dates stay in the data files.)

## Set headings show the set's banner (2026-11-30)

Each set heading (table and phone cards) shows the set's official banner
across the right ~60% of the row, fading into a dark area behind the name;
sets not out yet are slightly muted with a yellow "Next time…" tag (after the
anime's episode previews). The banners are Bandai's 1280×720 versions from
each set's 1kuji.com page (`top_banner`; Daima sets use their site's
`ogp.png`), converted to 1200px WebP in `img/opt/set-strips/<slug>.webp`
(~100 KB each) and loaded only when a heading comes near the screen
(`loadSetStrips`). The two mail-order sets (Masterlise Outside,
Genkidamatsuri) have none and use their own picture (`SET_NO_STRIP`).
`SET_STRIP_FOCUS` can move the visible band of a banner up or down.
**New set: download its top banner and add its set-strip.** The original
small banners in `img/sets/` are unchanged.
- **Banner band picked per set** (`SET_STRIP_FOCUS`): each of the 69 banners
  was looked at and the band with the figures' faces chosen (contact sheets
  in the tools repo, `banner-sheets/`). New set: pick its value the same way.
- **Tap anywhere on a set heading** to open or fold it (not on Own all, Set
  details or the dragon balls). The set name is no longer a link; the set page
  (all prizes, value per ticket, shareable link) is behind a "Set details ›"
  button on the heading.
- **LOP rows are no longer tinted yellow**, and the prize is written the way
  Bandai writes it: "Last One Prize" (ラストワン賞), in the same plain style as
  "Prize A" (`prizeName()`; the data keeps the code "LOP", and the LOP filter
  button keeps its badge).
- **Set headings keep their original height** (81px on a wide desktop, about
  93px on phones; Cole: "We need to keep the original size"). The banner fills
  the right three quarters of the row and fades in from the left and the
  bottom; the text stays on one line as before. `SET_STRIP_FOCUS` is set for
  this size from the per-banner face bands.
- The scroll window was tried and removed the same day ("this is too much"): headings show the still band again.
- Option B (anime slash) was tried and reverted; back to the soft fade, now a
  little taller than the original rows, at Cole's request: set headings about
  100px on desktop (was 81px) and 105px on phones (was 93px).
- **Whole banner card on set headings** (2026-11-30, Cole picked "A + whole
  banner card"): the banner still fills the row, and the whole banner also sits
  uncropped on the right as a small framed card (`img.sh-card`, its src set in
  `loadSetStrips()` only for real banners in `img/opt/set-strips/`). The heading
  contents now sit in one flex line (`.sh-row`) with even 12px gaps, vertically
  centred. Card: 72px tall on wide screens, 58px under 1180px, hidden from 960px
  to 701px (no room), 42px in the bottom-right corner on phones. Every heading
  is now the same height before and after its banner loads (96px desktop,
  105px phones), so nothing jumps while scrolling.
- **Heading colours, tags and Dragon Balls** (2026-11-30, Cole's picks):
  - Colour means the product line only: Masterlise orange, Non-Masterlise
    purple, SMSP cyan, 40th green (name and left edge). The old per-saga tint
    on Masterlise sets was removed (it made purple/green mean two things and
    clashed with the tag), along with `sagaSlug()` and the `--saga-*` colours.
  - No "Masterlise" tag on headings (51 of 71 sets; orange already says it).
    Non-Masterlise, SMSP and 40th keep theirs, a little smaller.
  - "Not yet" Own/Watch buttons and the uncollected set balls are light
    "stone" Dragon Balls (like after a wish) instead of near-black.
  - Set balls are smaller (14–16px) so names stay on one line once a set is
    started.
  - Bug fixed: on phones, collected set balls showed dark brown/black. All balls
    shared one gradient id per ball number and the first copy sat in the
    hidden desktop table; each ball now gets its own id (`dragonBallSvg()`).
- **No separate set page; banner card flush right** (2026-11-30, Cole's call):
  - The "Set details ›" button and the in-page set view (`#set-detail-view`,
    `renderSetDetail()`, its stat tiles) are gone. They repeated the rows, and
    "value per ticket" treated every prize as equally likely (Last One Prize
    included), which real kuji odds aren't.
  - Set links (`#/sets/<slug>`, used by the per-set Google pages, figure cards,
    the collection progress cards and links already shared) now open the main
    list filtered to that set (`?s=<set>`), unfolded, scrolled to its heading
    (`applyHashRoute()`).
  - The banner card sits flush right (even 13px around it). The fold arrow is a
    plain chevron on a small dark dot over the card's top-right corner (centred
    at the right edge when the card is hidden on mid-size screens). Clicking
    anywhere on a heading still folds/opens it.
- **Filters tidied** (2026-11-30, Cole approved the mock-up):
  - Desktop: both rows on one six-column grid lined up with the table (the
    last capsule's knob ends at the table edge); pairs (LOP/Grail,
    Wishlist/Collection, Price min/max) sit closer than separate filters.
    Row 1: Search, Character, Kuji Set, Anime, LOP/Grail, Wishlist/Collection.
    Row 2 (behind "More filters"): Year, Saga, Set Type, Price.
  - Removed: the MSRP min/max filter, the "All" view button (clicking the lit
    Wishlist/Collection again already returns to all figures) and the Reset
    capsule. "Secondary Market" is now "Price".
  - `#clear-filters` beside the count: "Clear filters ×" when any filter is on,
    "Show all figures ×" in Wishlist/Collection (also returns to all figures).
    The count reads "Showing 60 of 408 figures" once something narrows the list.
  - Phones: a Sort capsule under Search (`#sort-select`: newest, price high→low,
    low→high; "price" = Mercari in USD, else eBay; sorted cards show as one flat
    list), and the Filters panel shows two filters per row with nothing past the
    right edge.
- **Capsule colours** (2026-11-30): Grail is now green, Wishlist orange and Collection cyan (Cole's picks). Before, all three were near-identical orange.
- **Sort on desktop too** (2026-11-30): the Sort capsule (indigo, `#sort-select`, styled list like the other capsules) also sits at the end of the second filter row on desktop, the size of one Wishlist capsule and lined up under it. Options: Newest first, Highest price, Lowest price; it shows "By column" while a column heading sorts the table.
- **Sort orders the sets too** (2026-11-30): Sort now has Newest first, Oldest first, Set name A–Z (all still grouped under set headings; `setOrderMode`, saved in the link as `?order=oldest|az`), plus Highest/Lowest price (one flat list). Phones use the same grouping helper (`getSortedGrouped()`).
- **More filters button moves into the gap** (2026-11-30, Cole asked): when the second row is open on desktop, `#more-filters-toggle` moves into the empty spot after Sort (right edge on the table edge, centred on the capsules) with a short slide (none with reduced motion), and slides back to the count line when closed.
- **Row 2 lines up with row 1** (2026-11-30): Sort moved under Anime, the Price Min/Max pair is now the size of LOP/Grail and sits under it (was stretched over two columns), and "More filters" fills the spot under Wishlist/Collection when open.
- **Set card on the left** (2026-11-30, Cole): on desktop (961px and up) the whole-banner card sits left of the set name, lined up with the figure pictures below; the fold arrow is back at the right edge, centred. Phones keep the card bottom-right.
- **Sort back to the right of Price** (2026-11-30, Cole): row 2 is Year, Saga, Set Type, Price (pair the size of LOP/Grail, starting under Anime), then Sort (a normal capsule), then "More filters" at the end when open. Sizes use container units (`#controls{container-type:inline-size}`) worked out from the grid columns.
- **Top area tidied** (2026-11-30, Cole approved the mock-up):
  - Collection Progress on the left, Profile on the right, the same size, with
    the counts line between them (from 1400px wide all on one line). The old
    "buttons the size of the capsules" script is gone (the new filter grid had
    broken its alignment). Below 1400px and on phones the button reads
    "Collection" (`.sc-title-more` hidden) so it never gets cut off.
  - Phones: the two buttons side by side, Collection first (same order as desktop).
  - Top 10 (#4–#10) open: 120px pictures on desktop (list 365px tall instead of 417px);
    every card keeps its price and price source.
  - Removed the dead "stat-card image cycler" script from index.html (the four stat
    cards it decorated no longer exist).
- **New set: Dragon Omnibus: To the Battlefield** (一番くじ ドラゴンボール DRAGON OMNIBUS～決戦の地へ～, announced 2026-12-01, out early May 2027, 1kuji.com/products/db_do2). English name is the one collectors use ("To the Battlefield") until Bandai publishes one. Prizes from the official page: A Goku, B Kid Gohan, C Piccolo, D Frieza (Third Form), E Perfect Cell, Last One Prize Super Saiyan Goku & Super Saiyan Gohan (Masterlise Plus); F–I not revealed yet. Added: `data/raw-sets.js` entry (no MFC ids or prices yet), figure pictures `img/figures-2027/`, set picture `img/sets/`, thumbnail `img/opt/sets/`, banner `img/opt/set-strips/` + `SET_STRIP_FOCUS` 22, official heights in `data/figure-sizes.json`, its set page + sitemap (build.py, as-of 2026-11-30 since prices are unchanged).
- **Speed** (2026-12-01): `renderTable()` now builds only the view on screen (`PHONE_VIEW`, max-width 700px): the table on computers, the card list on phones, instead of both every time (about 3,000 picture slots down to about 1,650). Crossing 700px wide re-renders.
- **Scouter card** (2026-12-01, Cole approved the mock-up): a "Share my Scouter card" button in Profile draws a 1080×1350 PNG (`makeScouterCard()`) from the same numbers the Profile shows: rank picture, power level, rank, figures / grails / sets complete, top 3 figures with prices, site link and month. Phones open the share menu (`navigator.share` with the file); computers download `scouter-card.png`.
- **MFC button** (2026-12-01): in the table it is now a small pill (11px, white/grey outline so it doesn't look like the blue MSRP price) in its own MFC column, the size and spot Cole picked; figures without an MFC page show "Search ↗" in the same pill.
- **Profile button its natural size** (2026-12-01): on desktop the two buttons no longer share one width (Profile was stretched to match Collection Progress); each is as wide as its own label. They still sit at the left and right edges.
- **Clearer Dragon Radar on Collection Progress** (2026-12-01): `img/radar-icon.svg`, drawn for small sizes (bright screen, 3×3 grid, big red arrow, two Dragon Ball blips), replaces the tiny photo-style radar on that button. The same clearer radar with its top button (`img/radar-icon-knob.svg`) now replaces `img/opt/radar-128.webp` everywhere else: the Wishlist capsule, every Watch button, the figure pop-up, the table heading and the help text.
- **Milestone pop-ups redesigned** (2026-12-01, Cole approved): compact scouter-style card bottom-right (340px), saying exactly what was reached and what's next, with a progress bar; 7 seconds on screen, held while pointed at, ✕ to close; it now waits for a Rank Up / Shenron caused by the same click instead of playing hidden underneath. Profile has a **Milestones** list (reached with date, the rest with how far to go). Each milestone has its own scene, chosen for its meaning (Cole: no arbitrary art):
  - Almost there: `art-reaching-for-grail.jpg` (Goku reaching for a Dragon Ball); Set complete: `empty-wishlist-shenron.jpg` (Shenron);
  - 10 / 25 / 50 / 100 figures: Bulma's capsule case, the Dragon Radar, the Z Fighters line-up, Toriyama's full-cast art;
  - $500 / $1,000 / $5,000 / $10,000 (power level): scouter on Piccolo (322→408), Gohan's hidden power (1,307), Nappa "What!? 9000!?" (`img/scouter-nappa-9000.jpg`, screenshot from the Dragon Ball Wiki, cropped square), Vegeta's "It's over 9000!".
- **New rank pictures** (2026-12-01, Cole picked, from the Dragon Ball Wiki): Super Saiyan = Goku the moment he first turns Super Saiyan (episode 95, `img/rank-hd-5b-super-saiyan.jpg`, top of the tall frame); Super Saiyan 3 = Goku with his halo floating in his aura after first transforming, about to face Buu (`img/rank-hd-7b-super-saiyan-3.jpg`). The old pictures stay in `img/`. "Turtle School Student" kept: it is the English anime / Dragon Ball Wiki name for 亀仙流 (Kame-sen-ryū).
- **Pitched by Claude, approved by Cole (2026-12-01):**
  - **Figure links:** opening a figure puts `#/f/<set slug>/<prize slug>` in the address bar (character added when a set has two prizes with the same name; all 414 unique), and the pop-up has "🔗 Share link" (share sheet on phones, copy on computers). Opening such a link opens that figure (`applyHashRoute`, `figureSlug`). Closing the pop-up clears it.
  - **Link preview card:** `img/og-card.jpg` (1200×630) is the `og:image` / `twitter:image` for the home page (was the logo at the wrong shape). Set pages keep their own set picture.
  - **Since your last visit:** after the three price files load, `_sinceLastVisit()` compares wishlist and collection prices with what this browser saw last (`kuji.lastSeen.v1`). Only after a newer price refresh, and only if something moved (±3% on a wishlist figure, ±$1 on the collection), a pop-up says e.g. "2 wishlist figures got cheaper · your collection is up $45".
  - **Move to phone:** "⇄ Move to phone" (footer and Profile) packs the collection, copy counts and wishlist into a link (`#/move/<code>`, 3-byte fingerprint per figure) shown as a QR code (`qrSvg`, own encoder, byte mode, level L, versions 1–20; checked with the browser's QR reader). Opening the link asks to add them; nothing is removed.
  - **404 page:** `404.html` ("The Dragon Radar can't find this page"), absolute `/Ichiban-Kuji-Scouter/` links because GitHub serves it at any depth.
- **Slimmer figure rows** (2026-12-01, Cole approved): desktop table loses the Year column (the set heading shows the date; Sort covers newest/oldest), and each price caption is two lines ("24 new sales · last 3 mo" / "$14–$18 · ≈ ¥2,575") with "typical new" moved into the column headings. Typical row 108px → 90px. Phone cards unchanged.
- **Release calendar** (2026-12-01, Cole approved the mock-up): "Next kuji" sits inside the Top 10 bar (`#cal-chip`, no extra height) and opens the next three releases (`#cal-pop`, links to each set). Upcoming set headings show an exact date and countdown (`setDateHtml`). Dates live in `data/raw-sets.js` as `releaseDate:"YYYY-MM-DD"`, or `releaseNote:"Early"` when Bandai only gives part of a month (Battle of Gods 2027-02-06, Snap Collection 3 2027-03-13, To the Battlefield early May 2027). **New set: add its releaseDate when announced.** Released sets drop off by themselves.
- **Toriyama art from Cole's zip** (2026-12-01; 226 pictures reviewed, 38 already on the site, ~110 not Dragon Ball and left out). Full pictures `img/art-tori-*.jpg` (max 1400px), small copies `img/opt/thumb/*.webp` (420px tall), sizes in `SAGA_AR`.
  - **Saga banners:** 15 pieces added to `SAGA_ART` (Pilaf's castle, riding Shenron, Muscle Tower, Tao Pai Pai, Goku & Krillin, Roshi's Kamehameha, King Piccolo, Goku & Gohan on the Nimbus, Frieza, Frieza's army, Ginyu pose, Perfect Cell, SSJ Gohan, Goku vs Majin Vegeta, the Buu team).
  - **Character banners:** `CHAR_ART` puts the character's Toriyama art first (and as the backdrop) when a character is picked, e.g. Grandpa Gohan, Yamcha/Puar, Launch, Bulma, Goku, Cell, King Piccolo, Tao, Frieza, the Ginyu Force, Krillin, Roshi, Pilaf, Shenron.
  - **Empty screens:** the Compare window's "Add a figure" slot shows the Goku vs Frieza face-off faintly; "no figures match" sometimes shows the Dragon Ball world map ("Not found anywhere on the map").
  - **Gallery:** 32 more pieces in `GALLERY_ART` (69 Toriyama pieces, 225 pictures in all).
  - **Sharper copies:** 19 existing gallery pieces replaced by the zip's larger versions of the same pictures (old ones kept in the tools repo, `art-backup/`, not committed).
- **Tweaks** (2026-12-02, Cole): character banners add Toriyama art only when the character has 1–2 figures (King Piccolo, Tao, Pilaf, the Ginyu Force, Dodoria, Zarbon); everyone else shows figures only. A changed sort (Sort capsule or a column heading) now shows the reset link ("Reset ×", or "Clear filters ×" when filters are on too, which also resets the sort). Desktop Sort capsule is 128px, sized to its longest option.

## Gallery slow slideshow (2026-12-01)
The gallery shelf now drifts on its own (about 22 pixels a second), end to end and back,
with a short rest at each end. It stops while the mouse is over it, for 5 seconds after a
touch, wheel or arrow press, while a picture is open, when the shelf is off screen or the
tab is hidden, and never runs when the device asks for reduced motion. Picture snapping is
off while it runs. Code: `startShelfDrift()` and `holdShelf()` in site.js. Kuji box photos
were looked at and declined.

## Even header spacing + readable countdowns (2026-12-01)
On computers the gaps from the stats line to the column headings are now 20/20/16/14px
(were 12/16/14/8). The set-banner line ("13 Mar 2027 · in 102 days · 5 prizes") has a
stronger dark halo so it reads over bright art. Both are at the end of site.css.

## Calmer row colours (2026-12-01)
Mercari/eBay prices are always white; only the small ▲/▼ arrow and the trend line are
green/red. MSRP is white with a faint outline and turns blue on hover. The MFC pill is
unchanged (Cole picked it earlier). Rules at the end of site.css.

## Fix: Move to phone inside the Profile window (2026-12-01)
The Profile window stops clicks from bubbling up, so its "⇄ Move to phone" button never
reached the page-wide listener (the footer button worked). The Profile's own click
handler now opens it too. Any new button inside the Profile needs handling there.

## Profile milestones as picture tiles (2026-12-01)
The eight text rows became two rows of four tiles (figures, then collection worth), each
using its pop-up scene. Reached = colour + gold border + tick (+ date when recorded);
not reached = faint grey teaser with "x to go"; the next one per row has a progress bar.
About 40% shorter. Small copies live in img/opt/ms/ (400px webp), falling back to the
full picture. Code: _milestoneListHtml() in site.js, .msg-* rules at the end of site.css.

## Milestones follow what you own now; $9,000 Nappa (2026-12-01)
Profile tiles show "Reached" only while the collection still meets the milestone (the
once-only pop-up record no longer counts). Value milestones are now $500, $1,000 and
$9,000 (Nappa, "What!? 9000!?"); $5,000 and $10,000 were dropped. The value row has three
tiles, centred, the same size as the figure tiles. Nappa's tile uses pos '50% 6%' so his
face shows.

## Value milestones: $1,000 / $5,000 / Over $9,000 / $20,000 (2026-12-01)
Cole's picks: $500 dropped; $5,000 = Vegeta scouter scan (scouter-bg-vegeta); Nappa moved
to $9,001 with the label "Over $9,000" so it matches the Super Saiyan 3 rank ($9,001);
$20,000 = Toriyama Frieza (not $15,000, which is the Super Saiyan God rank-up screen).
A milestone can carry `label` (tile + pop-up wording) and `pos` (picture crop).

## $20,000 milestone: Recoome's scouter reading (2026-12-01)
Cole wanted a Namek-arc "scouter reads how strong they are" scene instead of Toriyama's
Frieza line art (didn't match the anime-frame row, cropped badly). Picked from the Dragon
Ball Wiki Scouter page: Recoome_surprised.png (1280x719, downloaded with Cole's OK), saved
as img/scouter-recoome-shock.jpg plus img/opt/ms/scouter-recoome-shock.webp.

### Phone and tablet layout pass (2026-12-01, v 2026-12-02r)
- **Filters between 701 and 900px** (tablets, phones turned sideways, narrow windows): the desktop row squeezed every capsule into one line, so they overlapped and their words were cut off. Up to 900px the filters now use the "Filters" panel (site.css: the `max-width:900px` / `min-width:901px` filter blocks; site.js: the More filters `wide` check is now 901px). 761–900px: Search, Sort and Filters on one line, four capsules to a row. 601–760px: two to a row at phone width, centred.
- **Phones:** Sort and the Filters button sit side by side under Search instead of Sort stretching across the screen.
- **Picker tap areas** (the see-through buttons over Year, Kuji set, Sort, currency, etc.) now follow their capsule when it moves, not only when it resizes. After a phone was turned, a stale one could sit past the screen edge and let the page slide sideways.
- **Figure-card buttons:** Own, − +, Watch, Compare and Links fit on one row again from 360px up (since − + were added, Links took its own line on most phones).
- **Top 10 on phones:** the open list sits under its own heading; Next Kuji follows it.
- **"Prices checked" date** no longer splits across two lines.
- Not changed: the price table between 701 and ~940px is still wider than the screen and scrolls sideways (the phone cards looked unfinished at that width; a tablet card layout would need its own design).

### "More filters" button on phones (2026-12-02, v 2026-12-02s)
- Beside Sort the Filters button was a small dark box that was easy to miss (Cole thought the filters were gone). It now has a "More filters" heading lined up with "Sort", an orange outline with gold lettering, and reads "Show filters" / "Hide filters" (site.js, the mobile filter accordion). The orange count still shows how many filters are on. Applies up to 900px; desktop unchanged.

### iPhone (Safari) pass (2026-12-02, v 2026-12-02t)
- **Root cause of the overlapping filters on iPhone:** an old phone rule (`.ctrl-group{min-width:100%!important}`, max-width:600) makes every filter box as wide as the whole filter area in Safari/WebKit (Chrome reads the 100% as the box's own grid slot). So on iPhones Sort sat under the More filters button and the filter pairs piled up. Fixed with `#controls .ctrl-group{min-width:0!important}` in the ≤900px grid. Chrome's phone emulation does NOT show this: test phone layouts in WebKit (`.claude/pricing/ui/shot.swift` + `probe.js`; build with `swiftc -O shot.swift -o shot`, run `./shot URL WIDTH HEIGHT out.png "async JS"`).
- **iPhone auto-zoom:** tapping a text box with lettering under 16px (Search, Character, Min, Max) zoomed the page in and left it zoomed. index.html now adds `maximum-scale=1.0` to the viewport on iPhone/iPad only (pinch-zoom still works there); Android untouched.
- Drop-down words (and "$ USD") centred in Safari (`text-align-last:center`).
- Phone footer has room under the last line so the flying-Goku back-to-top button no longer covers the disclaimer/privacy links.
- Rank-up pop-up on phones: bigger picture, stats centred in a shorter panel (no empty band).

### Tablet cards (2026-12-02, v 2026-12-02u)
- 701–900px (iPads upright, phones sideways) now show the phone figure cards, two to a row, instead of the price table (which was wider than the screen). site.js `PHONE_VIEW` is `(max-width:900px)`; site.css: the table/card switch is at 900px, and a "Tablet cards" block at the end repeats the phone card rules for 701–900px — **if you change a phone card rule, change it there too**. 701–780px uses the small-phone button sizes. Checked in WebKit at 700/701/768/820/900/901 with owned figures.

### Phone order (2026-12-02, v 2026-12-02v)
- Phones (≤700px) now scroll: Top 3 → Top 10 bar → stats line → Collection | Profile → Next Kuji → Search. Tablets and desktop are unchanged.
- Done in site.js (the last block, "phone order"): it moves `#top10-section` into `#stats-bar` above the stats line, and moves `#cal-chip`/`#cal-pop` into a new `#next-kuji-phone` box after `#collector-panels`. Crossing 700px (rotating, resizing) puts them back where index.html has them. Styling in site.css under `#next-kuji-phone`.
- Checked in WebKit at 390 (closed, Top 10 open, Next Kuji open) and 768, plus resize 390→1024→390.
