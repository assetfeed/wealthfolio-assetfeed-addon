import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AddonContext, AddonEnableFunction } from "@wealthfolio/addon-sdk";
import AssetFeedPage from "./pages/AssetFeedPage";
import "./styles.css";

// The host mounts the route component itself and gives it no context, so the context is
// captured here at enable time. The host owns the React root: this add-on never calls createRoot.
let addonCtx: AddonContext | undefined;

const AssetFeedRoute = () => (
  <QueryClientProvider client={addonCtx!.api.query.getClient() as QueryClient}>
    <AssetFeedPage ctx={addonCtx!} />
  </QueryClientProvider>
);

const enable: AddonEnableFunction = (ctx) => {
  addonCtx = ctx;

  // The id must match contributes.routes[].id in manifest.json.
  ctx.router.add({
    id: "assetfeed",
    path: "/addons/assetfeed",
    component: AssetFeedRoute,
  });

  ctx.onDisable(() => {
    addonCtx = undefined;
  });
};

export default enable;
