import { useState } from "react";
import type { AddonContext } from "@wealthfolio/addon-sdk";

/** The page that `Data: AssetFeed` opens. The API host redirects it to the AssetFeed site. */
export const ASSETFEED_URL = "https://api.assetfeed.com/";

/**
 * Newer Wealthfolio releases open links only through the host, which asks the user to confirm;
 * older ones have no such method. Where it exists the click goes through it, otherwise the
 * browser's own link behaviour (target=_blank) is left alone.
 */
export function DataCredit({ ctx, className = "" }: { ctx: AddonContext; className?: string }) {
  // When the host cannot open the page (older Wealthfolio, or the user declined), show the address to copy.
  const [showAddress, setShowAddress] = useState(false);
  const open = (event: { preventDefault(): void }) => {
    event.preventDefault();
    const navigation = ctx.api.navigation as unknown as { openExternal(url: string): Promise<void> };
    Promise.resolve()
      .then(() => navigation.openExternal(ASSETFEED_URL))
      .catch((error: unknown) => {
        setShowAddress(true);
        ctx.api.logger.warn(`Could not open AssetFeed: ${error instanceof Error ? error.message : String(error)}`);
      });
  };
  return (
    <span className={`text-xs text-muted-foreground ${className}`}>
      Data:{" "}
      <a
        href={ASSETFEED_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={open}
        className="font-medium underline underline-offset-2 hover:text-foreground"
      >
        AssetFeed
      </a>
      {showAddress && <span> (open assetfeed.com in your browser)</span>}
    </span>
  );
}
