# Changelog

All notable changes to this add-on are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.0.0/) and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-17

### Added
- AssetFeed page in the sidebar with two blocks: **My positions** (stocks, ETFs and crypto from all active accounts) and a **Watchlist** of up to 15 tickers typed in by the user.
- Posts on the last whole day, the usual daily number (average of the days before it) and a "Discussed more than usual" label for at least 2x the usual and at least 20 posts. Every figure shows its real date.
- Sentiment (0-100), requested only when a row is opened.
- API key stored through Wealthfolio's secret storage and attached to requests by the host's network broker.
- At most 25 tickers and one request per ticker per update; answers cached for 24 hours.
- Clear messages for 401, 403 and 429 (the update stops) and 422 (the ticker shows "no data").
