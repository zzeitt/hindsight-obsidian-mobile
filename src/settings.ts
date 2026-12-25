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
  constructor(
    app: App,
    private readonly plugin: HindsightPlugin
  ) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Connection")
      .setDesc(
        "Direct API URL or a private Tailscale HTTPS endpoint. Tailscale membership is configured outside Obsidian."
      )
      .addDropdown((d) =>
        d
          .addOptions({ direct: "API URL (direct)", tailscale: "Tailscale (HTTPS)" })
          .setValue(this.plugin.settings.connectionMode ?? "direct")
          .onChange(async (v) => {
            this.plugin.settings.connectionMode = v as ConnectionMode;
            await this.plugin.saveSettings();
            this.display();
          })
      );

    if ((this.plugin.settings.connectionMode ?? "direct") === "tailscale") {
      new Setting(containerEl)
        .setName("Tailscale HTTPS URL")
        .setDesc(
          "Private HTTPS base URL on your tailnet, e.g. https://your-machine.your-tailnet.ts.net or a Serve path. Do not use 127.0.0.1 on iPhone."
        )
        .addText((t) =>
          t
            .setPlaceholder("https://your-machine.your-tailnet.ts.net")
            .setValue(this.plugin.settings.tailscaleUrl)
            .onChange(async (v) => {
              this.plugin.settings.tailscaleUrl = v.trim();
              await this.plugin.saveSettings();
            })
        );

      new Setting(containerEl)
        .setName("Tailscale API key")
        .setDesc("Optional. Stored separately from the direct API key in this vault's plugin config.")
        .addText((t) => {
          t.setValue(this.plugin.settings.tailscaleApiKey).onChange(async (v) => {
            this.plugin.settings.tailscaleApiKey = v.trim();
            await this.plugin.saveSettings();
          });
          t.inputEl.type = "password";
        });

      new Setting(containerEl)
        .setName("Tailscale bank name")
        .setDesc("Required. Must exist on the Tailscale endpoint before syncing. There is no default fallback.")
        .addText((t) =>
          t
            .setPlaceholder("coding-agent::workspace")
            .setValue(this.plugin.settings.tailscaleBankId)
            .onChange(async (v) => {
              this.plugin.settings.tailscaleBankId = v.trim();
              await this.plugin.saveSettings();
            })
        );
    } else {
      new Setting(containerEl)
        .setName("API URL")
        .setDesc("Hindsight Cloud default; use http://localhost:8888 for self-hosted.")
        .addText((t) =>
          t
            .setPlaceholder("https://api.hindsight.vectorize.io")
            .setValue(this.plugin.settings.apiUrl)
            .onChange(async (v) => {
              this.plugin.settings.apiUrl = v.trim();
              await this.plugin.saveSettings();
            })
        );

      new Setting(containerEl)
        .setName("API key")
        .setDesc("Hindsight Cloud API key. Stored in this vault's plugin config.")
        .addText((t) => {
          t.setValue(this.plugin.settings.apiKey).onChange(async (v) => {
            this.plugin.settings.apiKey = v.trim();
            await this.plugin.saveSettings();
          });
          t.inputEl.type = "password";
        });

      new Setting(containerEl)
        .setName("Bank name")
        .setDesc(
          "Shared across all your vaults (default: obsidian). Vaults are kept separate by a vault: tag, so use the same bank in each vault."
        )
        .addText((t) =>
          t
            .setPlaceholder(this.plugin.getBankId())
            .setValue(this.plugin.settings.bankId)
            .onChange(async (v) => {
              this.plugin.settings.bankId = v.trim();
              await this.plugin.saveSettings();
            })
        );
    }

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
