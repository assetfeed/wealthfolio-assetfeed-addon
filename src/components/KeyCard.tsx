import { useState } from "react";
import { Button, Card, CardContent, Input } from "@wealthfolio/ui";

interface Props {
  saved: boolean;
  busy: boolean;
  error: string | null;
  onSave(key: string): Promise<boolean>;
  onRemove(): Promise<void>;
}

/** Where to get a key. Shown as text: the sandbox only opens hosts the add-on declared. */
export const KEYS_PAGE = "assetfeed.com/api-keys";

export function KeyCard({ saved, busy, error, onSave, onRemove }: Props) {
  const [value, setValue] = useState("");
  const [replacing, setReplacing] = useState(false);
  const showForm = !saved || replacing;

  // Not a <form>: the add-on sandbox does not allow form submission, so Enter is handled by hand.
  const submit = async () => {
    if (value.trim().length === 0 || busy) return;
    if (await onSave(value)) {
      setValue("");
      setReplacing(false);
    }
  };

  if (!showForm) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        <span>AssetFeed API key saved in your system keychain.</span>
        <Button variant="outline" size="sm" onClick={() => setReplacing(true)} disabled={busy}>
          Replace key
        </Button>
        <Button variant="ghost" size="sm" onClick={() => void onRemove()} disabled={busy}>
          Remove key
        </Button>
      </div>
    );
  }

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div>
          <h2 className="text-base font-semibold">{saved ? "Replace your AssetFeed API key" : "Add your AssetFeed API key"}</h2>
          <p className="text-sm text-muted-foreground">
            Get your own key at <span className="font-medium text-foreground">{KEYS_PAGE}</span> (copy the address into your browser). The key is stored
            in your system keychain and is only attached to requests to api.assetfeed.com.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="Paste your API key"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submit();
            }}
            className="max-w-md flex-1"
            aria-label="AssetFeed API key"
          />
          <Button type="button" onClick={() => void submit()} disabled={busy || value.trim().length === 0}>
            Save key
          </Button>
          {saved && (
            <Button type="button" variant="ghost" onClick={() => { setReplacing(false); setValue(""); }}>
              Cancel
            </Button>
          )}
        </div>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      </CardContent>
    </Card>
  );
}
