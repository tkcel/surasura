import { getAppSurroundings } from "../../services/app-target";
import type { NativeBridge } from "../../services/platform/native-bridge-service";
import { classifyOpenAIError, openAINotices, type OpenAINotice } from "../../services/openai-error";
import type { FormatPreset } from "../../types/formatter";
import {
  getEditTarget,
  getReadOnlySelection,
  canCopySelection,
  copiedSelection,
  selectionTooLong,
  hasShortenedLink,
  appendedPart,
  containsLink,
  matchesEditTarget,
  type SuperModeRequest,
} from "../../services/selection-edit";
import { isRemoteDesktopApp } from "../../services/remote-apps";
import { ipcMain, app, clipboard, shell, systemPreferences } from "electron";
import { EventEmitter } from "node:events";
import { Mutex } from "async-mutex";
import { logger, logPerformance } from "../logger";
import type { ServiceManager } from "@/main/managers/service-manager";
import type { RecordingState } from "../../types/recording";
import type { ShortcutManager } from "./shortcut-manager";
import { getAccessibilityStatus } from "../../services/onboarding-service";

export type RecordingMode = "idle" | "ptt" | "hands-free" | "selection-edit";
export type TerminationCode =
  | "dismissed"
  | "quick_release"
  | "no_audio"
  | "error";

// Timing thresholds (ms)
const QUICK_PRESS_THRESHOLD = 500;
const NO_AUDIO_TIMEOUT = 5000;
// 1回の音声入力の上限。これを過ぎたら自動で終了し、そこまでの内容を入力する
export const MAX_RECORDING_MS = 10 * 60 * 1000;
// スーパーモードを終えるキー操作のあと、遅れて届いた同じ操作の合図で録音を始めないための猶予
const SUPER_END_GUARD_MS = 1500;
// スーパーモードを始めた直後は、始めるキーの組み合わせを離す途中の合図が届くことがある。その間は終了させない
const SUPER_START_GUARD_MS = 400;

