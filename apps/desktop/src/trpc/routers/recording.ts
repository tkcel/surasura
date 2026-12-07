import { observable } from "@trpc/server/observable";
import { clipboard, shell } from "electron";
import { z } from "zod";
import { createRouter, procedure } from "../trpc";
import { v4 as uuid } from "uuid";
import type { RecordingState } from "../../types/recording";
import type { RecordingMode } from "../../main/managers/recording-manager";
import type {
  WidgetNotification,
  WidgetNotificationType,
} from "../../types/widget-notification";
import { WIDGET_NOTIFICATION_CONFIG } from "../../types/widget-notification";

interface RecordingStateUpdate {
  state: RecordingState;
  mode: RecordingMode;
}

export const recordingRouter = createRouter({
  signalStart: procedure.mutation(async ({ ctx }) => {
    const recordingManager = ctx.serviceManager.getService("recordingManager");
    if (!recordingManager) {
      throw new Error("Recording manager not available");
    }
    return await recordingManager.signalStart();
  }),

  signalStop: procedure.mutation(async ({ ctx }) => {
    const recordingManager = ctx.serviceManager.getService("recordingManager");
    if (!recordingManager) {
      throw new Error("Recording manager not available");
    }
    return await recordingManager.signalStop();
  }),

  signalCancel: procedure.mutation(async ({ ctx }) => {
    const recordingManager = ctx.serviceManager.getService("recordingManager");
    if (!recordingManager) {
      throw new Error("Recording manager not available");
    }
    return await recordingManager.signalCancel();
  }),

  // Using Observable instead of async generator due to Symbol.asyncDispose conflict
  // Modern Node.js (20+) adds Symbol.asyncDispose to async generators natively,
  // which conflicts with electron-trpc's attempt to add the same symbol.
  // While Observables are deprecated in tRPC, they work without this conflict.
  // TODO: Remove this workaround when electron-trpc is updated to handle native Symbol.asyncDispose
  // eslint-disable-next-line deprecation/deprecation
  stateUpdates: procedure.subscription(({ ctx }) => {
    return observable<RecordingStateUpdate>((emit) => {
      const recordingManager =
        ctx.serviceManager.getService("recordingManager");
      if (!recordingManager) {
        throw new Error("Recording manager not available");
      }

      // Emit initial state
      emit.next({
        state: recordingManager.getState(),
        mode: recordingManager.getRecordingMode(),
      });

      // Set up listener for state changes
      const handleStateChange = (status: RecordingState) => {
        emit.next({
          state: status,
          mode: recordingManager.getRecordingMode(),
        });
      };

      const handleModeChange = (mode: RecordingMode) => {
        emit.next({
          state: recordingManager.getState(),
          mode,
        });
      };

      recordingManager.on("state-changed", handleStateChange);
      recordingManager.on("mode-changed", handleModeChange);

      // Cleanup function
      return () => {
        recordingManager.off("state-changed", handleStateChange);
        recordingManager.off("mode-changed", handleModeChange);
      };
    });
  }),

  // Voice detection subscription
  voiceDetectionUpdates: procedure.subscription(({ ctx }) => {
    return observable<boolean>((emit) => {
      const vadService = ctx.serviceManager.getService("vadService");
      const logger = ctx.serviceManager.getLogger();

      if (!vadService) {
        logger.main.warn(
          "VAD service not available for voice detection subscription",
        );
        // Emit false and complete immediately if VAD is not available
        emit.next(false);
        return () => {};
      }

      const isSpeaking = vadService.getIsSpeaking();
      emit.next(isSpeaking);

      // Set up listener for voice detection changes
      const handleVoiceDetection = (detected: boolean) => {
        emit.next(detected);
      };

      vadService.on("voice-detected", handleVoiceDetection);

      // Cleanup function
      return () => {
        vadService.off("voice-detected", handleVoiceDetection);
      };
    });
  }),

  // Paste fallback subscription - dedicated channel for showing transcription panel
  // eslint-disable-next-line deprecation/deprecation
  pasteFallback: procedure.subscription(({ ctx }) => {
    return observable<string>((emit) => {
      const recordingManager =
        ctx.serviceManager.getService("recordingManager");
      if (!recordingManager) {
        throw new Error("Recording manager not available");
      }

      const handler = (transcription: string) => {
        emit.next(transcription);
      };

      recordingManager.on("paste-fallback", handler);

      return () => {
        recordingManager.off("paste-fallback", handler);
      };
    });
  }),

  // スーパーモードの答え（質問への回答、開いたページの説明）。ウィジェットのカードに表示する
  // eslint-disable-next-line deprecation/deprecation
  superResult: procedure.subscription(({ ctx }) => {
    return observable<{ kind: "answer" | "open"; text: string; sources?: { title: string; url: string }[] }>((emit) => {
      const recordingManager =
        ctx.serviceManager.getService("recordingManager");
      if (!recordingManager) {
        throw new Error("Recording manager not available");
      }

      const handler = (result: { kind: "answer" | "open"; text: string; sources?: { title: string; url: string }[] }) => {
        emit.next(result);
      };

      recordingManager.on("super-result", handler);

      return () => {
        recordingManager.off("super-result", handler);
      };
    });
  }),

  // カードの「コピー」。ウィジェットはフォーカスを持たないので、メインプロセスでコピーする
  copyText: procedure
    .input(z.object({ text: z.string().max(40000) }))
    .mutation(({ input }) => {
      clipboard.writeText(input.text);
      return { success: true };
    }),

  // カードの参照元を開く。https のページだけを、既定のブラウザで開く
  openSource: procedure
    .input(z.object({ url: z.string().max(2000) }))
    .mutation(async ({ input }) => {
      let url: URL;
      try {
        url = new URL(input.url);
      } catch {
        return { success: false };
      }
      if (url.protocol !== "https:" || url.username || url.password) return { success: false };
      await shell.openExternal(url.href);
      return { success: true };
    }),

  // Widget notification subscription
  widgetNotifications: procedure.subscription(({ ctx }) => {
    return observable<WidgetNotification>((emit) => {
      const recordingManager =
        ctx.serviceManager.getService("recordingManager");
      if (!recordingManager) {
        throw new Error("Recording manager not available");
      }

      const handleNotification = (data: {
        type: WidgetNotificationType;
        transcription?: string;
      }) => {
        const config = WIDGET_NOTIFICATION_CONFIG[data.type];
        emit.next({
          id: uuid(),
          type: data.type,
          title: config.title,
          timestamp: Date.now(),
          ...(data.transcription && { transcription: data.transcription }),
        });
      };

      recordingManager.on("widget-notification", handleNotification);

      // Cleanup function
      return () => {
        recordingManager.off("widget-notification", handleNotification);
      };
    });
  }),
});
