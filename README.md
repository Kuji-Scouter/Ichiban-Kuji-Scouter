# Ichiban Kuji Scouter

**A free price tracker for Dragon Ball Ichiban Kuji figures.**
Live site: **https://kuji-scouter.github.io/Ichiban-Kuji-Scouter/**

What every Dragon Ball Ichiban Kuji figure actually sells for, in one place:
408 figures across 71 sets, from 2016 to the newest releases. No account, no ads.

![Ichiban Kuji Scouter](logo.png)

## Features

- **Real sold prices** from eBay and Mercari Japan, side by side
- **Sales chart** for every figure, with each sale listed
- **Shop prices**: the original retail price (MSRP), with a link when a shop still has it
- **Wishlist and Collection**: mark what you own and see what it is worth
- **Scouter Profile**: your collection earns a power level and a rank
- **Compare** figures head to head, plus a **Top 10** most valuable
- **Set pages** with a "value per ticket" calculator, and a plain page per set under [`sets/`](https://kuji-scouter.github.io/Ichiban-Kuji-Scouter/sets/)
- Filters for saga, character, year, set, set type, Last One Prize and grail figures
- Works on phones; prices in USD, JPY, EUR, GBP or AUD; installable as an app

## How the prices work

- Built from thousands of **sold** listings, not asking prices.
- **Brand-new / sealed figures only.** Opened, loose or damaged figures are left out.
- The price shown is the **typical** sale (the median), so one unusual sale cannot skew it.
  It uses the last 3 months when there are enough sales, and reaches back to January 2026,
  2025 or 2024 for figures that rarely sell; the caption under each price says which.
- Under each price: how many sales it rests on and the low–high range.
  **"Low confidence"** means fewer than 3 sales or only one seller.
- Every sale is checked to be the right set, prize and character before it counts.

The full rules are in [`scripts/README.md`](scripts/README.md).

## Fine print

- Prices are **snapshots updated by hand**, not live. Check recent sales before a big buy or sale.
- Wishlist and Collection are saved **only in your browser**. Use Export at the bottom of the
  page to back them up or move to another device.
- Unofficial fan site, not affiliated with Bandai, BANDAI SPIRITS, BANPRESTO, Toei, Shueisha
  or Bird Studio. All character art and trademarks remain © their respective owners.
  A price guide, not financial advice. See the [disclaimer](disclaimer.html) and
  [privacy policy](privacy.html).

## How the site is built

A static site on GitHub Pages: no server, no database, no build step.

| File | What it is |
| --- | --- |
| `index.html` | The page itself |
| `site.css`, `site.js` | Its look and its code (bump the `?v=` tag in `index.html` whenever either changes) |
| `data/raw-sets.js` | The catalogue: every set and prize |
| `data/ebay-prices.json`, `data/mercari-prices.json` | The sold listings behind each price |
| `data/retail-prices.json` | Shop prices and stock |
| `sets/` | One plain page per set (rebuilt whenever prices change) |
| `img/`, `fonts/` | Pictures and the title font, all stored in this repo |
| `sw.js`, `manifest.webmanifest` | Offline support and app install |
| `scripts/check_site.py` | Runs after every push (Actions tab) and fails if a picture, page or data file is missing or damaged |

Maintenance notes, price rules and the history of changes: [`scripts/README.md`](scripts/README.md).

## Credits

- Reference data originally compiled by Myk.
- Figure-image catalogue courtesy of [db-kuji.com](https://db-kuji.com).
- Title font: Saiyan Sans by Ben Palmer (freeware).
- Dragon Ball © Bird Studio / Shueisha, Toei Animation. Made by a Dragon Ball collector for Dragon Ball collectors,
  in tribute to Akira Toriyama.

## License

The site's code is released under the [MIT License](LICENSE). Character art, figure photos
and trademarks are not covered by it and belong to their owners.
