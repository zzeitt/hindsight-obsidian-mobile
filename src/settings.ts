import { type App, Notice, PluginSettingTab, Setting } from "obsidian";
import type { ConnectionMode } from "./connection";
import type HindsightPlugin from "./main";
import type { Budget, ObservationScopes, TimestampSource } from "./types";

export interface HindsightSettings {
  connectionMode: ConnectionMode;
  apiUrl: string;
  apiKey: string;
  /** Blank → the shared default bank `obsidian` (all vaults, separated by vault: tags). */
  bankId: string;
  tailscaleUrl: string;
  tailscaleApiKey: string;
  /** Tailscale requires an explicit bank; never falls back to the direct profile. */
  tailscaleBankId: string;
  includeFolders: string[];
  excludeFolders: string[];
  /** Notes whose frontmatter `tags` hold any of these never reach the bank. */
  excludeTags: string[];
  /** Default retain strategy name; blank = the bank's default. */
  retainStrategy: string;
  syncOnEdit: boolean;
  defaultBudget: Budget;
  /** DESIGN.md §0.5: OFF by default — keeps Hindsight from becoming a 2nd source of truth. */
  rememberConversations: boolean;
  prefixDocId: boolean;
  /** Omitted to preserve the Hindsight server's default observation scope. */
  observationScopes?: ObservationScopes;
  /** Which time a note's facts are dated with (`created` keeps the old behaviour). */
  timestampFrom: TimestampSource;
  /** Log reflect requests/responses to the console (open devtools to view). */
  debugLogging: boolean;
  /** Chat disclosure open/closed state — remembered across sessions (last value wins). */
  notesExpanded: boolean;
  reasoningExpanded: boolean;
}

export const DEFAULT_SETTINGS: HindsightSettings = {
  connectionMode: "direct",
  apiUrl: "https://api.hindsight.vectorize.io",
  apiKey: "",
  bankId: "",
  tailscaleUrl: "",
  tailscaleApiKey: "",
  tailscaleBankId: "",
  includeFolders: [],
  excludeFolders: [],
  excludeTags: [],
  retainStrategy: "",
  syncOnEdit: true,
  defaultBudget: "low",
  rememberConversations: false,
  // On by default: all vaults share one bank, so document ids must be vault-prefixed
  // to avoid cross-vault collisions (e.g. two vaults both having Notes/todo.md).
  prefixDocId: true,
  timestampFrom: "created",
  debugLogging: false,
  // Notes default to collapsed (the panel was previously always-open and noisy);
  // thereafter both disclosures remember the user's last open/closed choice.
  notesExpanded: false,
  reasoningExpanded: false,
};

