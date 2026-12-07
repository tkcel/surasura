import { app, nativeImage, nativeTheme } from "electron";
import * as path from "node:path";
import { logger } from "../logger";

// Dock のアイコンを、システムの外観（ライト／ダーク）に合わせて差し替える。
// アプリ本体のアイコン（.icns）は白い板の1種類だけなので、ダークのときは暗い板の絵に替える。
// 差し替えが効くのはアプリの起動中だけ（Finder や Launchpad に出る絵は変わらない）。

/** 外観に合うアイコンのファイル名。 */
export function dockIconName(dark: boolean): string {
  return dark ? "icon-dark-1024x1024.png" : "icon-1024x1024.png";
}

export function setupDockIcon(): void {
  if (process.platform !== "darwin" || !app.dock) return;
  const dir = app.isPackaged
    ? path.join(process.resourcesPath, "assets")
    : path.join(app.getAppPath(), "assets");

  let shown: boolean | null = null;
  const apply = () => {
    const dark = nativeTheme.shouldUseDarkColors;
    // ライトのまま一度も替えていないなら、本体のアイコンをそのまま使う
    if (dark === shown || (shown === null && !dark)) return;
    const image = nativeImage.createFromPath(path.join(dir, dockIconName(dark)));
    if (image.isEmpty()) {
      logger.main.warn("Dock icon image not found", { dark });
      return;
    }
    app.dock?.setIcon(image);
    shown = dark;
    logger.main.info("Dock icon updated", { dark });
  };

  apply();
  nativeTheme.on("updated", apply);
}
