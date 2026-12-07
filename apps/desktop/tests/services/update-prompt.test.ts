import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// 自動アップデートの案内の挙動。
// 配布物でしか動かない処理なので、Electron と electron-updater をモックして確かめる。

const updater = vi.hoisted(() => ({
  autoDownload: true,
  autoInstallOnAppQuit: false,
  requestHeaders: null as Record<string, string> | null,
  setFeedURL: vi.fn(),
  on: vi.fn(),
  checkForUpdates: vi.fn(),
  downloadUpdate: vi.fn(),
  quitAndInstall: vi.fn(),
  checkForUpdatesAndNotify: vi.fn(),
}));
const electron = vi.hoisted(() => ({
  app: { isPackaged: true, getVersion: () => "0.6.2" },
  dialog: { showMessageBox: vi.fn(), showErrorBox: vi.fn() },
}));

vi.mock("electron", () => electron);
vi.mock("electron-updater", () => ({ autoUpdater: updater }));
vi.mock("../../src/main/logger", () => ({
  logger: { updater: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } },
}));

import { AutoUpdaterService } from "../../src/main/services/auto-updater";

/** electron-updater のイベントを発火させる（サービスが登録したハンドラを呼ぶ）。 */
function emit(event: string, ...args: unknown[]) {
  for (const [name, handler] of updater.on.mock.calls)
    if (name === event) (handler as (...a: unknown[]) => void)(...args);
}
function offer(version: string) {
  updater.checkForUpdates.mockImplementation(async () => {
    emit(version === "0.6.2" ? "update-not-available" : "update-available", { version });
    return { updateInfo: { version } };
  });
}

