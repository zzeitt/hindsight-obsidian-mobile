import { describe, expect, it, vi } from "vitest";
import type { App } from "obsidian";
import HindsightPlugin from "../src/main";
import { HindsightSettingTab } from "../src/settings";

const { controls } = vi.hoisted(() => ({
  controls: new Map<string, (value: string) => unknown>(),
}));
vi.mock("obsidian", async (importOriginal) => {
  const actual = await importOriginal<typeof import("obsidian")>();
  class Setting {
    private name = "";
    setName(name: string) { this.name = name; return this; }
    setDesc() { return this; }
    private add(render: (control: unknown) => unknown) {
      const control = {
        inputEl: {},
        setValue: () => control,
        setPlaceholder: () => control,
        addOptions: () => control,
        setButtonText: () => control,
        setCta: () => control,
        onChange: (fn: (value: string) => unknown) => { controls.set(this.name, fn); return control; },
        onClick: (fn: (value: string) => unknown) => { controls.set(this.name, fn); return control; },
      };
      render(control);
      return this;
    }
    addDropdown = this.add;
    addText = this.add;
    addToggle = this.add;
    addButton = this.add;
  }
  return { ...actual, Setting, PluginSettingTab: class { containerEl = { empty() {} }; } };
});

function setup() {
  const app = { vault: { getName: () => "Test vault" }, workspace: { getLeavesOfType: () => [] } } as unknown as App;
  const plugin = Object.assign(Object.create(HindsightPlugin.prototype) as HindsightPlugin, new (HindsightPlugin as unknown as new () => HindsightPlugin)(), { app, saveData: vi.fn() });
  return { app, plugin };
}

describe("live connection settings", () => {
  it("applies the entire connection profile only when explicitly saved", async () => {
    const { app, plugin } = setup();
    await plugin.saveSettings();
    const tab = new HindsightSettingTab(app, plugin);
    tab.display();
    const original = plugin.getClient();
    await controls.get("Connection")!("tailscale");
    await controls.get("Tailscale HTTPS URL")!("https://host.example");
    await controls.get("Tailscale bank name")!("co");
    expect(plugin.getClient()).toBe(original);
    expect(plugin.getBankId()).toBe("obsidian");
    await controls.get("Tailscale bank name")!("coding");
    await controls.get("Apply connection")!("");
    expect(plugin.getBankId()).toBe("coding");
    expect(plugin.getClient()).not.toBe(original);
  });

  it("does not stamp the new destination when a previous sync completes", async () => {
    const { plugin } = setup();
    await plugin.saveSettings();
    let finish!: () => void;
    const running = plugin["withSync"](() => new Promise<void>((resolve) => { finish = resolve; }));
    plugin.settings.bankId = "different";
    await plugin.saveSettings();
    finish();
    await running;
    expect(plugin.getSyncStatus().lastSyncAt).toBeNull();
  });
});