function parseList(value: string): string[] {
  return value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export class HindsightSettingTab extends PluginSettingTab {
  private connectionDraft?: Pick<HindsightSettings,
    "connectionMode" | "apiUrl" | "apiKey" | "bankId" | "tailscaleUrl" | "tailscaleApiKey" | "tailscaleBankId">;

  hide(): void {
    this.connectionDraft = undefined;
  }

  constructor(
    app: App,
    private readonly plugin: HindsightPlugin
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    const draft = this.connectionDraft ??= {
      connectionMode: this.plugin.settings.connectionMode,
      apiUrl: this.plugin.settings.apiUrl,
      apiKey: this.plugin.settings.apiKey,
      bankId: this.plugin.settings.bankId,
      tailscaleUrl: this.plugin.settings.tailscaleUrl,
      tailscaleApiKey: this.plugin.settings.tailscaleApiKey,
      tailscaleBankId: this.plugin.settings.tailscaleBankId,
    };

    new Setting(containerEl)
      .setName("Connection")
      .setDesc(
        "Direct API URL or a private Tailscale HTTPS endpoint. Tailscale membership is configured outside Obsidian."
      )
      .addDropdown((d) =>
        d
          .addOptions({ direct: "API URL (direct)", tailscale: "Tailscale (HTTPS)" })
          .setValue(draft.connectionMode ?? "direct")
          .onChange((v) => {
            draft.connectionMode = v as ConnectionMode;
            this.display();
          })
      );

    const tailscale = draft.connectionMode === "tailscale";
    const url = tailscale ? "tailscaleUrl" : "apiUrl";
    const token = tailscale ? "tailscaleApiKey" : "apiKey";
    const bank = tailscale ? "tailscaleBankId" : "bankId";

    new Setting(containerEl)
      .setName(tailscale ? "Tailscale HTTPS URL" : "API URL")
      .setDesc(tailscale
        ? "Private HTTPS base URL on your tailnet. Do not use 127.0.0.1 on iPhone."
        : "Hindsight Cloud default; use http://localhost:8888 for self-hosted.")
      .addText((t) => t
        .setPlaceholder(tailscale ? "https://your-machine.your-tailnet.ts.net" : DEFAULT_SETTINGS.apiUrl)
        .setValue(draft[url])
        .onChange((v) => { draft[url] = v.trim(); }));

    new Setting(containerEl)
      .setName(tailscale ? "Tailscale API key" : "API key")
      .setDesc(tailscale
        ? "Optional. Stored separately from the direct API key in this vault's plugin config."
        : "Hindsight Cloud API key. Stored in this vault's plugin config.")
      .addText((t) => {
        t.inputEl.type = "password";
        t.setValue(draft[token]).onChange((v) => { draft[token] = v.trim(); });
      });

    new Setting(containerEl)
      .setName(tailscale ? "Tailscale bank name" : "Bank name")
      .setDesc(tailscale
        ? "Required. Must exist on the Tailscale endpoint before syncing. There is no default fallback."
        : "Default: obsidian. Vaults are kept separate by a vault: tag.")
      .addText((t) => t
        .setPlaceholder(tailscale ? "coding-agent::workspace" : "obsidian")
        .setValue(draft[bank])
        .onChange((v) => { draft[bank] = v.trim(); }));

    new Setting(containerEl)
      .setName("Apply connection")
      .setDesc("Save the selected mode, URL, key and bank together before testing or syncing.")
      .addButton((b) => b.setButtonText("Apply").onClick(async () => {
        Object.assign(this.plugin.settings, draft);
        await this.plugin.saveSettings();
        new Notice("Hindsight: connection settings applied.");
      }));

    new Setting(containerEl)
      .setName("Include folders")
      .setDesc("Comma-separated. Blank = whole vault.")
      .addText((t) =>
        t.setValue(this.plugin.settings.includeFolders.join(", ")).onChange(async (v) => {
          this.plugin.settings.includeFolders = parseList(v);
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Exclude folders")
      .setDesc("Comma-separated folders to skip.")
      .addText((t) =>
        t.setValue(this.plugin.settings.excludeFolders.join(", ")).onChange(async (v) => {
          this.plugin.settings.excludeFolders = parseList(v);
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Exclude tags")
      .setDesc(
        "Comma-separated frontmatter tags (e.g. private). Notes with any of them are never synced, and are removed from the bank if already synced."
      )
      .addText((t) =>
        t.setValue(this.plugin.settings.excludeTags.join(", ")).onChange(async (v) => {
          this.plugin.settings.excludeTags = parseList(v);
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Retain strategy")
      .setDesc(
        "Name of a retain strategy on the bank, used for every note. A note can pick its own with frontmatter hindsight_retain_strategy. Blank = the bank's default. Applies to notes synced from now on."
      )
      .addText((t) =>
        t.setValue(this.plugin.settings.retainStrategy).onChange(async (v) => {
          this.plugin.settings.retainStrategy = v.trim();
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Sync on edit")
      .setDesc("Re-ingest notes automatically as you edit. Off = manual 'Sync vault now' only.")
      .addToggle((t) =>
        t.setValue(this.plugin.settings.syncOnEdit).onChange(async (v) => {
          this.plugin.settings.syncOnEdit = v;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Observation consolidation")
      .setDesc(
        "How observations are grouped for newly ingested content. Source tags remain available for filtering and provenance. Changing this does not rescope existing memories."
      )
      .addDropdown((d) =>
        d
          .addOptions({
            "": "Server default",
            combined: "Combined tags",
            shared: "Shared",
            per_tag: "Per tag",
            all_combinations: "All tag combinations",
          })
          .setValue(this.plugin.settings.observationScopes ?? "")
          .onChange(async (v) => {
            this.plugin.settings.observationScopes = v ? (v as ObservationScopes) : undefined;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Date facts by")
      .setDesc(
        "Creation time suits journals. Last-edit time suits notes you keep editing, so new text isn't dated to the day the note was created. Applies to notes synced from now on."
      )
      .addDropdown((d) =>
        d
          .addOptions({ created: "Creation time", updated: "Last-edit time" })
          .setValue(this.plugin.settings.timestampFrom)
          .onChange(async (v) => {
            this.plugin.settings.timestampFrom = v as TimestampSource;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Default chat depth")
      .setDesc("Reflect budget for chat answers.")
      .addDropdown((d) =>
        d
          .addOptions({ low: "Low (fast)", mid: "Medium", high: "High (thorough)" })
          .setValue(this.plugin.settings.defaultBudget)
          .onChange(async (v) => {
            this.plugin.settings.defaultBudget = v as Budget;
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Remember conversations")
      .setDesc(
        "Off by default. When on, chat turns are stored in Hindsight — this creates memory that does NOT live in your vault."
      )
      .addToggle((t) =>
        t.setValue(this.plugin.settings.rememberConversations).onChange(async (v) => {
          this.plugin.settings.rememberConversations = v;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Prefix document IDs with vault name")
      .setDesc(
        "On by default — required so vaults sharing a bank don't collide. Only turn off for a single-vault setup."
      )
      .addToggle((t) =>
        t.setValue(this.plugin.settings.prefixDocId).onChange(async (v) => {
          this.plugin.settings.prefixDocId = v;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Debug logging")
      .setDesc(
        "Log each chat reflect request (incl. scope filter) and the citation sources to the console. Open devtools with Cmd+Opt+I to view."
      )
      .addToggle((t) =>
        t.setValue(this.plugin.settings.debugLogging).onChange(async (v) => {
          this.plugin.settings.debugLogging = v;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl).setName("Test connection").addButton((b) =>
      b.setButtonText("Test").onClick(async () => {
        const client = this.plugin.getClient();
        if (!client) {
          new Notice("Hindsight: configure a valid connection first.");
          return;
        }
        const result = await client.checkConnection(this.plugin.getBankId());
        const messages = {
          ok: "Hindsight: connected; bank is accessible ✓",
          unreachable: "Hindsight: API unreachable. Check the URL and network/Tailscale connection.",
          forbidden: "Hindsight: API reachable; bank access denied. Check the API key.",
          "missing-bank": "Hindsight: API reachable; bank not found.",
          "invalid-response": "Hindsight: API reachable; unexpected response from bank check.",
        };
        new Notice(messages[result]);
      })
    );
  }
}