describe("自動アップデートの案内", () => {
  let service: AutoUpdaterService;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T09:00:00Z"));
    vi.clearAllMocks();
    updater.requestHeaders = null;
    electron.app.isPackaged = true;
    updater.downloadUpdate.mockImplementation(async () => {
      emit("update-downloaded", { version: "0.6.3" });
    });
    service = new AutoUpdaterService();
  });
  afterEach(() => vi.useRealTimers());

  it("配信元は公開リポジトリの GitHub Releases", () => {
    expect(updater.setFeedURL).toHaveBeenCalledWith({ provider: "github", owner: "tkcel", repo: "surasura" });
  });

  it("開発版（未パッケージ）では何もしない", async () => {
    electron.app.isPackaged = false;
    await service.promptForUpdate();
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
  });

  it("最新版なら案内しない", async () => {
    offer("0.6.2");
    await service.promptForUpdate();
    expect(electron.dialog.showMessageBox).not.toHaveBeenCalled();
    expect(updater.downloadUpdate).not.toHaveBeenCalled();
  });

  it("新しい版があれば案内し、「今すぐアップデート」でダウンロードして再起動・更新する", async () => {
    offer("0.6.3");
    electron.dialog.showMessageBox.mockResolvedValue({ response: 0 });
    await service.promptForUpdate();
    const shown = electron.dialog.showMessageBox.mock.calls[0][0];
    expect(shown.message).toContain("v0.6.3");
    expect(shown.buttons).toEqual(["今すぐアップデート", "後で"]);
    expect(updater.downloadUpdate).toHaveBeenCalledTimes(1);
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(1);
    expect(electron.dialog.showErrorBox).not.toHaveBeenCalled();
  });

  it("「今すぐアップデート」でアプリ画面を出し、ダウンロードの進み具合を伝える", async () => {
    offer("0.6.3");
    electron.dialog.showMessageBox.mockResolvedValue({ response: 0 });
    const showApp = vi.fn();
    const states: unknown[] = [];
    service.on("progress-state", (state) => states.push(state));
    updater.downloadUpdate.mockImplementation(async () => {
      expect(showApp).toHaveBeenCalledTimes(1);
      emit("download-progress", { percent: 41.7 });
      emit("download-progress", { percent: 12 }); // 後戻りはさせない
      emit("download-progress", { percent: 100 });
      emit("update-downloaded", { version: "0.6.3" });
    });
    await service.promptForUpdate(() => false, showApp);
    expect(states).toEqual([
      { phase: "downloading", version: "0.6.3", percent: 0 },
      { phase: "downloading", version: "0.6.3", percent: 41 },
      { phase: "downloading", version: "0.6.3", percent: 41 },
      { phase: "downloading", version: "0.6.3", percent: 100 },
      { phase: "installing", version: "0.6.3", percent: 100 },
    ]);
    expect(service.getProgressState().phase).toBe("installing");
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(1);
  });

  it("「後で」ではアプリ画面を出さない", async () => {
    offer("0.6.3");
    electron.dialog.showMessageBox.mockResolvedValue({ response: 1 });
    const showApp = vi.fn();
    await service.promptForUpdate(() => false, showApp);
    expect(showApp).not.toHaveBeenCalled();
    expect(service.getProgressState().phase).toBe("idle");
  });

  it("アプリ画面を出せなくても更新は続ける", async () => {
    offer("0.6.3");
    electron.dialog.showMessageBox.mockResolvedValue({ response: 0 });
    await service.promptForUpdate(() => false, () => Promise.reject(new Error("no window")));
    expect(updater.quitAndInstall).toHaveBeenCalledTimes(1);
    expect(electron.dialog.showErrorBox).not.toHaveBeenCalled();
  });

  it("「後で」を選ぶと更新せず、12時間は案内しない", async () => {
    offer("0.6.3");
    electron.dialog.showMessageBox.mockResolvedValue({ response: 1 });
    await service.promptForUpdate();
    expect(updater.downloadUpdate).not.toHaveBeenCalled();

    vi.advanceTimersByTime(11 * 60 * 60 * 1000);
    await service.promptForUpdate();
    expect(electron.dialog.showMessageBox).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(2 * 60 * 60 * 1000);
    await service.promptForUpdate();
    expect(electron.dialog.showMessageBox).toHaveBeenCalledTimes(2);
  });

  it("確認は1時間に1回まで", async () => {
    offer("0.6.2");
    await service.promptForUpdate();
    await service.promptForUpdate();
    vi.advanceTimersByTime(59 * 60 * 1000);
    await service.promptForUpdate();
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2 * 60 * 1000);
    await service.promptForUpdate();
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
  });

  it("録音中は確認も案内もしない。録音が終われば次の機会に確認する", async () => {
    offer("0.6.3");
    electron.dialog.showMessageBox.mockResolvedValue({ response: 1 });
    await service.promptForUpdate(() => true);
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
    await service.promptForUpdate(() => false);
    expect(electron.dialog.showMessageBox).toHaveBeenCalledTimes(1);
  });

  it("確認に失敗しても（通信断など）エラーを出さず、次の機会に回す", async () => {
    updater.checkForUpdates.mockRejectedValue(new Error("net::ERR_INTERNET_DISCONNECTED"));
    await expect(service.promptForUpdate()).resolves.toBeUndefined();
    expect(electron.dialog.showErrorBox).not.toHaveBeenCalled();
    // 失敗は確認済みに数えないので、すぐ再試行できる
    offer("0.6.2");
    await service.promptForUpdate();
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
  });

  it("ダウンロードに失敗したら知らせ、再起動はしない", async () => {
    offer("0.6.3");
    electron.dialog.showMessageBox.mockResolvedValue({ response: 0 });
    updater.downloadUpdate.mockRejectedValue(new Error("download failed"));
    await service.promptForUpdate();
    expect(electron.dialog.showErrorBox).toHaveBeenCalledTimes(1);
    expect(updater.quitAndInstall).not.toHaveBeenCalled();
    // 進み具合の表示は片づける
    expect(service.getProgressState().phase).toBe("idle");
  });
});
