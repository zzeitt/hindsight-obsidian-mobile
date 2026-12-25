# Hindsight Obsidian: Mobile and Tailscale

## Intent

Install the official plugin's fork on iOS and use the existing Hindsight bank through a private Tailscale HTTPS endpoint. Preserve desktop, headless CLI, note IDs, and this fork's SHA-256 sync indexes when upgrading without changing destinations. The fork uses plugin ID `hindsight-mobile`, so it can be installed alongside official `hindsight` without overwriting the official install; settings are not migrated between plugin IDs.

## Approaches

- **Selected: adapt the official plugin.** Keep the request transport, chat, sync and install format, use plugin ID `hindsight-mobile`, and add a Tailscale connection mode to the existing settings.
- A separate mobile plugin would duplicate sync and chat and would not reuse the existing settings and document identity.
- Leaving the desktop-only plugin unchanged and adding a proxy would solve network reachability but not mobile loading or the Node import.

## Design

- Set `isDesktopOnly` to `false`; use plugin ID `hindsight-mobile` and minimum Obsidian version `1.7.2`. Use portable SHA-256 with the same UTF-8 inputs and `sha256:` plus lowercase hex output. Keep the headless CLI on its existing Node version floor. The plugin bundle may externalize `obsidian`, but not Node or Electron modules.
- Existing settings default to **API URL** mode with unchanged behavior. **Tailscale** mode has its own HTTPS URL, bank, and optional API key. Keep credentials separate so changing modes does not forward a saved credential to the other endpoint. In Tailscale mode, require an explicit bank and an HTTPS URL without embedded credentials, query, or fragment. Accept a base path and do not assume a hostname or bank ID. Invalid or incomplete Tailscale settings do not fall back to the cloud.
- Never use a previous destination's sync index or pending edits against a new endpoint and bank. Preserve the current index across upgrade and same-destination rebuilds. Separate index state when the effective endpoint or bank changes.
- **Test connection** checks `/health`, then the selected bank through a read-only API call that does not request document contents. Report API reachability separately from bank authorization, missing bank and invalid API response. No connection test performs a write.
- Tailscale is configured outside Obsidian. Document use of the existing tailnet HTTPS URL, iPhone membership and grants, and private Tailscale Serve rather than public Funnel. Do not alter server listeners, network policy, or existing banks.

## Delivery and validation

Build `main.js`, `manifest.json`, and `styles.css` locally for manual iOS installation. Document installation and a read-only first smoke test. A BRAT release, verified live endpoint, and iPhone testing are not part of the local build and must not be reported as done without separate evidence.
