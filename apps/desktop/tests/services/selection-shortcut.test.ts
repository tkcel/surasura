import { EventEmitter } from "node:events";
import { expect, it, vi } from "vitest";
import { ShortcutManager } from "../../src/main/managers/shortcut-manager";
import type { NativeBridge } from "../../src/services/platform/native-bridge-service";
import type { SettingsService } from "../../src/services/settings-service";

vi.mock("../../src/utils/platform", async importOriginal => ({
  ...await importOriginal<typeof import("../../src/utils/platform")>(), isWindows: () => false,
}));

// 古い設定に Push to Talk（Fn）が残っていても、使わないことを確かめる
async function setup(binding = ["Cmd", "Fn"], disabled = false) {
  const settings = {
    getShortcuts: async () => ({ pushToTalk: ["Fn"], toggleRecording: ["Fn"], selectionEdit: binding }),
    getShortcutsDisabled: async () => ({ selectionEdit: disabled }),
  };
  const bridge = Object.assign(new EventEmitter(), { setShortcuts: vi.fn() });
  const manager = new ShortcutManager(settings as unknown as SettingsService);
  await manager.initialize(bridge as unknown as NativeBridge);
  const events: string[] = [];
  manager.on("selection-edit-triggered", () => events.push("edit toggle"));
  manager.on("ptt-state-changed", down => events.push(down ? "ptt start" : "ptt stop"));
  const flags = (fn: boolean, cmd: boolean, shift = false) =>
    bridge.emit("helperEvent", { type: "flagsChanged", payload: { fnKeyPressed: fn, metaKey: cmd, shiftKey: shift } });
  manager.on("toggle-recording-triggered", () => events.push("toggle"));
  const space = (down: boolean) => bridge.emit("helperEvent", {
    type: down ? "keyDown" : "keyUp", payload: { key: "Space" },
  });
  expect(bridge.setShortcuts.mock.calls[0][0].pushToTalk).toEqual([]);
  return { flags, events, manager, space, bridge };
}

it.each([true, false])("編集キーの解放順にかかわらず通常入力を再開しない (%s)", async cmdFirst => {
  const { flags, events } = await setup();
  flags(false, true);
  flags(true, true);
  flags(true, true);
  flags(cmdFirst, !cmdFirst);
  flags(false, false);
  flags(true, false);
  expect(events).toEqual(["edit toggle"]);
});

it("Fnを先に押した場合も編集だけを開始する", async () => {
  const { flags, events } = await setup();
  flags(true, false);
  flags(true, true);
  flags(true, false);
  flags(false, false);
  expect(events).toEqual(["edit toggle"]);
});

it("割り当てたキーだけに反応し、変更操作中と無効時は発火しない", async () => {
  const { flags, events, manager } = await setup(["Cmd", "Shift"]);
  manager.setIsRecordingShortcut(true);
  flags(false, true, true);
  manager.setIsRecordingShortcut(false);
  flags(false, true);
  flags(false, false);
  expect(events).toEqual([]);
  flags(false, true, true);
  flags(false, false);
  expect(events).toEqual(["edit toggle"]);
  const off = await setup(["Cmd", "Shift"], true);
  off.flags(false, true, true);
  expect(off.events).toEqual([]);
});

it("Fnの短押しを1回ずつ認識し、他のキーとの併用やリピートでは発火しない", async () => {
  const { flags, events, space } = await setup();
  flags(true, false);
  flags(true, false);
  expect(events).toEqual([]);
  flags(false, false);
  flags(true, false);
  space(true);
  space(false);
  flags(false, false);
  expect(events).toEqual(["toggle"]);
  flags(true, false);
  flags(false, false);
  expect(events).toEqual(["toggle", "toggle"]);
});
