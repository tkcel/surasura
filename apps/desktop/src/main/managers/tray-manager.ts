import { app, Tray, Menu, nativeImage } from "electron";
import * as path from "path";
import { logger } from "../logger";
import type { WindowManager } from "../core/window-manager";
import { isMacOS, isWindows } from "../../utils/platform";
import type { SettingsService } from "../../services/settings-service";
import { microphoneMenuItems, type TrayMicrophones } from "./tray-microphones";

export class TrayManager {
  private static instance: TrayManager | null = null;
  private tray: Tray | null = null;
  private windowManager: WindowManager | null = null;
  private settingsService: SettingsService | null = null;
  private microphones: TrayMicrophones | null = null;
  private preferredMicrophone: string | undefined;
  private stillRunningNotified = false;

  private constructor() {}

  static getInstance(): TrayManager {
    if (!TrayManager.instance) {
      TrayManager.instance = new TrayManager();
    }
    return TrayManager.instance;
  }

  initialize(windowManager: WindowManager, settingsService?: SettingsService): void {
    this.windowManager = windowManager;
    this.settingsService = settingsService ?? null;
    // Create tray icon
    const iconPath = this.getIconPath();
    logger.main.info(`Loading tray icon from: ${iconPath}`);

    const icon = nativeImage.createFromPath(iconPath);

    // Log icon details for debugging
    const size = icon.getSize();
    logger.main.info(
      `Icon loaded - Width: ${size.width}, Height: ${size.height}, Empty: ${icon.isEmpty()}`,
    );

    // On macOS, mark as template image for proper light/dark mode support
    // Use guid to persist menu bar position between app launches
    if (isMacOS()) {
      icon.setTemplateImage(true);
    }
    this.tray = new Tray(icon);

    // Set tooltip
    this.tray.setToolTip("surasura");

    this.rebuildMenu();

    // Windows では、アイコンの左クリックで設定画面を開く（右クリックはメニュー）。
    // Mac はクリックでメニューが開くので、何もしない
    if (isWindows()) {
      this.tray.on("click", () => {
        logger.main.info("Open console requested from tray click");
        void this.windowManager?.createOrShowMainWindow();
      });
    }

    // マイクの選択は、設定画面で変えたときもメニューに反映する
    if (settingsService) {
      settingsService.on("recording-changed", (recording?: { preferredMicrophoneName?: string }) => {
        this.preferredMicrophone = recording?.preferredMicrophoneName;
        this.rebuildMenu();
      });
      void settingsService.getRecordingSettings().then(
        (recording) => {
          this.preferredMicrophone = recording?.preferredMicrophoneName;
          this.rebuildMenu();
        },
        (error) => logger.main.warn("Failed to read microphone setting for tray", error),
      );
    }

    logger.main.info("Tray initialized successfully");
  }

  /** 録音バーから、接続中のマイクの一覧を受け取る（抜き差しのたびに呼ばれる） */
  setMicrophones(microphones: TrayMicrophones): void {
    this.microphones = microphones;
    logger.main.info("Tray microphones updated", { count: microphones.devices.length });
    this.rebuildMenu();
  }

  /**
   * 設定画面を閉じてもアプリが動き続けていることを、通知領域の吹き出しで知らせる（Windows のみ）。
   * 閉じるたびに出ると邪魔なので、起動してから1回だけ
   */
  notifyStillRunning(): void {
    if (!isWindows() || this.stillRunningNotified) return;
    if (!this.tray || this.tray.isDestroyed()) return;
    this.stillRunningNotified = true;
    const name = "surasura";
    try {
      this.tray.displayBalloon({
        title: `${name} は動いています`,
        content:
          "設定画面を閉じても、音声入力はそのまま使えます。通知領域のアイコンから、設定画面を開いたり、アプリを終了したりできます。",
        iconType: "info",
      });
    } catch (error) {
      logger.main.warn("Failed to show tray balloon", error);
    }
  }

  private async selectMicrophone(deviceName: string | null): Promise<void> {
    if (!this.settingsService) return;
    try {
      const current = await this.settingsService.getRecordingSettings();
      await this.settingsService.setRecordingSettings({
        defaultFormat: "wav" as const,
        sampleRate: 16000 as const,
        autoStopSilence: false,
        silenceThreshold: 0.1,
        maxRecordingDuration: 300,
        ...current,
        preferredMicrophoneName: deviceName || undefined,
      });
      logger.main.info("Preferred microphone updated from tray");
    } catch (error) {
      logger.main.error("Failed to set microphone from tray", error);
      // ラジオボタンの見た目を、保存されている選択に戻す
      this.rebuildMenu();
    }
  }

  private rebuildMenu(): void {
    if (!this.tray || this.tray.isDestroyed()) return;
    const contextMenu = Menu.buildFromTemplate([
      {
        label: "マイク",
        submenu: microphoneMenuItems(this.microphones, this.preferredMicrophone, (name) => {
          void this.selectMicrophone(name);
        }),
      },
      { type: "separator" as const },
      {
        label: "設定画面を開く",
        click: async () => {
          logger.main.info("Open console requested from tray");
          if (this.windowManager) {
            await this.windowManager.createOrShowMainWindow();
          }
        },
      },
      { type: "separator" as const },
      ...(isMacOS()
        ? [{ role: "about" as const, label: `${app.name} について` }]
        : [
            {
              label: `${app.name} について`,
              click: () => {
                app.showAboutPanel();
              },
            },
          ]),
      {
        label: `バージョン ${app.getVersion()}`,
        enabled: false,
      },
      { type: "separator" as const },
      {
        label: "アプリを終了",
        click: () => {
          logger.main.info("Quit requested from tray");
          app.quit();
        },
      },
    ]);

    this.tray.setContextMenu(contextMenu);
  }

  private getIconPath(): string {
    // Use appropriate icon based on platform
    const iconName = isWindows()
      ? "icon-256x256.png" // Windows uses standard icon
      : "iconTemplate.png"; // macOS uses template naming convention

    if (app.isPackaged) {
      // When packaged, assets are placed next to the bundled resources path
      return path.join(process.resourcesPath, "assets", iconName);
    }

    // In development, rely on the project root returned by Electron
    // This avoids brittle relative traversals from the transpiled directory structure
    return path.join(app.getAppPath(), "assets", iconName);
  }

  cleanup(): void {
    //! DO NOT MANUALLY DESTROY, THIS RESETS THE TRAY POSITION
    //! EVEN IF IT SHOULDN'T
    /* if (this.tray && !this.tray.isDestroyed()) {
      this.tray.destroy();
      this.tray = null;
      logger.main.info("Tray cleaned up");
    } */
  }
}
