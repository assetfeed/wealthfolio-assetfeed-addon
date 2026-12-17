import { useState } from "react";
import { Button, Input } from "@wealthfolio/ui";
import { ASSET_CLASSES, type AssetClass } from "../lib/types";

const LABEL: Record<AssetClass, string> = { stock: "Stock", etf: "ETF", crypto: "Crypto" };

export function WatchForm({ onAdd }: { onAdd(assetClass: AssetClass, raw: string): string | null }) {
  const [assetClass, setAssetClass] = useState<AssetClass>("stock");
  const [raw, setRaw] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Not a <form>: the add-on sandbox does not allow form submission, so Enter is handled by hand.
  const submit = () => {
    if (raw.trim().length === 0) return;
    const problem = onAdd(assetClass, raw);
    setError(problem);
    if (!problem) setRaw("");
  };

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={assetClass}
          onChange={(e) => setAssetClass(e.target.value as AssetClass)}
          aria-label="Type"
          className="h-9 rounded-md border bg-background px-2 text-sm"
        >
          {ASSET_CLASSES.map((c) => (
            <option key={c} value={c}>{LABEL[c]}</option>
          ))}
        </select>
        <Input
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          placeholder={assetClass === "crypto" ? "Ticker, e.g. BTC" : "Ticker, e.g. NVDA"}
          aria-label="Ticker"
          autoComplete="off"
          spellCheck={false}
          className="w-44"
        />
        <Button type="button" variant="outline" onClick={submit} disabled={raw.trim().length === 0}>
          Add
        </Button>
      </div>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    </div>
  );
}
