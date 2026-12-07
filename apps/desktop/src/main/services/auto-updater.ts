import { app, dialog } from "electron";
import { autoUpdater, UpdateInfo } from "electron-updater";
import { EventEmitter } from "events";
import { logger } from "../logger";

// 自動で確認する間隔と、「後で」を選んだあとに再び案内するまでの時間
const CHECK_INTERVAL_MS = 60 * 60 * 1000;
const REMIND_AFTER_MS = 12 * 60 * 60 * 1000;

export interface UpdateCheckResult {
  updateAvailable: boolean;
  currentVersion: string;
  newVersion?: string;
  releaseNotes?: string;
}

/**
 * 「今すぐアップデート」を選んだあとの進み具合。アプリ画面に表示する。
 * downloading: ダウンロード中 / installing: ダウンロードが済み、再起動して更新するところ
 */
export interface UpdateProgressState {
  phase: "idle" | "downloading" | "installing";
  version?: string;
  percent: number;
}

export class AutoUpdaterService extends EventEmitter {
  private _isCheckingForUpdate = false;
  private _updateAvailable = false;
  private _updateInfo: UpdateInfo | null = null;
  private _updateDownloaded = false;
  private lastCheckedAt = 0;
  private postponedAt = 0;
  private prompting = false;
  private _progressState: UpdateProgressState = { phase: "idle", percent: 0 };

  constructor() {
    super();
    this.setupAutoUpdater();
  }

  private setupAutoUpdater(): void {
    // Configure auto-updater
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    // 配信元は公開リポジトリの GitHub Releases
    autoUpdater.setFeedURL({
      provider: "github",
      owner: "tkcel",
      repo: "surasura",
    });

    // Set up event handlers
    autoUpdater.on("checking-for-update", () => {
      logger.updater.info("Checking for update...");
      this._isCheckingForUpdate = true;
      this.emit("checking-for-update");
    });

    autoUpdater.on("update-available", (info: UpdateInfo) => {
      logger.updater.info("Update available", { version: info.version });
      this._isCheckingForUpdate = false;
      this._updateAvailable = true;
      this._updateInfo = info;
      this.emit("update-available", info);
    });

    autoUpdater.on("update-not-available", (info: UpdateInfo) => {
      logger.updater.info("Update not available", {
        currentVersion: info.version,
      });
      this._isCheckingForUpdate = false;
      this._updateAvailable = false;
      this._updateInfo = null;
      this.emit("update-not-available", info);
    });

    autoUpdater.on("error", (error: Error) => {
      logger.updater.error("Update error", { error: error.message });
      this._isCheckingForUpdate = false;
      this.emit("error", error);
    });

    autoUpdater.on("download-progress", (progressObj) => {
      logger.updater.info("Download progress", {
        percent: progressObj.percent,
        transferred: progressObj.transferred,
        total: progressObj.total,
      });
      this.emit("download-progress", progressObj);
      if (this._progressState.phase === "downloading") {
        this.setProgressState({
          ...this._progressState,
          // 表示が後戻りしないようにする（差分ダウンロードから全体の取得に切り替わると 0 に戻るため）
          percent: Math.max(
            this._progressState.percent,
            Math.min(100, Math.floor(progressObj.percent || 0)),
          ),
        });
      }
    });

    autoUpdater.on("update-downloaded", (info: UpdateInfo) => {
      logger.updater.info("Update downloaded", { version: info.version });
      this._updateDownloaded = true;
      this.emit("update-downloaded", info);
    });
  }

  async checkForUpdates(userInitiated = false): Promise<UpdateCheckResult> {
    if (!app.isPackaged) {
      logger.updater.info(
        "Skipping update check in development mode",
      );
      return {
        updateAvailable: false,
        currentVersion: app.getVersion(),
      };
    }

    try {
      this._isCheckingForUpdate = true;
      const result = await autoUpdater.checkForUpdates();

      if (result && result.updateInfo) {
        const updateAvailable =
          result.updateInfo.version !== app.getVersion();
        return {
          updateAvailable,
          currentVersion: app.getVersion(),
          newVersion: result.updateInfo.version,
          releaseNotes:
            typeof result.updateInfo.releaseNotes === "string"
              ? result.updateInfo.releaseNotes
              : undefined,
        };
      }

      return {
        updateAvailable: false,
        currentVersion: app.getVersion(),
      };
    } catch (error) {
      logger.updater.error("Error checking for updates", {
        error: error instanceof Error ? error.message : String(error),
        userInitiated,
      });
      throw error;
    } finally {
      this._isCheckingForUpdate = false;
    }
  }

