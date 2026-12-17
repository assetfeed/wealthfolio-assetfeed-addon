import type { ReactNode } from "react";
import { Badge, Card, CardContent } from "@wealthfolio/ui";
import { hasKnownSlug } from "../lib/coins";
import { formatDay, formatDayRange } from "../lib/dates";
import { namesLookDifferent, tickerKey } from "../lib/tickers";
import type { CacheState, SentimentReading, TickerRef } from "../lib/types";

export type SentimentView =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "unmatched"; kind: "not_listed" | "unsupported" }
  | { state: "done"; reading: Pick<SentimentReading, "value" | "date"> };

interface Props {
  title: string;
  description: string;
  empty: string;
  tickers: TickerRef[];
  cache: CacheState;
  expanded: string | null;
  sentiment: Record<string, SentimentView>;
  onToggle(ref: TickerRef): void;
  onRemove?(ref: TickerRef): void;
  footer?: ReactNode;
}

const CLASS_LABEL = { stock: "Stock", etf: "ETF", crypto: "Crypto" } as const;

function posts(n: number): string {
  return `${Number.isInteger(n) ? n : n.toFixed(1)} ${n === 1 ? "post" : "posts"}`;
}

function usual(avg: number): string {
  return avg >= 10 ? String(Math.round(avg)) : avg.toFixed(1);
}

export function TickerSection({ title, description, empty, tickers, cache, expanded, sentiment, onToggle, onRemove, footer }: Props) {
  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {tickers.length === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ul className="divide-y rounded-md border" role="list">
            {tickers.map((ref) => {
              const key = tickerKey(ref);
              const entry = cache.entries[key];
              const open = expanded === key;
              return (
                <li key={key}>
                  <div className="flex items-stretch">
                    <button
                      type="button"
                      onClick={() => onToggle(ref)}
                      aria-expanded={open}
                      className="af-row min-w-0 flex-1 text-sm"
                    >
                      <span className="min-w-0">
                        <span className="font-medium">{ref.identifier}</span>
                        <span className="af-tag text-muted-foreground">{CLASS_LABEL[ref.assetClass]}</span>
                        {(entry?.outcome.status === "ok" ? entry.outcome.name : ref.name) && (
                          <span className="af-ellipsis text-xs text-muted-foreground">
                            {entry?.outcome.status === "ok" ? entry.outcome.name ?? ref.name : ref.name}
                          </span>
                        )}
                        {entry?.outcome.status === "ok" && entry.outcome.name && ref.name && !hasKnownSlug(ref) && namesLookDifferent(ref.name, entry.outcome.name) && (
                          <span className="block text-xs text-amber-600 dark:text-amber-500">
                            Matched by ticker. Wealthfolio calls it “{ref.name}”: check it is the same company.
                          </span>
                        )}
                      </span>
                      <Cells entry={entry} />
                      <span aria-hidden className="text-muted-foreground">{open ? "▴" : "▾"}</span>
                    </button>
                    {onRemove && (
                      <button
                        type="button"
                        onClick={() => onRemove(ref)}
                        aria-label={`Remove ${ref.identifier} from the list`}
                        className="px-3 text-muted-foreground hover:text-foreground"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  {open && (
                    <SentimentPanel
                      view={sentiment[key]}
                      unmatched={entry?.outcome.status === "not_listed" || entry?.outcome.status === "unsupported" ? entry.outcome.status : undefined}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {footer}
      </CardContent>
    </Card>
  );
}

function Cells({ entry }: { entry: CacheState["entries"][string] | undefined }) {
  if (!entry) {
    return (
      <>
        <span className="af-cell-extra text-muted-foreground">Not updated yet</span>
        <span className="af-cell-extra" />
      </>
    );
  }
  const { outcome } = entry;
  if (outcome.status === "unsupported") {
    return (
      <>
        <span className="af-cell-extra text-muted-foreground">not supported yet</span>
        <span className="af-cell-extra text-xs text-muted-foreground">This add-on does not support this coin yet</span>
      </>
    );
  }
  if (outcome.status === "not_listed") {
    return (
      <>
        <span className="af-cell-extra text-muted-foreground">not listed</span>
        <span className="af-cell-extra text-xs text-muted-foreground">AssetFeed does not list this ticker</span>
      </>
    );
  }
  if (outcome.status === "no_data") {
    return (
      <>
        <span className="af-cell-extra text-muted-foreground">no data</span>
        <span className="af-cell-extra text-xs text-muted-foreground">{outcome.message}</span>
      </>
    );
  }
  const { stats } = outcome;
  return (
    <>
      <span className="af-cell-extra">
        <span className="font-medium tabular-nums">{posts(stats.lastValue)}</span>
        <span className="block text-xs text-muted-foreground">on {formatDay(stats.lastDate)}</span>
      </span>
      <span className="af-cell-extra">
        {stats.baselineAvg === null ? (
          <span className="text-xs text-muted-foreground">No earlier days to compare with</span>
        ) : (
          <span className="block text-xs text-muted-foreground">
            usually <span className="font-medium tabular-nums text-foreground">{usual(stats.baselineAvg)}</span> a day
            <span className="block">
              avg of {stats.baselineDays} {stats.baselineDays === 1 ? "day" : "days"}, {formatDayRange(stats.baselineFrom!, stats.baselineTo!)}
            </span>
          </span>
        )}
        {stats.elevated && (
          <Badge variant="warning-subtle" className="mt-1" title="At least twice the usual number of posts, and at least 20 posts">
            Discussed more than usual
          </Badge>
        )}
      </span>
    </>
  );
}

function SentimentPanel({ view, unmatched }: { view: SentimentView | undefined; unmatched: "not_listed" | "unsupported" | undefined }) {
  const kind = unmatched ?? (view?.state === "unmatched" ? view.kind : undefined);
  return (
    <div className="border-t bg-muted/30 px-3 py-3 text-sm" aria-live="polite">
      {kind === "unsupported" ? (
        <p className="text-muted-foreground">This add-on does not support this coin yet, so there is no sentiment to show.</p>
      ) : kind === "not_listed" ? (
        <p className="text-muted-foreground">Not listed at AssetFeed, so there is no sentiment to show.</p>
      ) : !view || view.state === "loading" ? (
        <p className="text-muted-foreground">Loading sentiment…</p>
      ) : view.state === "unmatched" ? null : view.state === "error" ? (
        <p className="text-destructive">{view.message}</p>
      ) : view.reading.value === null ? (
        <p className="text-muted-foreground">Not enough posts in the latest days to tell the sentiment.</p>
      ) : (
        <div className="space-y-1.5">
          <p>
            Sentiment <span className="text-base font-semibold tabular-nums">{Math.round(view.reading.value)}</span>
            <span className="text-muted-foreground"> / 100</span>
            {view.reading.date && <span className="text-muted-foreground"> · as of {formatDay(view.reading.date)}</span>}
          </p>
          <div
            className="af-meter"
            role="img"
            aria-label={`Sentiment ${Math.round(view.reading.value)} out of 100`}
          >
            <span className="af-meter-mark" style={{ left: `${Math.min(100, Math.max(0, view.reading.value))}%` }} />
          </div>
          <p className="text-xs text-muted-foreground">0 = very bearish, 100 = very bullish. Loaded when you opened this row.</p>
        </div>
      )}
    </div>
  );
}
