import { describe, expect, it, vi } from "vitest";
import { microphoneMenuItems } from "../../src/main/managers/tray-microphones";

const mics = { devices: ["MacBook Proのマイク", "AirPods Pro"], defaultName: "MacBook Proのマイク" };
const view = (items: ReturnType<typeof microphoneMenuItems>) =>
  items.filter((i) => i.type === "radio").map((i) => `${i.checked ? "●" : "○"} ${i.label}`);

describe("メニューバーのマイク選択", () => {
  it("一覧が届くまでは「確認中」だけを出す", () => {
    expect(microphoneMenuItems(null, undefined, vi.fn())).toEqual([
      { label: "マイクを確認中…", enabled: false },
    ]);
  });

  it("未設定ならシステムの既定に印が付く", () => {
    expect(view(microphoneMenuItems(mics, undefined, vi.fn()))).toEqual([
      "● システムの既定（MacBook Proのマイク）",
      "○ MacBook Proのマイク",
      "○ AirPods Pro",
    ]);
  });

  it("選んだマイクに印が付く。既定と同じ名前でも、既定の行には付けない", () => {
    expect(view(microphoneMenuItems(mics, "MacBook Proのマイク", vi.fn()))).toEqual([
      "○ システムの既定（MacBook Proのマイク）",
      "● MacBook Proのマイク",
      "○ AirPods Pro",
    ]);
  });

  it("選ぶとその名前を、システムの既定を選ぶと null を渡す", () => {
    const onSelect = vi.fn();
    const items = microphoneMenuItems(mics, undefined, onSelect);
    (items[2].click as () => void)();
    (items[0].click as () => void)();
    expect(onSelect.mock.calls).toEqual([["AirPods Pro"], [null]]);
  });

  it("選んだマイクが外れているときは、未接続として残し、選択は消さない", () => {
    const items = microphoneMenuItems(mics, "外付けマイク", vi.fn());
    expect(view(items)).toEqual([
      "○ システムの既定（MacBook Proのマイク）",
      "○ MacBook Proのマイク",
      "○ AirPods Pro",
      "● 外付けマイク（未接続。つなぐまでシステムの既定を使います）",
    ]);
    expect(items[3].enabled).toBe(false);
  });

  it("マイクが1つもないときは、その旨を出す", () => {
    const items = microphoneMenuItems({ devices: [], defaultName: "" }, undefined, vi.fn());
    expect(items.map((i) => i.label ?? i.type)).toEqual(["システムの既定", "separator", "マイクが見つかりません"]);
  });
});
