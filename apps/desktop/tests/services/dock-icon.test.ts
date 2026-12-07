import { describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({ app: {}, nativeImage: {}, nativeTheme: {} }));
vi.mock("../../src/main/logger", () => ({ logger: { main: { info: vi.fn(), warn: vi.fn() } } }));

import { dockIconIsDark, dockIconName } from "../../src/main/managers/dock-icon";

describe("Dock のアイコン", () => {
  it("アプリのテーマがダークなら、システムがライトでも暗いアイコンにする", () => {
    expect(dockIconIsDark("dark", false)).toBe(true);
  });
  it("アプリのテーマがライトなら、システムがダークでも明るいアイコンにする", () => {
    expect(dockIconIsDark("light", true)).toBe(false);
  });
  it("「システムに合わせる」と未設定は、システムの外観に従う", () => {
    expect(dockIconIsDark("system", true)).toBe(true);
    expect(dockIconIsDark("system", false)).toBe(false);
    expect(dockIconIsDark(undefined, true)).toBe(true);
  });
  it("外観ごとの画像を選ぶ", () => {
    expect(dockIconName(true)).toBe("icon-dark-1024x1024.png");
    expect(dockIconName(false)).toBe("icon-1024x1024.png");
  });
});
