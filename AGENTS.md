<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- Keep microphone session lifecycle in the shared speech hook, confirm capture with onstart, and ignore replaced-session callbacks so all recording entry points handle browser timeouts and permissions consistently.
- Run local transcription in a browser-only worker and capture PCM through the shared speech hook; session tokens discard cancelled results and stopping must finish transcription before organizing.
- Cache downloaded speech models with the browser Cache API and published static app files with a service worker; never cache server-function or API responses.
- Keep versioned speech runtime loaders and binary asset pointers in public/wasm; load the binary's durable asset URL only in the browser worker, never import WASM into source, and cache both runtime URLs for offline use without oversized Git files.
- Generate the offline worker through vite-plugin-pwa in dist/client and register only through the guarded wrapper; exclude preview hosts, iframes, OAuth and RPC traffic, and seed the Workbox navigation cache for first offline reopening.