/** ブラウザで開いてよい URL か（https のみ）。 */
function safeExternalUrl(value: string | undefined): string | null {
  try {
    const url = new URL(value ?? "");
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
const STUCK_STATE_TIMEOUT = 10000;

/**
 * Manages recording state and coordinates audio recording across the application
 * Acts as the single source of truth for recording status
 *
 * State Machine:
 *   IDLE -> STARTING -> RECORDING -> STOPPING -> IDLE
 *
 * Key design decisions:
 * - Mutex serializes lifecycle operations (doStart, endRecording)
 * - Audio chunks accumulated in memory only (never written to disk)
 * - Single terminationCode field determines final action in handleFinalChunk
 */
export class RecordingManager extends EventEmitter {
  // Core state
  private recordingState: RecordingState = "idle";
  private recordingMode: RecordingMode = "idle";

  // Lifecycle mutex - serializes doStart and endRecording
  private lifecycleMutex = new Mutex();

  // Timing
  private recordingInitiatedAt: number | null = null;
  private cancelTimer: NodeJS.Timeout | null = null;
  private noAudioTimer: NodeJS.Timeout | null = null;
  private stuckStateTimer: NodeJS.Timeout | null = null;
  private maxDurationTimer: NodeJS.Timeout | null = null;

  // Session state
  private editTarget: ReturnType<typeof getEditTarget> = null;
  // 録音を始めたときの入力先とクリップボード
  private contextAtStart?: ReturnType<NativeBridge["refreshAccessibilityContext"]>;
  private clipboardAtStart?: string;
  // 録音を始めたときのプリセット
  private recordingPreset?: FormatPreset | null;
  // スーパーモード: 録音を始めたときの選択と、モデルが決めた動作
  private superRequest: SuperModeRequest | null = null;
  /** スーパーモード: 選択を読み取ったが、長すぎて使えなかった */
  private superSelectionTooLong = false;
  private superEndRequestedAt = 0;
  private superStartedAt = 0;
  private currentSessionId: string | null = null;
  private initPromise: Promise<void> | null = null;
  private firstChunkReceived: boolean = false;

  // In-memory audio buffer - written to file only in handleFinalChunk
  private audioChunks: Float32Array[] = [];

  // Flag to prevent stuck timer from firing during finalizeSession
  private finalChunkProcessing: boolean = false;

  // Termination code - set during stopping to determine final action
  // null = normal (transcribe + paste), "dismissed" = save file only, others = discard
  private terminationCode: TerminationCode | null = null;

  // Performance tracking
  private recordingStartedAt: number | null = null;
  private recordingStoppedAt: number | null = null;

  constructor(private serviceManager: ServiceManager) {
    super();
    this.setupIPCHandlers();
  }

  // Setup listeners for shortcut events
  public setupShortcutListeners(shortcutManager: ShortcutManager) {
    // Native key transitions can arrive while authentication or selection lookup is pending.
    const gestures = new Mutex();
    // スーパーモードは、いつもの音声入力のキー（押している間だけ録音・ハンズフリー）を1回押すと終わる。
    // そのキーを離したときの合図などが遅れて届いても、新しい録音を始めないようにする。
    const endsSuperMode = () => {
      const active = this.recordingMode === "selection-edit";
      if (active) this.superEndRequestedAt = Date.now();
      return active || Date.now() - this.superEndRequestedAt < SUPER_END_GUARD_MS;
    };
    const endSuperMode = async () => {
      if (
        this.recordingMode === "selection-edit" &&
        this.recordingState === "recording" &&
        Date.now() - this.superStartedAt >= SUPER_START_GUARD_MS
      )
        await this.endRecording();
    };
    shortcutManager.on("ptt-state-changed", (pressed: boolean) => {
      const superMode = endsSuperMode();
      return gestures.runExclusive(() =>
        superMode ? (pressed ? endSuperMode() : undefined) : pressed ? this.onPTTPress() : this.onPTTRelease());
    });
    shortcutManager.on("selection-edit-triggered", () =>
      gestures.runExclusive(async () => {
        if (this.recordingMode === "selection-edit") await endSuperMode();
        else await this.startSelectionEdit();
      }));
    shortcutManager.on("toggle-recording-triggered", () => {
      const superMode = endsSuperMode();
      return gestures.runExclusive(() => superMode ? endSuperMode() : this.toggleHandsFree());
    });

    // Handle paste last transcription
    shortcutManager.on("paste-last-transcription-triggered", async () => {
      await this.pasteLastTranscription();
    });

    // 認識・整形の奥で起きたこと（以前のモデルへの切り替え、整形の失敗）をウィジェットに知らせる
    openAINotices.on("notice", (type: OpenAINotice) =>
      this.emit("widget-notification", { type }));

    // Handle cancel recording
    shortcutManager.on("cancel-recording-triggered", async () => {
      await gestures.runExclusive(() => this.cancelRecording());
    });
  }

  // Cancel recording (user-triggered via shortcut)
  private async cancelRecording(): Promise<void> {
    if (this.recordingState !== "recording") {
      logger.audio.debug("Cannot cancel - not recording", {
        state: this.recordingState,
      });
      return;
    }

    logger.audio.info("User cancelled recording via shortcut");
    await this.endRecording("quick_release");
  }

  // Paste the last successful transcription
  private async pasteLastTranscription(): Promise<void> {
    try {
      const transcriptionService = this.serviceManager.getService(
        "transcriptionService",
      );
      const lastTranscription = transcriptionService.getLastTranscription();

      if (!lastTranscription) {
        logger.audio.info("No last transcription to paste");
        return;
      }

      logger.audio.info("Pasting last transcription", {
        textLength: lastTranscription.length,
      });

      const nativeBridge = this.serviceManager.getService("nativeBridge");
      const settingsService = this.serviceManager.getService("settingsService");
      const preferences = await settingsService.getPreferences();
      const playSound = preferences.soundEnabled;

      if (nativeBridge) {
        await nativeBridge.call("pasteText", {
          transcript: lastTranscription,
          playSound,
        });
      }
    } catch (error) {
      logger.audio.error("Failed to paste last transcription", { error });
    }
  }

  private setState(newState: RecordingState): void {
    const oldState = this.recordingState;
    this.recordingState = newState;

    logger.audio.info("Recording state changed", {
      oldState,
      newState,
      sessionId: this.currentSessionId,
    });

    // Broadcast state change to all windows
    this.emit("state-changed", this.getState());
  }

  private setMode(newMode: RecordingMode): void {
    const oldMode = this.recordingMode;
    this.recordingMode = newMode;
    logger.audio.info("Recording mode changed", {
      oldMode,
      newMode,
    });

    // Broadcast mode change to all windows
    this.emit("mode-changed", this.getRecordingMode());
  }

  public getState(): RecordingState {
    return this.recordingState;
  }

  public getRecordingMode(): RecordingMode {
    return this.recordingMode;
  }

  // ═══════════════════════════════════════════════════════════════════
  // EVENT HANDLERS
  // ═══════════════════════════════════════════════════════════════════

  // PTT key pressed
  public async onPTTPress() {
    // Double-tap detection: timer pending means quick release happened
    if (this.cancelTimer) {
      clearTimeout(this.cancelTimer);
      this.cancelTimer = null;
      this.setMode("hands-free");
      logger.audio.info("Double-tap PTT detected, switching to hands-free");
      return;
    }

    // Not recording? Start PTT recording
    if (this.recordingState === "idle") {
      this.recordingInitiatedAt = Date.now();
      await this.doStart("ptt");
      return;
    }

    // Already recording in hands-free mode - handle based on timing
    if (
      this.recordingState === "recording" &&
      this.recordingMode === "hands-free"
    ) {
      if (this.isQuickAction()) {
        logger.audio.info("Quick PTT in hands-free mode, cancelling");
        await this.endRecording("quick_release");
      } else {
        logger.audio.info("PTT in hands-free mode, stopping recording");
        await this.endRecording();
      }
    }
  }

  // PTT key released
  public async onPTTRelease() {
    // Hands-free mode ignores PTT release
    if (this.recordingMode !== "ptt") return;
    if (this.recordingState !== "recording") return;

    if (this.isQuickAction()) {
      // Quick release - wait for potential double-tap before cancelling
      this.cancelTimer = setTimeout(() => {
        this.cancelTimer = null;
        logger.audio.info("Quick release timeout, cancelling");
        this.endRecording("quick_release");
      }, QUICK_PRESS_THRESHOLD);
    } else {
      // Normal release - stop and transcribe
      await this.endRecording();
    }
  }

  // Toggle shortcut pressed
  public async toggleHandsFree() {
    // Double-tap detection: timer pending means quick release happened
    if (this.cancelTimer) {
      clearTimeout(this.cancelTimer);
      this.cancelTimer = null;
      this.setMode("hands-free");
      logger.audio.info("Double-tap toggle detected, switching to hands-free");
      return;
    }

    // Not recording? Start hands-free recording
    if (this.recordingState === "idle") {
      this.recordingInitiatedAt = Date.now();
      await this.doStart("hands-free");
      return;
    }

    // Already recording
    if (this.recordingState === "recording") {
      // In PTT mode? Switch to hands-free
      if (this.recordingMode === "ptt") {
        logger.audio.info("Toggle in PTT mode, switching to hands-free");
        this.setMode("hands-free");
        return;
      }

      // In hands-free mode - stop or cancel based on timing
      if (this.recordingMode === "hands-free") {
        // キーを1回押して離すだけで始まるので、すぐ押し直しても取り消しにはしない（社員版と同じ）
        await this.endRecording();
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // STATE TRANSITIONS
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Start recording with mutex protection
   */
  private async readEditTarget() {
    try {
      const native = this.serviceManager.getService("nativeBridge");
      return getEditTarget(await native.call("getAccessibilityContext", { editableOnly: true }));
    } catch {
      return null;
    }
  }

  /** 書き換えられない場所（ウェブページの本文など）で選択されている文章。なければ空。 */
  private async readReadOnlySelection() {
    try {
      const native = this.serviceManager.getService("nativeBridge");
      const context = await native.call("getAccessibilityContext", { editableOnly: false });
      const selected = getReadOnlySelection(context);
      const field = context.context?.focusedElement;
      if (!selected && selectionTooLong(context.context?.textSelection?.selectedText)) {
        logger.audio.info("Super mode: selection too long", { viaAccessibility: context.context?.textSelection?.selectedText?.length });
        this.superSelectionTooLong = true;
        return "";
      }
      // 調査用（内容は書かない）
      const state = {
        app: context.context?.application?.bundleIdentifier, role: field?.role,
        editable: field?.isEditable, focused: field?.isFocused, viaAccessibility: selected?.length ?? 0,
      };
      if (selected) {
        logger.audio.info("Super mode: selection read", state);
        return selected;
      }
      // ブラウザのページ本文などは、アクセシビリティで選択を読めないことがある。コピー操作で読み取る
      if (process.platform !== "darwin" || !canCopySelection(context)) {
        logger.audio.info("Super mode: no selection (copy skipped)", state);
        return "";
      }
      const copied = (await native.call("copySelection", {})).text;
      logger.audio.info("Super mode: selection copied", { ...state, viaCopy: copied?.length ?? 0 });
      if (selectionTooLong(copied)) this.superSelectionTooLong = true;
      return copiedSelection(copied);
    } catch (error) {
      logger.audio.warn("Super mode: failed to read selection", { error: error instanceof Error ? error.message : String(error) });
      return "";
    }
  }

  /**
   * 選択文に、途中を「…」に省略されたリンクがあれば、コピー操作で読み直す（Mac のみ）。
   * Slack は長い URL を省略した形で返すので、そのまま書き戻すとリンクが壊れる。
   */
  private async readFullLinks(selected: string) {
    if (process.platform !== "darwin" || !hasShortenedLink(selected)) return selected;
    try {
      const copied = copiedSelection((await this.serviceManager.getService("nativeBridge").call("copySelection", {})).text);
      logger.audio.info("Super mode: shortened link, selection copied", { viaAccessibility: selected.length, viaCopy: copied.length });
      return copied || selected;
    } catch {
      return selected;
    }
  }

  private async startSelectionEdit() {
    if (this.recordingState === "idle") {
      await this.doStart("selection-edit");
    }
  }

  private async doStart(mode: Exclude<RecordingMode, "idle">) {
    await this.lifecycleMutex.runExclusive(async () => {
      if (this.recordingState !== "idle") {
        logger.audio.warn("Cannot start recording - not idle", {
          currentState: this.recordingState,
        });
        this.recordingInitiatedAt = null;
        return;
      }

      // Safety gate: verify all prerequisites before starting
      const settingsService = this.serviceManager.getService("settingsService");
      const openaiConfig = await settingsService.getOpenAIConfig();
      if (!openaiConfig?.apiKey) {
        logger.audio.warn("Cannot start recording - API key not configured");
        return;
      }
      const micStatus = systemPreferences.getMediaAccessStatus("microphone");
      if (micStatus !== "granted") {
        logger.audio.warn("Cannot start recording - microphone not granted");
        return;
      }
      if (process.platform === "darwin" && !getAccessibilityStatus()) {
        logger.audio.warn("Cannot start recording - accessibility not granted");
        return;
      }

      this.editTarget = null;
      this.superRequest = null;
      this.superSelectionTooLong = false;
      if (mode === "selection-edit") {
        // スーパーモード: 書き換えられる選択があれば編集の対象にする。
        // なければ、読むだけの選択（あれば質問の資料にする）。何も選んでいなければ、質問・調べものとして扱う。
        this.editTarget = await this.readEditTarget();
        this.superRequest = this.editTarget
          ? { selected: await this.readFullLinks(this.editTarget.text), editable: true }
          : { selected: await this.readReadOnlySelection(), editable: false };
        // 選択が長すぎるときは始めない（選択なしの質問として進めると、見当違いの答えになる）
        if (this.superSelectionTooLong) {
          this.superRequest = null;
          this.emit("widget-notification", { type: "selection_too_long" });
          return;
        }
        this.superStartedAt = Date.now();
      }

      const startTime = performance.now();
      logger.audio.info("RecordingManager: doStart called", { mode });

      // 録音の途中でプリセットを切り替えても、この録音には始めたときのものを使う
      this.recordingPreset = await settingsService.getActivePreset();

      // 即時回答で {{clipboard}} を使うプリセットは、録音を始めたときのクリップボードを使う
      this.clipboardAtStart = undefined;
      if (
        mode !== "selection-edit" &&
        this.recordingPreset?.type === "answering" &&
        this.recordingPreset.formattingEnabled !== false &&
        this.recordingPreset.instructions.includes("{{clipboard}}")
      ) {
        try {
          this.clipboardAtStart = clipboard.readText().slice(0, 8000);
        } catch {
          this.clipboardAtStart = undefined;
        }
      }

      // 録音を始めたときの入力先（アプリ名、入力欄の前後の文章）を読み取っておく。整形とスーパーモードで使う
      this.contextAtStart = this.serviceManager
        .getService("nativeBridge")
        .refreshAccessibilityContext()
        .then((context) => {
          const around = getAppSurroundings(context);
          // 調査用（内容は書かない）。どのアプリで前後の文章を読めるかを、文字数だけで確かめる
          logger.audio.info("Context: surroundings read", {
            app: context?.application?.name,
            role: context?.focusedElement?.role,
            before: around.textBefore?.length ?? 0,
            after: around.textAfter?.length ?? 0,
            title: around.windowTitle?.length ?? 0,
          });
          return context;
        });

      // Move widget to current cursor display before recording starts
      const windowManager = this.serviceManager.getService("windowManager");
      windowManager.moveWidgetToCursorDisplay();

      // Sync state broadcast
      this.setState("starting");
      this.setMode(mode);
      this.terminationCode = null;
      this.firstChunkReceived = false;
      this.recordingStartedAt = performance.now();
      this.recordingStoppedAt = null;
      this.audioChunks = [];

      const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
      this.currentSessionId = `session-${timestamp}`;
      this.setState("recording");

      this.startNoAudioTimer();
      this.startMaxDurationTimer();

      // Async init inside mutex
      this.initPromise = this.initializeSession();
      await this.initPromise;

      const totalDuration = performance.now() - startTime;
      logger.audio.info("Recording started", {
        sessionId: this.currentSessionId,
        duration: `${totalDuration.toFixed(2)}ms`,
      });
    });
  }

  /**
   * Initialize session asynchronously
   * No file operations here - chunks accumulate in memory
   */
  private async initializeSession(): Promise<void> {
    try {
      // Reset VAD state for fresh speech detection
      const vadService = this.serviceManager.getService("vadService");
      vadService.reset();

      const nativeBridge = this.serviceManager.getService("nativeBridge");

      // Get sound setting
      const settingsService = this.serviceManager.getService("settingsService");
      const preferences = await settingsService.getPreferences();
      const playSound = preferences.soundEnabled;

      // 開始音はすぐ鳴らす。マイクが開くと OS が他の音を絞る（エコー除去の働き）ので、
      // 待ってから鳴らすと聞こえない。効果音が短いのもそのため
      // 録音中にほかの音を消すかは設定で選べる（ミーティング中は相手の声を聞いていたい、など）。
      // 消さないときも、開始音はこの呼び出しで鳴らす
      const mute = preferences.muteWhileRecording;
      // AWAIT mute to ensure it completes before mutex releases
      if (mute || playSound) await nativeBridge.call("muteSystemAudio", { playSound, mute });
    } catch (error) {
      logger.audio.error("Failed to initialize session", { error });
    }
  }

  /**
   * End recording - unified method for stop and cancel
   * @param code - null for normal stop, or cancellation code
   */
  private async endRecording(
    code: TerminationCode | null = null,
  ): Promise<void> {
    await this.lifecycleMutex.runExclusive(async () => {
      if (this.recordingState !== "recording") {
        logger.audio.warn("Cannot end recording - not recording", {
          currentState: this.recordingState,
        });
        return;
      }

      // Wait for init to complete
      if (this.initPromise) {
        await this.initPromise;
        this.initPromise = null;
      }

      const sessionId = this.currentSessionId;

      logger.audio.info("Ending recording", { sessionId, code });

      // Set termination code and timestamps
      this.terminationCode = code;
      this.recordingStoppedAt = performance.now();

      // State transition first - signals worklet to stop and send final chunk
      this.setState("stopping");
      this.clearTimers();
      this.recordingInitiatedAt = null;
      if (this.recordingMode !== "selection-edit") this.setMode("idle");

      // Restore audio after state change (can happen while final chunk is in flight)
      try {
        const nativeBridge = this.serviceManager.getService("nativeBridge");
        const settingsService = this.serviceManager.getService("settingsService");
        const preferences = await settingsService.getPreferences();
        // Pass isCancelled to play cancel sound instead of rec-stop sound
        const isCancelled = code !== null && code !== "dismissed";
        const playSound = preferences.soundEnabled;
        await nativeBridge.call("restoreSystemAudio", { isCancelled, playSound });
      } catch (error) {
        logger.main.warn("Failed to restore system audio", { error });
      }

      // Cancel streaming for cancel codes (not null, not dismissed)
      if (code && code !== "dismissed" && sessionId) {
        try {
          const transcriptionService = this.serviceManager.getService(
            "transcriptionService",
          );
          await transcriptionService.cancelStreamingSession(sessionId);
        } catch (error) {
          logger.audio.warn("Failed to cancel streaming session", { error });
        }
      }

      // Safety timeout for stuck state - only set if final chunk hasn't already started processing
      // (final chunk can arrive before endRecording finishes due to async worklet signaling)
      if (!this.finalChunkProcessing) {
        this.stuckStateTimer = setTimeout(() => {
          if (this.recordingState === "stopping" && !this.finalChunkProcessing) {
            logger.audio.warn("No final chunk received, forcing idle");
            this.forceIdle();
          }
        }, STUCK_STATE_TIMEOUT);
      }
    });
  }

  // ═══════════════════════════════════════════════════════════════════
  // CHUNK PROCESSING
  // ═══════════════════════════════════════════════════════════════════

  private async handleAudioChunk(
    chunk: Float32Array,
    isFinalChunk: boolean,
  ): Promise<void> {
    // Only process if recording or stopping
    if (
      this.recordingState !== "recording" &&
      this.recordingState !== "stopping"
    ) {
      logger.audio.debug("Discarding audio chunk - not in active state", {
        state: this.recordingState,
        isFinalChunk,
      });
      return;
    }

    // Wait for async init to complete
    if (this.initPromise) {
      await this.initPromise;
    }

    // Track first chunk for no-audio detection
    if (!this.firstChunkReceived && chunk.length > 0) {
      this.firstChunkReceived = true;
      this.clearNoAudioTimer();
      logger.audio.info("First audio chunk received");
    }

    // Handle final chunk
    if (isFinalChunk) {
      // Add final chunk to buffer before processing (it may contain audio data)
      if (chunk.length > 0) {
        this.audioChunks.push(chunk);

        // Also send to transcription if we have a session and not terminated
        if (this.currentSessionId && !this.terminationCode) {
          try {
            const transcriptionService = this.serviceManager.getService(
              "transcriptionService",
            );
            await transcriptionService.processStreamingChunk({
              sessionId: this.currentSessionId,
              audioChunk: chunk,
              superMode: this.recordingMode === "selection-edit" && Boolean(this.superRequest?.selected.trim()),
              preset: this.recordingPreset,
              recordingStartedAt: this.recordingStartedAt || undefined,
            });
          } catch (error) {
            logger.audio.error("Error processing final chunk:", error);
          }
        }
      }
      await this.handleFinalChunk();
      return;
    }

    // Only accumulate during recording (not stopping)
    if (this.recordingState !== "recording") {
      return;
    }

    const sessionId = this.currentSessionId;
    if (!sessionId || chunk.length === 0) {
      return;
    }

    // Accumulate in memory
    this.audioChunks.push(chunk);

    // Stream to transcription (skip if terminated)
    if (!this.terminationCode) {
      try {
        const transcriptionService = this.serviceManager.getService(
          "transcriptionService",
        );
        await transcriptionService.processStreamingChunk({
          sessionId,
          audioChunk: chunk,
          superMode: this.recordingMode === "selection-edit" && Boolean(this.superRequest?.selected.trim()),
          preset: this.recordingPreset,
          recordingStartedAt: this.recordingStartedAt || undefined,
        });
      } catch (error) {
        logger.audio.error("Error processing chunk:", error);
      }
    }
  }

  /**
   * Handle the final chunk - unified termination logic
   */
  private async handleFinalChunk(): Promise<void> {
    // Mark that final chunk processing has started - prevents stuck timer from firing
    this.finalChunkProcessing = true;

    // Clear stuck state timer
    if (this.stuckStateTimer) {
      clearTimeout(this.stuckStateTimer);
      this.stuckStateTimer = null;
    }

    if (this.recordingState !== "stopping") {
      logger.audio.debug("Unexpected state in handleFinalChunk", {
        state: this.recordingState,
      });
      return;
    }

    const sessionId = this.currentSessionId || "";
    const chunks = this.audioChunks;
    const code = this.terminationCode;

    // CANCELLED (quick_release, no_audio, error) - discard buffer
    if (code && code !== "dismissed") {
      logger.audio.info("Recording cancelled", {
        code,
        chunksDiscarded: chunks.length,
      });

      this.emit("recording-cancelled", { sessionId, code });
      this.audioChunks = [];
      this.resetSessionState();
      this.setState("idle");
      return;
    }

    // 録音した音声はファイルに保存しない（文字起こしに使ったらメモリから捨てる）
    const audioFilePath: string | null = null;
    this.audioChunks = [];

    // DISMISSED - skip transcription
    if (code === "dismissed") {
      // Cancel streaming session to prevent memory leak and audio bleed
      try {
        const transcriptionService = this.serviceManager.getService(
          "transcriptionService",
        );
        await transcriptionService.cancelStreamingSession(sessionId);
      } catch (error) {
        logger.audio.warn("Failed to cancel streaming session", { error });
      }

      this.emit("transcription-dismissed", { sessionId, audioFilePath });
      logger.audio.info("Recording dismissed", {
        audioFilePath,
      });
      this.resetSessionState();
      this.setState("idle");
      return;
    }

    // NORMAL - get transcription and paste
    let result = "";
    try {
      const transcriptionService = this.serviceManager.getService(
        "transcriptionService",
      );
      result = await transcriptionService.finalizeSession({
        sessionId,
        audioFilePath: audioFilePath || undefined,
        superMode: this.superRequest ?? undefined,
        contextAtStart: this.contextAtStart,
        clipboardText: this.clipboardAtStart,
        recordingStartedAt: this.recordingStartedAt || undefined,
        recordingStoppedAt: this.recordingStoppedAt || undefined,
      });
    } catch (error) {
      logger.audio.error("Failed to get final transcription", { error });
      await this.serviceManager.getService("transcriptionService").cancelStreamingSession(sessionId);
      // 失敗すると何も起きないように見えるので、理由を知らせる（API キーが原因なら、何を直せばよいかを出す）
      const kind = classifyOpenAIError(error);
      this.emit("widget-notification", {
        type: kind === "api_error" && this.superRequest ? "super_failed" : kind,
      });
    }

    logPerformance("streaming transcription complete", Date.now(), {
      sessionId,
      resultLength: result?.length || 0,
    });

    const superRequest = this.superRequest;
    if (this.editTarget && superRequest?.demo !== undefined) this.editTarget.demo = superRequest.demo;
    if (result && superRequest && superRequest.kind !== "edit") {
      // スーパーモードの質問・調べもの: 入力先には何も貼り付けない
      const url = superRequest.kind === "open" ? safeExternalUrl(superRequest.url) : null;
      if (url) {
        logger.audio.info("Super mode: opening a page", { host: new URL(url).hostname });
        await shell.openExternal(url).catch((error) =>
          logger.audio.warn("Super mode: failed to open the page", { error }));
      }
      // 参照元をカードに出す（最大3つ）。開けるのは https のページだけ
      const sources = url ? [] : (Array.isArray(superRequest.sources) ? superRequest.sources : [])
        .flatMap((source) => {
          // url が空のものは、開くページのない参照元（検索機能に内蔵の天気データなど）。名前だけ出す
          const href = source?.url ? safeExternalUrl(source.url) : "";
          return href !== null && typeof source?.title === "string" && source.title
            ? [{ title: source.title.slice(0, 80), url: href }] : [];
        })
        .slice(0, 3);
      this.emit("super-result", { kind: url ? "open" : "answer", text: result, sources });
    } else if (result) {
      const settingsService = this.serviceManager.getService("settingsService");
      const preferences = await settingsService.getPreferences();

      let shouldPaste = false;
      let remoteTarget = false;

      if (preferences.autoPasteEnabled) {
        // Get fresh accessibility context to check if cursor is in an editable field
        try {
          const nativeBridge = this.serviceManager.getService("nativeBridge");
          const freshContext = await nativeBridge.call(
            "getAccessibilityContext",
            { editableOnly: !!this.editTarget },
          );
          const focusedElement = freshContext?.context?.focusedElement;

          const metrics = freshContext?.context?.metrics;

          logger.audio.info("Accessibility context for paste decision", {
            hasContext: !!freshContext?.context,
            application: freshContext?.context?.application?.name,
            focusedRole: focusedElement?.role,
            focusedSubrole: focusedElement?.subrole,
            isEditable: focusedElement?.isEditable,
            isFocused: focusedElement?.isFocused,
            textMarkerSucceeded: metrics?.textMarkerSucceeded,
          });

          // Check role directly - isEditable can be true for non-input elements
          // due to AXValue attribute presence check in native helper
          const editableRoles = new Set([
            "AXTextField",
            "AXTextArea",
            "AXComboBox",
          ]);
          const editableSubroles = new Set([
            "AXSecureTextField",
            "AXSearchField",
          ]);
          const isNativeTextInput =
            (focusedElement?.role &&
              editableRoles.has(focusedElement.role)) ||
            (focusedElement?.subrole &&
              editableSubroles.has(focusedElement.subrole));

          // For AXWebArea (Electron/browser apps), isEditable is unreliable
          // (entire web view can report editable even for non-input content).
          // Use textMarkerSucceeded as a reliable indicator that the user is
          // actually in a text editing area within the web content.
          const isWebEditable =
            focusedElement?.role === "AXWebArea" &&
            metrics?.textMarkerSucceeded === true;

          // 遠隔操作アプリ・仮想マシンでは、相手側の入力欄がこちらからは見えない。
          // 入力欄かどうかの確認を飛ばして貼り付ける（選択文の編集は対象外）
          remoteTarget = !this.editTarget && isRemoteDesktopApp(freshContext?.context);

          if (this.editTarget) {
            shouldPaste = matchesEditTarget(this.editTarget, freshContext);
          } else shouldPaste = !!(isNativeTextInput || isWebEditable || remoteTarget) && focusedElement?.subrole !== "AXSecureTextField"; // パスワード欄には貼り付けない

          logger.audio.info("Paste decision", {
            isNativeTextInput,
            isWebEditable,
            remoteTarget,
            shouldPaste,
          });
        } catch (error) {
          logger.audio.warn(
            "Failed to get accessibility context for paste decision, falling back to panel",
            { error: error instanceof Error ? error.message : String(error) },
          );
          shouldPaste = false;
        }
      }

      if (shouldPaste) {
        // 選択文の書き換えで、結果が「元の文章＋続き」なら、続きだけを末尾に足す（メンションやリンクを壊さない）
        const added = this.editTarget && superRequest?.selected && process.platform === "darwin"
          ? appendedPart(superRequest.selected, result) : null;
        if (added !== null && !added.trim()) {
          logger.audio.info("Super mode: nothing to add, selection left as is");
        } else if (added !== null) {
          logger.audio.info("Super mode: appending after the selection", { added: added.length });
          if (!await this.tryPasteTranscription(added, false, false, true)) this.emit("paste-fallback", result);
        } else if (!await this.tryPasteTranscription(result, remoteTarget, !!this.editTarget && containsLink(result))) this.emit("paste-fallback", result);
      } else {
        logger.audio.info("Showing paste-fallback panel", {
          textLength: result.length,
          autoPasteEnabled: preferences.autoPasteEnabled,
        });
        this.emit("paste-fallback", result);
      }
    } else {
      // Check for empty transcript notification
      const sessionDurationMs =
        this.recordingStoppedAt && this.recordingStartedAt
          ? this.recordingStoppedAt - this.recordingStartedAt
          : 0;
      if (sessionDurationMs > 5000) {
        this.emit("widget-notification", { type: "empty_transcript" });
        logger.audio.info("Emitted widget notification", {
          type: "empty_transcript",
        });
      }
    }

    this.resetSessionState();
    this.setState("idle");
  }

  // ═══════════════════════════════════════════════════════════════════
  // DISMISS SUPPORT
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Dismiss the current recording (called during stopping state)
   * Saves audio file but skips transcription
   */
  public dismiss(): void {
    if (this.recordingState === "stopping") {
      this.terminationCode = "dismissed";
      logger.audio.info("Recording dismissed");
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // HELPER METHODS
  // ═══════════════════════════════════════════════════════════════════

  private isQuickAction(): boolean {
    if (!this.recordingInitiatedAt) return false;
    return Date.now() - this.recordingInitiatedAt < QUICK_PRESS_THRESHOLD;
  }

  private clearTimers(): void {
    if (this.maxDurationTimer) {
      clearTimeout(this.maxDurationTimer);
      this.maxDurationTimer = null;
    }
    if (this.cancelTimer) {
      clearTimeout(this.cancelTimer);
      this.cancelTimer = null;
    }
    if (this.noAudioTimer) {
      clearTimeout(this.noAudioTimer);
      this.noAudioTimer = null;
    }
    if (this.stuckStateTimer) {
      clearTimeout(this.stuckStateTimer);
      this.stuckStateTimer = null;
    }
  }

  private clearNoAudioTimer(): void {
    if (this.noAudioTimer) {
      clearTimeout(this.noAudioTimer);
      this.noAudioTimer = null;
    }
  }

  /** 上限の時間に達したら、ふつうに終了する（取り消しではないので、そこまでの内容は入力される）。 */
  private startMaxDurationTimer(): void {
    if (this.maxDurationTimer) clearTimeout(this.maxDurationTimer);
    const sessionId = this.currentSessionId;
    this.maxDurationTimer = setTimeout(() => {
      this.maxDurationTimer = null;
      if (this.recordingState !== "recording" || this.currentSessionId !== sessionId) return;
      logger.audio.info("Recording reached the maximum duration, ending", { minutes: MAX_RECORDING_MS / 60000 });
      this.emit("widget-notification", { type: "max_duration" });
      void this.endRecording();
    }, MAX_RECORDING_MS);
  }

  private startNoAudioTimer(): void {
    this.noAudioTimer = setTimeout(() => {
      if (this.recordingState === "recording" && !this.firstChunkReceived) {
        logger.audio.warn("No audio detected for 5 seconds");
        this.emit("no-audio-detected");
        this.emit("widget-notification", { type: "no_audio" });
        logger.audio.info("Emitted widget notification", { type: "no_audio" });
        this.endRecording("no_audio");
      }
    }, NO_AUDIO_TIMEOUT);
  }

  private async forceIdle(): Promise<void> {
    logger.audio.warn("Forcing idle due to stuck state");

    // Cancel streaming session if one exists to prevent memory leak and audio bleed
    if (this.currentSessionId) {
      try {
        const transcriptionService = this.serviceManager.getService(
          "transcriptionService",
        );
        await transcriptionService.cancelStreamingSession(
          this.currentSessionId,
        );
      } catch (error) {
        logger.audio.warn("Failed to cancel streaming session", { error });
      }
    }

    this.audioChunks = [];
    this.resetSessionState();
    this.setState("idle");
  }

  private resetSessionState(): void {
    this.contextAtStart = undefined;
    this.clipboardAtStart = undefined;
    this.recordingPreset = undefined;
    this.editTarget = null;
    this.superRequest = null;
    this.currentSessionId = null;
    this.initPromise = null;
    this.firstChunkReceived = false;
    this.finalChunkProcessing = false;
    this.recordingInitiatedAt = null;
    this.recordingMode = "idle";
    this.audioChunks = [];
    this.terminationCode = null;
    this.clearTimers();
  }

  /**
   * Try to paste transcription to the active application.
   * Returns true if paste succeeded, false if it failed (caller should show fallback panel).
   */
  private async tryPasteTranscription(transcription: string, remote = false, deleteSelection = false, moveToSelectionEnd = false): Promise<boolean> {
    if (!transcription || typeof transcription !== "string") {
      logger.main.warn("Invalid transcription, not pasting");
      return false;
    }

    const PASTE_TIMEOUT = 5000; // 5 seconds timeout

    try {
      const nativeBridge = this.serviceManager.getService("nativeBridge");
      const settingsService = this.serviceManager.getService("settingsService");
      const preferences = await settingsService.getPreferences();
      const playSound = preferences.soundEnabled;

      logger.main.info("Pasting transcription to active application", {
        textLength: transcription.length,
      });

      if (nativeBridge) {
        // Wrap pasteText call with timeout to prevent freeze
        const pastePromise = nativeBridge.call("pasteText", {
          transcript: transcription,
          playSound,
          ...(remote && { remote: true }),
          ...(deleteSelection && { deleteSelection: true }),
          ...(moveToSelectionEnd && { moveToSelectionEnd: true }),
        });

        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => {
            reject(new Error("Paste operation timed out"));
          }, PASTE_TIMEOUT);
        });

        const pasteResult = await Promise.race([pastePromise, timeoutPromise]);
        if (pasteResult?.success) {
          return true;
        }

        logger.main.warn("pasteText returned failure", {
          message: pasteResult?.message,
        });
        return false;
      }
      return false;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);

      logger.main.warn("Failed to paste transcription", {
        error: errorMessage,
      });

      return false;
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // IPC HANDLERS
  // ═══════════════════════════════════════════════════════════════════

  private setupIPCHandlers(): void {
    // Handle audio data chunks from renderer
    ipcMain.handle(
      "audio-data-chunk",
      async (_event, chunk: ArrayBuffer, isFinalChunk: boolean) => {
        if (!(chunk instanceof ArrayBuffer)) {
          logger.audio.error("Received invalid audio chunk type", {
            type: typeof chunk,
          });
          throw new Error("Invalid audio chunk type received.");
        }

        // Convert ArrayBuffer back to Float32Array
        const float32Array = new Float32Array(chunk);
        logger.audio.debug("Received audio chunk", {
          samples: float32Array.length,
          isFinalChunk,
        });

        await this.handleAudioChunk(float32Array, isFinalChunk);
      },
    );
  }

  // ═══════════════════════════════════════════════════════════════════
  // PUBLIC API (for tRPC routers)
  // ═══════════════════════════════════════════════════════════════════

  /**
   * Signal to start recording (called from tRPC)
   */
  public async signalStart(): Promise<void> {
    if (this.recordingState === "idle") {
      this.recordingInitiatedAt = Date.now();
      await this.doStart("hands-free");
    }
  }

  /**
   * Signal to stop recording (called from tRPC)
   */
  public async signalStop(): Promise<void> {
    if (this.recordingState === "recording") {
      await this.endRecording();
    }
  }

  /**
   * Signal to cancel recording (called from tRPC)
   */
  public async signalCancel(): Promise<void> {
    if (this.recordingState === "recording") {
      logger.audio.info("User cancelled recording via UI");
      await this.endRecording("quick_release");
    }
  }

  // Clean up resources
  async cleanup(): Promise<void> {
    this.clearTimers();

    // Stop recording if active
    if (this.recordingState === "recording") {
      await this.endRecording();
    }

    // Clear any active session
    this.resetSessionState();
    this.setState("idle");
  }
}