  /**
   * 新しい版があれば案内し、選ばれたらダウンロードして再起動・更新する。
   * 起動時と1時間ごとに呼ばれる。確認は1時間に1回まで。「後で」を選んだら12時間は案内しない。
   * 録音中（isBusy が true）は割り込まず、次の機会に回す。
   * 「今すぐアップデート」を選んだら showApp でアプリ画面を出し、そこにダウンロードの進み具合を表示する。
   */
  async promptForUpdate(
    isBusy: () => boolean = () => false,
    showApp: () => void | Promise<void> = () => {},
  ): Promise<void> {
    if (!app.isPackaged || this.prompting) return;
    const now = Date.now();
    if (now - this.lastCheckedAt < CHECK_INTERVAL_MS) return;
    if (now - this.postponedAt < REMIND_AFTER_MS) return;
    if (isBusy()) return;
    this.prompting = true;
    try {
      const result = await this.checkForUpdates(false);
      this.lastCheckedAt = Date.now();
      if (!result.updateAvailable || !result.newVersion || isBusy()) return;

      const choice = await dialog.showMessageBox({
        type: "info",
        title: "surasura",
        message: `新しいバージョン（v${result.newVersion}）があります`,
        detail: `現在のバージョンは v${result.currentVersion} です。アップデートするとアプリが再起動します。`,
        buttons: ["今すぐアップデート", "後で"],
        defaultId: 0,
        cancelId: 1,
      });
      if (choice.response !== 0) {
        this.postponedAt = Date.now();
        return;
      }
      this.setProgressState({ phase: "downloading", version: result.newVersion, percent: 0 });
      // 画面を出せなくても更新は続ける
      const showFailed = (error: unknown) =>
        logger.updater.error("Could not show the app window for the update", {
          error: error instanceof Error ? error.message : String(error),
        });
      try {
        void Promise.resolve(showApp()).catch(showFailed);
      } catch (error) {
        showFailed(error);
      }
      await this.downloadUpdate();
      if (!this._updateDownloaded) throw new Error("ダウンロードを完了できませんでした");
      this.setProgressState({ phase: "installing", version: result.newVersion, percent: 100 });
      this.quitAndInstall();
    } catch (error) {
      this.setProgressState({ phase: "idle", percent: 0 });
      // 確認の失敗（通信断など）は黙って次の機会に回す。ダウンロードを始めたあとの失敗だけ知らせる
      logger.updater.error("Update failed", {
        error: error instanceof Error ? error.message : String(error),
      });
      if (this._updateAvailable && this.lastCheckedAt >= now) {
        dialog.showErrorBox(
          "アップデートできませんでした",
          "通信状態を確認して、しばらくしてからもう一度お試しください。「このアプリについて」からも更新できます。",
        );
      }
    } finally {
      this.prompting = false;
    }
  }

  async checkForUpdatesAndNotify(): Promise<void> {
    if (!app.isPackaged) {
      logger.updater.info(
        "Skipping background update check in development mode",
      );
      return;
    }

    try {
      await autoUpdater.checkForUpdatesAndNotify();
    } catch (error) {
      logger.updater.error("Error in background update check", {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** 「今すぐアップデート」を選んだあとの進み具合。 */
  getProgressState(): UpdateProgressState {
    return this._progressState;
  }

  private setProgressState(state: UpdateProgressState): void {
    this._progressState = state;
    this.emit("progress-state", state);
  }

  isCheckingForUpdate(): boolean {
    return this._isCheckingForUpdate;
  }

  isUpdateAvailable(): boolean {
    return this._updateAvailable;
  }

  isUpdateDownloaded(): boolean {
    return this._updateDownloaded;
  }

  getUpdateInfo(): UpdateInfo | null {
    return this._updateInfo;
  }

  async downloadUpdate(): Promise<void> {
    if (!this._updateAvailable) {
      logger.updater.warn("No update available to download");
      return;
    }

    try {
      await autoUpdater.downloadUpdate();
    } catch (error) {
      logger.updater.error("Error downloading update", {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  quitAndInstall(): void {
    if (!this._updateDownloaded) {
      logger.updater.warn("No update downloaded to install");
      return;
    }

    logger.updater.info("Quitting and installing update...");
    autoUpdater.quitAndInstall(false, true);
  }

  installOnNextRestart(): void {
    if (!this._updateDownloaded) {
      logger.updater.warn("No update downloaded to install");
      return;
    }

    logger.updater.info("Update will be installed on next restart");
    // autoUpdater.autoInstallOnAppQuit is already true
    // Just quit the app normally later
  }
}
