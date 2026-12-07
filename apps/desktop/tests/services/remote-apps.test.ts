import { describe, expect, it } from "vitest";
import type { GetAccessibilityContextResult } from "@surasura/types";
import { isRemoteDesktopApp } from "../../src/services/remote-apps";

const context = (name: string, bundleIdentifier?: string, url?: string) =>
  ({ application: { name, bundleIdentifier }, windowInfo: { url } }) as NonNullable<
    GetAccessibilityContextResult["context"]
  >;

describe("遠隔操作アプリの判定", () => {
  it("遠隔操作アプリと仮想マシンを、バンドル ID かアプリ名で見分ける", () => {
    for (const c of [
      context("Jump Desktop", "com.p5sys.jump.mac.viewer"),
      context("Windows App", "com.microsoft.rdc.macos"),
      context("画面共有", "com.apple.ScreenSharing"),
      context("Parallels Desktop", "com.parallels.desktop.console"),
      context("名前が変わっても ID で分かる", "com.teamviewer.TeamViewer"),
      context("リモート デスクトップ接続"), // Windows。バンドル ID なし
      context("AnyDesk"),
      context("Google Chrome", "com.google.Chrome", "https://remotedesktop.google.com/access/session/abc"),
    ])
      expect(isRemoteDesktopApp(c), String(c.application.name)).toBe(true);
  });

  it("ふつうのアプリやブラウザは対象にしない", () => {
    for (const c of [
      context("Slack", "com.tinyspeck.slackmacgap"),
      context("Google Chrome", "com.google.Chrome", "https://chatgpt.com/"),
      context("Google Chrome", "com.google.Chrome"),
      context("Finder", "com.apple.finder"),
      context("Computer", "com.example.utmost"),
      context("Microsoft Word", "com.microsoft.Word"),
    ])
      expect(isRemoteDesktopApp(c), String(c.application.name)).toBe(false);
    expect(isRemoteDesktopApp(undefined)).toBe(false);
  });
});
