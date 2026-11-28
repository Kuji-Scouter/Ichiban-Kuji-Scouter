# scripts/

Helpers for the **on-demand** eBay price refresh workflow.

Prices are not on a schedule — Claude only scrapes when **you ask**.
You decide which figures need a refresh and when (the cadence will
naturally vary: weekly for the SMSP grails, monthly for the long tail,
case-by-case for a figure you're actively negotiating).

```
You: "Claude, refresh eBay prices for these 5 figures…"
        │
        ▼
Claude opens eBay sold-listings per figure, reads + filters the
listings carefully (excludes lots / broken / parts / wrong character),
and pastes accepted sales into data/ebay-prices.json under each
figure's `{set}|{prize}|{character}` key.
        │
        ▼
You commit + push the JSON.
        │
        ▼
GitHub Pages serves it; index.html fetches it on the next page load
and merges fresh prices into the table / sparklines / Top 10.
```

## Files

| File | Role |
| --- | --- |
| `extract_catalog.py` | Stdlib-only Python that reads `index.html`, parses the `RAW_SETS` + `GRAIL_FIGURES` literals, and writes a flat figure list to `data/figures-catalog.json` (388 figures with `set / prize / character / isLOP / isGrail` flags). Re-run it whenever you add or rename a figure in `index.html`. |
| `check_images.py` | Stdlib-only Python that confirms every figure and set image named in `data/raw-sets.js` is a file stored in this repo and actually exists. Run `python3 scripts/check_images.py` after adding or changing any figure; it must print `OK`. |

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
6. Keep each folder at 100 files or fewer. The site owner publishes by
   dragging folders into GitHub's web uploader, which accepts at most
   100 files per drop. Start a new folder when one fills up.
7. To replace a picture, save it under a **new file name** and update
   `raw-sets.js`. Visitors' browsers keep old pictures cached by name.
8. If no trustworthy picture can be found, leave the image slot `null`
   (the site then shows the set banner) and tell the site owner which
   figure needs a photo.
9. Finish by running `python3 scripts/check_images.py` and tell the
   site owner exactly which image folders or files to upload, and to
   upload the pictures **before** `raw-sets.js`.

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

`index.html` fetches this file at boot and merges it onto the in-HTML
catalog. If the fetch fails or the file is empty, the site keeps using
its baked-in price history — graceful degradation.

## Quality bar Claude applies when scraping

The whole point of the on-demand model is **precision over volume**.
Standing instructions:

1. Exclude obvious mismatches: lots, multi-figure bundles, broken /
   parts / repair listings, empty-box-only, accessory-only, and any
   title that doesn't pair "ichiban kuji" with the figure's character.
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
