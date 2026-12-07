import { app, nativeImage, nativeTheme } from "electron";
import * as path from "node:path";
import { logger } from "../logger";
import type { SettingsService } from "../../services/settings-service";

// Dock のアイコンを、アプリのテーマ設定（ライト／ダーク／システムに合わせる）に合わせて差し替える。
// アプリ本体のアイコン（.icns）は白い板の1種類だけなので、ダークのときは暗い板の絵に替える。
// 差し替えが効くのはアプリの起動中だけ（Finder や Launchpad に出る絵は変わらない）。

/** 外観に合うアイコンのファイル名。 */
export function dockIconName(dark: boolean): string {
  return dark ? "icon-dark-1024x1024.png" : "icon-1024x1024.png";
}

/** アプリのテーマ設定とシステムの外観から、暗いアイコンにするかを決める。 */
export function dockIconIsDark(theme: string | undefined, systemDark: boolean): boolean {
  if (theme === "dark") return true;
  if (theme === "light") return false;
  return systemDark; // "system"（未設定を含む）はシステムの外観に合わせる
}

export function setupDockIcon(settingsService?: SettingsService): void {
  if (process.platform !== "darwin" || !app.dock) return;
  const dir = app.isPackaged
    ? path.join(process.resourcesPath, "assets")
    : path.join(app.getAppPath(), "assets");

  let shown: boolean | null = null;
  const apply = async () => {
    const theme = (await settingsService?.getUISettings().catch(() => undefined))?.theme;
    const dark = dockIconIsDark(theme, nativeTheme.shouldUseDarkColors);
    // ライトのまま一度も替えていないなら、本体のアイコンをそのまま使う
    if (dark === shown || (shown === null && !dark)) return;
    const image = nativeImage.createFromPath(path.join(dir, dockIconName(dark)));
    if (image.isEmpty()) {
      logger.main.warn("Dock icon image not found", { dark });
      return;
    }
    app.dock?.setIcon(image);
    shown = dark;
    logger.main.info("Dock icon updated", { dark, theme: theme ?? "system" });
  };

  void apply();
  nativeTheme.on("updated", () => void apply());
  settingsService?.on("theme-changed", () => void apply());
}
