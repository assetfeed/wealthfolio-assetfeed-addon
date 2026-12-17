# Changelog

All notable changes to this add-on are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.0.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.3] - 2026-12-17

### Fixed
- Coins that Yahoo writes with a number (`UNI7083-USD`, `TON11419-USD`, `APT21794-USD`) are read as the plain ticker, so they are found at AssetFeed and shown as `UNI`, `TON`, `APT`. This applies to crypto symbols made of letters and 3 to 6 digits whose letters are a coin the add-on knows; other tickers are unchanged.
- The "Matched by ticker ... check it is the same coin" note is back for known coins whose Wealthfolio name looks unrelated to the AssetFeed name (such as "TON Token USD" against "Gram (prev. Toncoin)"). It stays hidden for names that agree, such as "Toncoin USD", "Bitcoin USD" and "USD Coin USD".

## [0.1.2] - 2026-12-17

### Added
- More coins asked for by their AssetFeed name: SHIB, UNI, ATOM, XLM, HBAR, NEAR, APT, ARB, OP, ETC, FIL, ICP, XMR, POL, MATIC, TON (as `gram`), USDT and USDC.
- When a refused request will not clear by waiting, the page says so and shows the date it is available again, both after **Update data** and when a row is opened.

### Fixed
- A coin asked for by its AssetFeed name (for example TON) no longer shows the "Matched by ticker ... check it is the same company" hint; the match is by name, not by ticker.

### Changed
- A coin the add-on does not know yet now says "This add-on does not support this coin yet" in the list and in the sentiment panel. The old wording suggested that AssetFeed lacked the coin.
- Stored answers are kept under a new name (`cache.v3`) and older ones are removed, so earlier "not supported yet" rows do not linger for a day.

## [0.1.1] - 2026-12-17

### Fixed
- Coins were shown as "not listed". For a coin AssetFeed answers with its slug (BTC comes back as `bitcoin`), which was taken for a different asset. Known coins (BTC, ETH, SOL, DOGE, ADA, TRX, XRP, BNB, LINK, AVAX, DOT, LTC, BCH) are now asked for by slug and the answer must carry that slug. The page still shows the ticker.
- A coin outside that list is asked for by ticker. If the answer carries another identifier, the row says **not supported yet** instead of "not listed". Stocks and ETFs behave as before.
- Answers stored by 0.1.0 are discarded, so a wrong "not listed" is not kept for another day.

## [0.1.0] - 2026-12-17

### Added
- AssetFeed page in the sidebar with two blocks: **My positions** (stocks, ETFs and crypto from all active accounts) and a **Watchlist** of up to 15 tickers typed in by the user.
- Posts on the last whole day, the usual daily number (average of the days before it) and a "Discussed more than usual" label for at least 2x the usual and at least 20 posts. Every figure shows its real date.
- Sentiment (0-100), requested only when a row is opened.
- API key stored through Wealthfolio's secret storage and attached to requests by the host's network broker.
- At most 25 tickers and one request per ticker per update; answers cached for 24 hours.
- Clear messages for 401, 403 and 429 (the update stops) and 422 (the ticker shows "no data").
