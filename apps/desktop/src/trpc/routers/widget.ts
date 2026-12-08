import { createRouter, procedure } from "../trpc";
import { z } from "zod";
import { observable } from "@trpc/server/observable";
import { EventEmitter } from "node:events";
import { logger } from "@/main/logger";
import type { StatusBarPosition } from "@/services/settings-service";

/** ステータスバーの出し方。ウィジェットと設定画面の両方が購読する */
export interface StatusBarState {
  /** 常に出すか（オフのときは、録音中と処理中だけ出す） */
  showStatusBar: boolean;
  /** 位置（下端の中央。画面に対する割合）。null は既定（画面下の中央） */
  position: StatusBarPosition | null;
  /** 位置の編集モードか */
  editing: boolean;
}

// 位置の編集モード。設定画面から始め、ウィジェット上の「完了」「キャンセル」で終える
const positionEdit = new EventEmitter();
let positionEditing = false;
const setPositionEditing = (editing: boolean) => {
  if (positionEditing === editing) return;
  positionEditing = editing;
  positionEdit.emit("changed");
};

const StatusBarPositionSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});

export const widgetRouter = createRouter({
  // ステータスバーの出し方（常時表示・位置・編集モード）。購読した時点の値と、変わるたびの値を流す
  statusBarState: procedure.subscription(({ ctx }) => {
    return observable<StatusBarState>((emit) => {
      const settingsService = ctx.serviceManager.getService("settingsService");
      const push = async () => {
        try {
          const preferences = await settingsService.getPreferences();
          emit.next({
            showStatusBar: preferences.showStatusBar,
            position: preferences.statusBarPosition,
            editing: positionEditing,
          });
        } catch (error) {
          logger.main.error("Failed to read status bar state", { error });
        }
      };
      settingsService.on("preferences-changed", push);
      positionEdit.on("changed", push);
      void push();
      return () => {
        settingsService.off("preferences-changed", push);
        positionEdit.off("changed", push);
      };
    });
  }),

  // 位置の編集モードを始める（設定画面から）。ステータスバーを出せない状態のときは始めない
  startPositionEdit: procedure.mutation(({ ctx }) => {
    const widgetWindow = ctx.serviceManager.getService("windowManager")?.getWidgetWindow();
    if (!widgetWindow || widgetWindow.isDestroyed() || !widgetWindow.isVisible()) return false;
    if (ctx.serviceManager.getService("recordingManager").getState() !== "idle") return false;
    setPositionEditing(true);
    return true;
  }),

  // 位置の編集モードを終える。position を渡すと保存する（null は既定の位置に戻す）。渡さなければ取り消し
  finishPositionEdit: procedure
    .input(z.object({ position: StatusBarPositionSchema.nullable().optional() }))
    .mutation(async ({ ctx, input }) => {
      if (input.position !== undefined) {
        await ctx.serviceManager
          .getService("settingsService")
          .setPreferences({ statusBarPosition: input.position });
      }
      setPositionEditing(false);
      return true;
    }),

  setIgnoreMouseEvents: procedure
    .input(
      z.object({
        ignore: z.boolean(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const windowManager = ctx.serviceManager.getService("windowManager");
      if (!windowManager) {
        logger.main.error("Window manager service not available");
        return false;
      }

      const widgetWindow = windowManager.getWidgetWindow();
      if (!widgetWindow) {
        logger.main.error("Widget window not available");
        return false;
      }

      try {
        widgetWindow.setIgnoreMouseEvents(input.ignore, {
          forward: true,
        });
        logger.main.debug("Set widget ignore mouse events", input);
        return true;
      } catch (error) {
        logger.main.error("Failed to set widget ignore mouse events", { error });
        return false;
      }
    }),

  // マウスカーソルの形を変える（スーパーモードのカードの上で、つかめる・引ける・押せる場所を示す）。
  // ウィジェットは前面のアプリのウィンドウではなく、CSS の cursor が効かないので、補助プログラムに頼む。Mac のみ
  setCursor: procedure
    .input(
      z.object({
        cursor: z.enum(["arrow", "pointer", "grab", "grabbing", "ns-resize", "ew-resize", "nwse-resize", "nesw-resize"]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (process.platform !== "darwin") return false;
      try {
        await ctx.serviceManager.getService("nativeBridge").call("setCursor", input);
        return true;
      } catch {
        return false;
      }
    }),

  // Navigate to a route in the main window (show and focus it first)
  navigateMainWindow: procedure
    .input(
      z.object({
        route: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const windowManager = ctx.serviceManager.getService("windowManager");
      if (!windowManager) {
        logger.main.error("Window manager service not available");
        return false;
      }

      // Check if window already exists before creating
      const windowExisted = windowManager.getMainWindow() !== null;

      // Create or show main window, passing route for new window case
      // If window is being created fresh, the route is baked into the URL hash
      // to avoid race condition where renderer isn't ready for IPC events
      await windowManager.createOrShowMainWindow(input.route);

      // If window already existed, send navigation event via IPC
      // (renderer is already loaded and listening)
      if (windowExisted) {
        const mainWindow = windowManager.getMainWindow();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send("navigate", input.route);
        }
      }

      logger.main.info("Navigated main window", {
        route: input.route,
        windowExisted,
      });
      return true;
    }),
});
