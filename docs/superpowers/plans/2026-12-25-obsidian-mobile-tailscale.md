# Hindsight Obsidian Mobile and Tailscale Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run the existing Hindsight Obsidian plugin on iOS and connect it to a user-specified private Tailscale HTTPS endpoint and bank.

**Architecture:** Keep the Obsidian transport, plugin identity and sync engine. Make the renderer bundle platform-independent, add a separate Tailscale connection profile, bind sync state to the active destination, and probe it without writing.

**Tech Stack:** TypeScript, Obsidian API, esbuild, Vitest, Tailscale Serve.

**Spec:** `docs/superpowers/specs/2026-12-25-obsidian-mobile-tailscale-design.md`

## Global Constraints

- Plugin ID `hindsight-mobile` (avoids overwriting the official `hindsight` plugin); minimum Obsidian version `1.7.2`; headless CLI Node floor `>=20.15`.
- Preserve `sha256:` plus lowercase hex for the same UTF-8 input and preserve existing document IDs.
- Keep existing direct API settings; no automatic cloud fallback for incomplete Tailscale settings.
- No public exposure, server configuration changes, remote bank writes, or publishing a release in this pass.

## Review Focus

- iOS WebView without `crypto.subtle`: ingest must still produce the same hash as the desktop. Task 1.
- Existing Unicode notes with a changed mtime: equal content must still skip a second retain. Task 1.
- Malformed private URL or missing bank: no client and no credential sent to the other profile. Task 2.
- Switching destinations during sync: old index and queued edits cannot be applied to the new bank. Task 2.
- Reverse proxy returns HTML 200, bank is missing, or bank authorization fails: never report a working bank. Task 2.

---

### Task 1: Build an iOS-loadable plugin

**Files:** `manifest.json`, `esbuild.config.mjs`, `src/sync.ts`, `src/sha256.ts`, `src/main.ts`, `tests/sync.spec.ts`.

**Interfaces:** No change to `SyncEngine` constructor, persisted `SyncIndex`, or CLI invocation. Keep `SyncEngine.hash(content: string): string` internal.

- [ ] Add `preserves an existing Unicode hash without platform crypto` in `tests/sync.spec.ts`. Use the existing fake vault and client; stub `globalThis.crypto` to `undefined` and restore it in `finally`. Ingest `# A\n你好 📱`; assert the index stores `sha256:606934e1dce0c2866693281efa6b5ecfc36031fbc11d562e8ef4e66587a4f520`. Change only mtime; assert `skipped` and one retain. Build the unmodified renderer and confirm its `require("node:crypto")` prevents a CommonJS load that provides only `obsidian`.
- [ ] Make the renderer externalize only `obsidian`. Implement portable SHA-256 with `TextEncoder` in `src/sha256.ts` rather than requiring Web Crypto in an unknown iOS WebView context. Set `isDesktopOnly: false` and plugin ID `hindsight-mobile`. Guard status-bar-only setup with `Platform.isDesktopApp`; leave chat and command access on mobile.
- [ ] Run `npm run lint`, `npm test` and `npm run build`. Load `main.js` in a Node VM using a stub `obsidian` module and a `require` that rejects anything else; assert the plugin default export is a constructor. Check the manifest has ID `hindsight-mobile`, the unchanged minimum version and `isDesktopOnly === false`. Run `node dist/cli.js --help` to check the CLI bundle.

### Task 2: Add the Tailscale profile and read-only bank probe

**Files:** `src/connection.ts`, `src/settings.ts`, `src/main.ts`, `src/client.ts`, `tests/connection.spec.ts`, `tests/client.spec.ts`, `README.md`.

**Interfaces:** `resolveConnection(settings: ConnectionSettings): { url: string; token: string; bankId: string } | null`; `ConnectionSettings` owns `connectionMode: "direct" | "tailscale"`, `apiUrl`, `apiKey`, `bankId`, `tailscaleUrl`, `tailscaleApiKey`, `tailscaleBankId`. `connectionKey(connection: Connection): string` serializes the normalized URL and bank ID without the key/token. `HindsightClient.checkConnection(bankId: string): Promise<"ok" | "unreachable" | "forbidden" | "missing-bank" | "invalid-response">`.

- [ ] Add resolver tests before introducing it: old defaults resolve to the direct URL and bank `obsidian`; ` https://host.example.ts.net/hindsight/ ` resolves without the trailing slash and with the explicit private bank/token; `http:`, embedded credentials, query, fragment, empty URL and blank bank in Tailscale mode resolve to `null`. Assert changes to only the API key do not change the destination key, but changing either URL or bank does. Run `npm test -- tests/connection.spec.ts`; expect failure because the module does not exist.
- [ ] Add client tests against the mocked transport: a healthy API and `{ items: [] }` return `ok`, with exactly two GET calls, `/health` and `/v1/default/banks/coding-agent%3A%3Aworkspace/documents?limit=0`, and no body. A rejected health request returns `unreachable` with one call; a bank HTTP 401/403 returns `forbidden`; an explicit bank-not-found 404 returns `missing-bank`; a proxy HTML 200 or generic 404 returns `invalid-response`. Run `npm test -- tests/client.spec.ts`; expect the new method to be missing.
- [ ] Implement the resolver and probe; reuse the existing HTTP transport and headers. Confirm the 404 detail against the upstream bank-existence check. Keep `health()` intact for existing callers. Wire a **Connection** dropdown and separate URL, bank and key fields for the selected profile. Use `resolveConnection()` for both sync and chat, and show the probe's distinct outcomes in **Test connection**. Do not echo keys or arbitrary response bodies in notices.
- [ ] Bind the plugin index to the current destination key. On first load, adopt legacy settings/index for the resolved direct profile. On a valid new destination discard the prior index instead of reusing it. An incomplete profile must not become an index owner. Clear queued file edits on destination changes and ignore a save callback from an index that no longer belongs to the active destination. Add a regression check that a stale index containing `gone.md` from bank A cannot issue a delete against bank B; changing only a key on bank A retains the same index.
- [ ] Add README steps for manual iOS installation under `.obsidian/plugins/hindsight-mobile/`, iPhone Tailscale setup, filling the private HTTPS base URL and explicit bank, and running **Test connection** before enabling sync. Warn that the plugin can write notes when sync is enabled and that existing coding-memory banks should be tested read-only first. Explain that `127.0.0.1` on iOS is the phone, Serve can proxy the loopback daemon, and Funnel is not needed.
- [ ] Run `npm run lint`, `npm test`, `npm run build`, and `git diff --check`. Confirm the local `main.js`, `manifest.json`, and `styles.css` are present. Commit to the fork's feature branch; do not merge into main or publish a release.
