# AssetFeed for Wealthfolio

An add-on for [Wealthfolio](https://wealthfolio.app) that adds one page, **AssetFeed**, to the sidebar. It shows how much the tickers in your portfolio, and a short list you choose yourself, are being talked about in social posts, using data from [AssetFeed](https://assetfeed.com).

> **Independent add-on.** This is a third-party add-on made by AssetFeed. It is not made, reviewed or endorsed by Wealthfolio, and it is not connected with the Wealthfolio project or its maintainers.
>
> **Not investment advice.** Post counts and sentiment describe what people are writing, not what a security will do. Nothing here is a recommendation to buy, sell or hold anything.

## What it does

- **My positions**: every stock, ETF and cryptocurrency held in any of your active accounts, largest position first. The same ticker held in several accounts is one row.
- **Watchlist**: up to 15 tickers you type in yourself (stock, ETF or crypto), for things you follow without owning.
- For every ticker:
  - the number of posts on the **last whole day** AssetFeed has published, with its real date;
  - the **usual** number: the average of the days before it, with the dates it covers;
  - a **Discussed more than usual** label when the last day has at least twice the usual number of posts and at least 20 posts.
- **Sentiment (0-100)** is loaded only when you click a row (0 = very bearish, 100 = very bullish).
- A ticker AssetFeed does not list shows **not listed**; a ticker without data shows **no data**.

Dates are always written out (for example `15 Dec 2026`). AssetFeed publishes finished days only, and depending on your key the newest day can be a day behind, so the page never says "today" or "yesterday".

## Install from a ZIP

You need Wealthfolio **3.13.0 or newer**.

1. Download `wealthfolio-assetfeed-addon-<version>.zip` from the [Releases page](https://github.com/assetfeed/wealthfolio-assetfeed-addon/releases).
2. In Wealthfolio open **Settings → Add-ons** and choose **Install from file**.
3. Select the ZIP and read the permissions Wealthfolio lists.
4. **Tick `api.assetfeed.com` under "Network hosts"** and choose **Approve & install**. The box is not ticked by default, and without it Wealthfolio refuses every request from the add-on. (If you forgot, open the add-on's permissions in **Settings → Add-ons** and approve the host there.)
5. Open **AssetFeed** in the sidebar.

## Get your API key

The add-on uses your own AssetFeed API key. Create one at **https://assetfeed.com/api-keys** (sign in there), copy it, and paste it into the box at the top of the AssetFeed page in Wealthfolio, then choose **Save key**.

The key is kept in Wealthfolio's secret storage (the system keychain on desktop). The add-on never reads it back: Wealthfolio attaches it to requests for api.assetfeed.com itself. **Remove key** deletes it.

## How many requests it uses

Your key has a monthly request allowance, and AssetFeed counts every request against it, so the add-on keeps them low and predictable:

- Nothing is requested until you press **Update data**. The button shows how many requests it will send.
- One update asks about **at most 25 tickers**, with **one request per ticker**. Your watchlist goes first, then your positions from largest to smallest. If you have more, the rest wait for the next update.
- Every answer, including "not listed" and "no data", is kept for **24 hours**. Pressing Update again within that day sends nothing for tickers that are still fresh.
- **Sentiment** is a separate request and is sent only when you open a row. It is also kept for 24 hours.
- Some keys cover fewer days of history than the 7 days the add-on asks for. In that case AssetFeed answers with a "history limit" message; the add-on then asks for the days your key covers, remembers that for a week, and shows a note. This can cost one extra request, but an update never sends more than 25.

If AssetFeed answers **401** (key not accepted), **403** (not allowed) or **429** (request limit reached), the update stops at once and the page says why; tickers already read are kept. A **422** for one ticker only means "no data" for it, and the update goes on.

When the monthly request allowance of the key is used up, AssetFeed answers 429 as well. The page then says so and shows the date it resets, instead of suggesting to try again later. Updating, and opening a row for its sentiment, work again from that date.

## Permissions and what leaves your computer

| Permission | Why |
| --- | --- |
| Accounts: `getAll` | List your accounts so holdings can be read from each one. |
| Portfolio: `getHoldings` | Read the holdings of each account to find your tickers. |
| Network: `request` to `api.assetfeed.com` | Fetch post counts and sentiment. The only host the add-on may contact. |
| Secrets: `set`, `use`, `delete` | Store your API key, attach it to requests, and remove it. |
| External links: `openExternal` | Open the AssetFeed website from the "Data: AssetFeed" link, after you confirm. Only newer Wealthfolio versions have this. On 3.13.x the click cannot open anything, and the page shows the address to open yourself. |

Sent to AssetFeed: the ticker symbol, its type (stock, ETF or crypto) and your API key. **Not sent:** quantities, values, account names or anything else about your portfolio. Your watchlist and the cached answers are stored in the add-on's own storage inside Wealthfolio.

## Notes on matching tickers

- Stocks and ETFs are matched by ticker. `BRK-B` is looked up as `BRK.B`. If AssetFeed answers with a different identifier than the one asked for, it is another company and the row shows **not listed**.
- Crypto pairs such as `BTC-USD` are read as the coin `BTC`. AssetFeed names coins by a slug and answers with it, so these coins are asked for by slug and the answer must carry that same slug: BTC `bitcoin`, ETH `ethereum`, SOL `solana`, DOGE `dogecoin`, ADA `cardano`, TRX `tron`, XRP `xrp`, BNB `bnb`, LINK `chainlink`, AVAX `avalanche`, DOT `polkadot-new`, LTC `litecoin`, BCH `bitcoin-cash`, SHIB `shiba-inu`, UNI `uniswap`, ATOM `cosmos`, XLM `stellar`, HBAR `hedera`, NEAR `near-protocol`, APT `aptos`, ARB `arbitrum`, OP `optimism-ethereum`, ETC `ethereum-classic`, FIL `filecoin`, ICP `internet-computer`, XMR `monero`, POL and MATIC `polygon-ecosystem-token`, TON `gram`, USDT `tether`, USDC `usd-coin`. The page always shows the ticker, never the slug. TON is `gram` because AssetFeed lists Toncoin as "Gram (prev. Toncoin)", while asking by the ticker TON returns a different token.
- Yahoo writes some coins with a number, such as `UNI7083-USD` or `TON11419-USD`. When a crypto symbol is letters followed by 3 to 6 digits and the letters are one of the coins above, the letters are the ticker and the page shows `UNI` or `TON`. Other symbols are left as they are.
- When the name Wealthfolio has for a coin shares no word with the name AssetFeed answers with (for example "TON Token USD" against "Gram (prev. Toncoin)"), the row adds a note to check that it is the same coin. Names such as "Toncoin USD", "Bitcoin USD" or "USD Coin USD" raise no note.
- Any other coin is asked for by its ticker. If AssetFeed answers with a different identifier, the row says **not supported yet**. That means this add-on does not know the coin's name at AssetFeed, not that AssetFeed has no data for it, and the add-on does not guess.
- The same symbol can belong to different companies on different exchanges. When the company name AssetFeed returns shares no word with the name in Wealthfolio, the row says so; check it before relying on the numbers.
- Bonds, mutual funds, options, cash and other assets are not looked up.
- A holding Wealthfolio has not classified yet is looked up as a stock.

## Development

Requires Node.js 20.19+ or 22.12+ and [pnpm](https://pnpm.io).

```bash
pnpm install
pnpm test          # unit tests: calculations, response parsing, update rules
pnpm type-check
pnpm build         # dist/addon.js
pnpm bundle        # build + release/wealthfolio-assetfeed-addon-<version>.zip
pnpm dev:server    # Wealthfolio add-on dev server (see the Wealthfolio add-on docs)
```

The add-on is built from the Wealthfolio add-on scaffold (`@wealthfolio/addon-dev-tools`) against SDK 3.13.1.

## License

MIT
