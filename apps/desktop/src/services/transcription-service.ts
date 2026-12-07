import type { GetAccessibilityContextResult } from "@surasura/types";
import { classifyOpenAIError, notifyOpenAI } from "./openai-error";
import { getAppSurroundings, getAppTarget, getContextTerms } from "./app-target";
import { appFormat } from "./app-format";
import type { SuperModeRequest } from "./selection-edit";
import { openAISuperCall, runSuperWithFallback, SUPER_MODE_MODEL, SUPER_MODE_MODELS } from "./super-mode";
import {
  PipelineContext,
  StreamingPipelineContext,
  StreamingSession,
  TranscriptionProvider,
  FormattingProvider,
} from "../pipeline/core/pipeline-types";
import { createDefaultContext } from "../pipeline/core/context";
import { ProviderRegistry } from "../pipeline/core/provider-registry";
import { OpenAIWhisperProvider } from "../pipeline/providers/transcription/openai-whisper-provider";
import { OpenAIFormatter } from "../pipeline/providers/formatting/openai-formatter";
import { SettingsService } from "../services/settings-service";
import type { NativeBridge } from "./platform/native-bridge-service";
import type { OnboardingService } from "./onboarding-service";
import { createTranscription } from "../db/transcriptions";
import { getVocabulary, MAX_VOCABULARY_COUNT } from "../db/vocabulary";
import { logger } from "../main/logger";
import { v4 as uuid } from "uuid";
import { VADService } from "./vad-service";
import { Mutex } from "async-mutex";
import { dialog, clipboard } from "electron";

/**
 * Service for audio transcription and optional formatting
 */
export class TranscriptionService {
  private registry: ProviderRegistry;
  private openaiWhisperProvider: OpenAIWhisperProvider;
  private currentProvider: TranscriptionProvider | null = null;
  private streamingSessions = new Map<string, StreamingSession>();
  private vadService: VADService | null;
  private settingsService: SettingsService;
  private vadMutex: Mutex;
  private transcriptionMutex: Mutex;
  private lastTranscription: string | null = null;
  private formatterCache = new Map<string, OpenAIFormatter>();
  private formatterKey: string | null = null;

  constructor(
    vadService: VADService,
    settingsService: SettingsService,
    private nativeBridge: NativeBridge | null,
    private onboardingService: OnboardingService | null,
  ) {
    this.registry = ProviderRegistry.getInstance();
    this.openaiWhisperProvider = new OpenAIWhisperProvider(settingsService);
    this.vadService = vadService;
    this.settingsService = settingsService;
    this.vadMutex = new Mutex();
    this.transcriptionMutex = new Mutex();

    // Register default providers
    this.registry.registerTranscriptionProvider(
      "openai-whisper",
      this.openaiWhisperProvider,
      { isDefault: true },
    );
  }

  /**
   * Select the appropriate transcription provider based on settings
   */
  private async selectProvider(): Promise<TranscriptionProvider> {
    // Get provider ID from pipeline settings (future: read from settings)
    const pipelineSettings = await this.settingsService.getPipelineSettings();
    const providerId =
      pipelineSettings?.transcriptionProviderId ?? "openai-whisper";

    // Try to get from registry
    const provider = this.registry.getTranscriptionProvider(providerId);
    if (provider) {
      this.currentProvider = provider;
      return provider;
    }

    // Fall back to default
    const defaultProvider = this.registry.getDefaultTranscriptionProvider();
    if (defaultProvider) {
      this.currentProvider = defaultProvider;
      return defaultProvider;
    }

    // Last resort: use the direct instance
    this.currentProvider = this.openaiWhisperProvider;
    return this.openaiWhisperProvider;
  }

  /**
   * Get a cached formatter instance, creating one if necessary
   */
  private getOrCreateFormatter(apiKey: string, modelId: string): OpenAIFormatter {
    // API キーを入れ直したら、古いキーを抱えたままの整形器は使わない
    if (this.formatterKey !== apiKey) {
      this.formatterCache.clear();
      this.formatterKey = apiKey;
    }
    const cacheKey = `${modelId}`;
    let formatter = this.formatterCache.get(cacheKey);

    if (!formatter) {
      formatter = new OpenAIFormatter(apiKey, modelId);
      this.formatterCache.set(cacheKey, formatter);
      logger.transcription.debug("Created new formatter instance", { modelId });
    }

    return formatter;
  }

  async initialize(): Promise<void> {
    // Check if OpenAI API is configured
    const isApiConfigured = await this.isApiConfigured();
    if (!isApiConfigured) {
      logger.transcription.info(
        "OpenAI API key not configured - transcription will require API key setup",
      );
      setTimeout(async () => {
        const onboardingCheck =
          await this.onboardingService?.checkNeedsOnboarding();
        if (!onboardingCheck?.needed) {
          dialog.showMessageBox({
            type: "warning",
            title: "APIキーが必要です",
            message: "OpenAI APIキーが設定されていません。",
            detail:
              "音声入力を使用するには、設定画面でOpenAI APIキーを設定してください。",
            buttons: ["OK"],
          });
        }
      }, 2000); // Delay to ensure windows are ready
    }

    logger.transcription.info("Transcription service initialized");
  }

  /**
   * Check if OpenAI API is configured
   */
  public async isApiConfigured(): Promise<boolean> {
    return this.openaiWhisperProvider.isApiConfigured();
  }

  /**
   * Process a single audio chunk in streaming mode
   * For finalization, use finalizeSession() instead
   */
  async processStreamingChunk(options: {
    sessionId: string;
    audioChunk: Float32Array;
    /** スーパーモードの録音で、文章を選んでいる（短い頼みごとを聞き取りやすくする） */
    superMode?: boolean;
    /** 録音を始めたときのプリセット */
    preset?: StreamingSession["preset"];
    recordingStartedAt?: number;
  }): Promise<string> {
    const { sessionId, audioChunk, recordingStartedAt } = options;

    // Run VAD on the audio chunk
    let speechProbability = 0;
    let isSpeaking = false;

    if (audioChunk.length > 0 && this.vadService) {
      // Acquire VAD mutex
      await this.vadMutex.acquire();
      try {
        // Pass Float32Array directly to VAD
        const vadResult = await this.vadService.processAudioFrame(audioChunk);

        speechProbability = vadResult.probability;
        isSpeaking = vadResult.isSpeaking;
      } finally {
        // Release VAD mutex - always release even on error
        this.vadMutex.release();
      }

      logger.transcription.debug("VAD result", {
        probability: speechProbability.toFixed(3),
        isSpeaking,
      });
    }

    // Acquire transcription mutex
    await this.transcriptionMutex.acquire();

    // Auto-create session if it doesn't exist
    let session = this.streamingSessions.get(sessionId);

    try {
      if (!session) {
        const context = await this.buildContext();
        const streamingContext: StreamingPipelineContext = {
          ...context,
          sessionId,
          isPartial: true,
          isFinal: false,
          accumulatedTranscription: [],
        };

        // Get accessibility context from NativeBridge
        streamingContext.sharedData.accessibilityContext =
          this.nativeBridge?.getAccessibilityContext() ?? null;

        session = {
          context: streamingContext,
          transcriptionResults: [],
          superMode: options.superMode,
          preset:
            options.preset === undefined
              ? await this.settingsService.getActivePreset()
              : options.preset,
          firstChunkReceivedAt: performance.now(),
          recordingStartedAt: recordingStartedAt,
        };

        this.streamingSessions.set(sessionId, session);

        logger.transcription.info("Started streaming session", {
          sessionId,
        });
      }

      // Direct frame to Whisper - it will handle aggregation and VAD internally
      const previousChunk =
        session.transcriptionResults.length > 0
          ? session.transcriptionResults[
              session.transcriptionResults.length - 1
            ]
          : undefined;
      const aggregatedTranscription = session.transcriptionResults.join("");

      // Get active preset for speech model override
      const currentPreset = session.preset;

      // Select the appropriate provider
      const provider = await this.selectProvider();

      // Transcribe chunk (flush is done separately in finalizeSession)
      const chunkTranscription = await provider.transcribe({
        audioData: audioChunk,
        speechProbability: speechProbability,
        context: {
          sessionId,
          vocabulary: session.context.sharedData.vocabulary,
          accessibilityContext: session.context.sharedData.accessibilityContext,
          previousChunk,
          aggregatedTranscription: aggregatedTranscription || undefined,
          language: session.context.sharedData.userPreferences?.language,
          superMode: session.superMode,
          speechModelOverride: currentPreset?.speechModelId,
        },
      });

      // Accumulate the result only if Whisper returned something
      // (it returns empty string while buffering)
      if (chunkTranscription.trim()) {
        session.transcriptionResults.push(chunkTranscription);
        logger.transcription.info("Whisper returned transcription", {
          sessionId,
          transcriptionLength: chunkTranscription.length,
          totalResults: session.transcriptionResults.length,
        });
      }

      logger.transcription.debug("Processed frame", {
        sessionId,
        frameSize: audioChunk.length,
        hadTranscription: chunkTranscription.length > 0,
      });
    } catch (error) {
      // 途中の区間の失敗は覚えておき、録音が終わったときに利用者に知らせる
      if (session) session.chunkError = error;
      throw error;
    } finally {
      // Release transcription mutex - always release even on error
      this.transcriptionMutex.release();
    }

    return session.transcriptionResults.join("");
  }

  /**
   * Cancel a streaming session without processing
   * Used when recording is cancelled (e.g., quick tap, accidental activation)
   */
  async cancelStreamingSession(sessionId: string): Promise<void> {
    if (this.streamingSessions.has(sessionId)) {
      // Acquire mutex to prevent race with processStreamingChunk
      await this.transcriptionMutex.acquire();
      try {
        // Clear provider buffers to prevent audio bleed into next session
        this.currentProvider?.reset();

        this.streamingSessions.delete(sessionId);
        logger.transcription.info("Streaming session cancelled", { sessionId });
      } finally {
        this.transcriptionMutex.release();
      }
    }
  }

  /**
   * Finalize a streaming session - flush provider, format, save to DB
   * Call this instead of processStreamingChunk with isFinal=true
   */
  async finalizeSession(options: {
    sessionId: string;
    audioFilePath?: string;
    /** スーパーモードの依頼。結果（kind・url・sources）はこのオブジェクトに書き戻す */
    superMode?: SuperModeRequest;
    /** 録音を始めたときの入力先（アプリ名、入力欄の前後の文章）。読み取りが済むのを待って使う */
    contextAtStart?: Promise<GetAccessibilityContextResult["context"] | null | undefined>;
    /** 録音を始めたときのクリップボード */
    clipboardText?: string;
    recordingStartedAt?: number;
    recordingStoppedAt?: number;
  }): Promise<string> {
    const { sessionId, audioFilePath, recordingStartedAt, recordingStoppedAt } =
      options;

    const session = this.streamingSessions.get(sessionId);
    if (!session) {
      logger.transcription.warn("No session found to finalize", { sessionId });
      return "";
    }

    // Update session timestamps
    session.finalizationStartedAt = performance.now();
    session.recordingStoppedAt = recordingStoppedAt;
    if (recordingStartedAt && !session.recordingStartedAt) {
      session.recordingStartedAt = recordingStartedAt;
    }

    // Get active preset to determine speech model and formatting settings
    const activePreset = session.preset;
    const presetConfig = await this.settingsService.getPresetConfig();

    // Flush provider to get any remaining buffered audio
    await this.transcriptionMutex.acquire();
    try {
      const previousChunk =
        session.transcriptionResults.length > 0
          ? session.transcriptionResults[
              session.transcriptionResults.length - 1
            ]
          : undefined;
      const aggregatedTranscription = session.transcriptionResults.join("");

      const provider = await this.selectProvider();
      const finalTranscription = await provider.flush({
        sessionId,
        vocabulary: session.context.sharedData.vocabulary,
        accessibilityContext: session.context.sharedData.accessibilityContext,
        previousChunk,
        aggregatedTranscription: aggregatedTranscription || undefined,
        language: session.context.sharedData.userPreferences?.language,
        formattingEnabled: false,
        superMode: session.superMode,
        speechModelOverride: activePreset?.speechModelId,
      });

      if (finalTranscription.trim()) {
        session.transcriptionResults.push(finalTranscription);
        logger.transcription.info("Whisper returned final transcription", {
          sessionId,
          transcriptionLength: finalTranscription.length,
          totalResults: session.transcriptionResults.length,
        });
      }
    } finally {
      this.transcriptionMutex.release();
    }

    let completeTranscription = session.transcriptionResults.join("");

    // Apply simple pre-formatting (handles Whisper leading space artifact)
    const preSelectionText =
      session.context.sharedData.accessibilityContext?.context?.textSelection
        ?.preSelectionText;
    completeTranscription = this.preFormatLocalTranscription(
      completeTranscription,
      preSelectionText,
    );

    // Discard Whisper prompt echoes. When the audio is silent / not captured /
    // effectively empty, the speech model tends to echo back its recognition
    // prompt (which contains the user's dictionary words). Treat a result that
    // consists solely of registered dictionary content as empty so we don't
    // paste vocabulary the user never spoke.
    if (this.isDictionaryEcho(completeTranscription, session)) {
      logger.transcription.info(
        "Discarding transcription: output is only dictionary content (prompt echo)",
        { sessionId, discardedLength: completeTranscription.length },
      );
      completeTranscription = "";
    }

    // 整形とスーパーモードには、録音を始めたときの入力先を使う。
    // （最初の音声区間が届いた時点では読み取りが終わっていないことがあり、前の録音の文脈が残っている）
    if (options.contextAtStart) {
      const context = await options.contextAtStart.catch(() => undefined);
      session.context.sharedData.accessibilityContext = context ? { context } : null;
    }
    session.clipboardText = options.clipboardText;

    // 途中の区間の認識に失敗していたら、文章が欠けていることを知らせる
    if (session.chunkError) notifyOpenAI(classifyOpenAIError(session.chunkError));

    // スーパーモード: プリセットの整形は行わず、発話を頼みごととして処理する
    if (options.superMode) {
      return this.finalizeSuperMode({
        sessionId,
        session,
        spoken: completeTranscription,
        request: options.superMode,
        audioFilePath,
      });
    }

    // Save raw transcription before formatting
    const rawTranscription = completeTranscription;

    let formattingDuration: number | undefined;

    logger.transcription.info("Finalizing streaming session", {
      sessionId,
      rawTranscriptionLength: completeTranscription.length,
      chunkCount: session.transcriptionResults.length,
    });

    // Fetch formatting status based on active preset
    let formattingUsed = false;
    let formattingModel: string | undefined;
    let formattingStatus: "success" | "failed" | "skipped" = "skipped";

    // Check if formatting is enabled for the active preset (default: true)
    const isFormattingEnabled = activePreset?.formattingEnabled !== false;

    if (!isFormattingEnabled) {
      logger.transcription.debug("Formatting skipped: disabled in preset", {
        presetName: activePreset?.name,
      });
    } else if (!completeTranscription.trim().length) {
      logger.transcription.debug("Formatting skipped: empty transcription");
    } else {
      // Determine model ID from preset or config
      const modelId =
        activePreset?.modelId ||
        presetConfig?.modelId ||
        (await this.settingsService.getDefaultLanguageModel()) ||
        "gpt-5-nano";

      // Use OpenAI formatter
      const openaiConfig = await this.settingsService.getOpenAIConfig();
      if (!openaiConfig?.apiKey) {
        logger.transcription.warn("Formatting skipped: OpenAI API key missing");
      } else {
        logger.transcription.info("Starting formatting", {
          sessionId,
          provider: "OpenAI",
          model: modelId,
          presetName: activePreset?.name,
        });

        // Use cached formatter instance
        const formatter = this.getOrCreateFormatter(openaiConfig.apiKey, modelId);
        const result = await this.formatWithProvider(
          formatter,
          sessionId,
          completeTranscription,
          session,
        );
        formattingModel = modelId;
        if (result) {
          completeTranscription = result.text;
          formattingDuration = result.duration;
          formattingUsed = true;
          formattingStatus = "success";
        } else {
          formattingStatus = "failed";
        }
      }
    }

    // Apply vocabulary replacements (final post-processing step)
    const replacements = session.context.sharedData.replacements;
    if (replacements.size > 0) {
      const beforeReplacements = completeTranscription;
      completeTranscription = this.applyReplacements(
        completeTranscription,
        replacements,
      );
      if (beforeReplacements !== completeTranscription) {
        logger.transcription.info("Applied vocabulary replacements", {
          sessionId,
          replacementCount: replacements.size,
          originalLength: beforeReplacements.length,
          newLength: completeTranscription.length,
        });
      }
    }

    // Save directly to database
    logger.transcription.info("Saving transcription with audio file", {
      sessionId,
      audioFilePath,
      hasAudioFile: !!audioFilePath,
    });

    await createTranscription({
      text: completeTranscription,
      rawText: formattingStatus !== "skipped" ? rawTranscription : undefined,
      language: session.context.sharedData.userPreferences?.language || "en",
      duration: session.context.sharedData.audioMetadata?.duration,
      speechModel: (await this.settingsService.getDefaultSpeechModel()) || "gpt-4o-transcribe",
      formattingModel,
      audioFile: audioFilePath,
      meta: {
        sessionId,
        source: session.context.sharedData.audioMetadata?.source,
        vocabularySize: session.context.sharedData.vocabulary?.length || 0,
        formattingStyle:
          session.context.sharedData.userPreferences?.formattingStyle,
        presetName: activePreset?.name,
        presetType: activePreset?.type,
        formattingStatus,
      },
    });

    this.streamingSessions.delete(sessionId);

    // Save as last transcription for paste-last feature
    if (completeTranscription.trim()) {
      this.lastTranscription = completeTranscription;
    }

    logger.transcription.info("Streaming session completed", { sessionId });
    return completeTranscription;
  }

  /**
   * スーパーモード: 発話と選択した文章から、書き換え・回答・ページを開く、のどれかを行う。
   * 結果の本文を返し、動作の種類（kind）などは request に書き戻す。失敗したら例外を投げる。
   */
  private async finalizeSuperMode({
    sessionId,
    session,
    spoken,
    request,
    audioFilePath,
  }: {
    sessionId: string;
    session: StreamingSession;
    spoken: string;
    request: SuperModeRequest;
    audioFilePath?: string;
  }): Promise<string> {
    if (!spoken.trim()) {
      this.streamingSessions.delete(sessionId);
      return "";
    }

    const openaiConfig = await this.settingsService.getOpenAIConfig();
    if (!openaiConfig?.apiKey) {
      throw new Error("OpenAI API key is not configured");
    }

    // 選択範囲のまわりの様子。入力が長くなりすぎないよう短く切る（カーソルに近い側を残す）
    const context = session.context.sharedData.accessibilityContext?.context;
    const app = getAppTarget(context);
    const surroundings = getAppSurroundings(context);
    const around: Record<string, string> = {
      ...(surroundings.windowTitle && { ウィンドウ名: surroundings.windowTitle }),
      ...(surroundings.textBefore?.trim() && {
        入力欄の直前の文章: surroundings.textBefore.slice(-600),
      }),
      ...(surroundings.textAfter?.trim() && {
        入力欄の直後の文章: surroundings.textAfter.slice(0, 200),
      }),
    };

    const startTime = performance.now();
    const chosen = await this.settingsService.getSuperModeModel();
    const superModel = (SUPER_MODE_MODELS as readonly string[]).includes(chosen ?? "") ? chosen! : SUPER_MODE_MODEL;
    const result = await runSuperWithFallback(openAISuperCall(openaiConfig.apiKey), openaiConfig.apiKey, {
      model: superModel,
      text: spoken,
      selected: request.selected,
      editable: request.editable,
      appName: app.name,
      format: appFormat(app.name, app.site),
      around,
    });
    if (!result || result.kind === "none") {
      throw new Error("Super mode returned no usable result");
    }

    request.kind = result.kind;
    request.url = result.url || undefined;
    request.sources = result.sources;

    logger.transcription.info("Super mode completed", {
      sessionId,
      model: superModel,
      kind: result.kind,
      hadSelection: Boolean(request.selected.trim()),
      editable: request.editable,
      searches: result.searches,
      rerouted: result.rerouted ?? false,
      durationMs: Math.round(performance.now() - startTime),
    });

    await createTranscription({
      text: result.text,
      rawText: spoken,
      language: session.context.sharedData.userPreferences?.language || "ja",
      duration: session.context.sharedData.audioMetadata?.duration,
      speechModel: (await this.settingsService.getDefaultSpeechModel()) || "gpt-4o-transcribe",
      formattingModel: superModel,
      audioFile: audioFilePath,
      meta: {
        sessionId,
        source: session.context.sharedData.audioMetadata?.source,
        vocabularySize: session.context.sharedData.vocabulary?.length || 0,
        presetName: "スーパーモード",
        presetType: "answering",
        formattingStatus: "success",
      },
    });

    this.streamingSessions.delete(sessionId);
    this.lastTranscription = result.text;
    return result.text;
  }

  /**
   * Get the last successful transcription
   */
  getLastTranscription(): string | null {
    return this.lastTranscription;
  }

  private async buildContext(): Promise<PipelineContext> {
    // Create default context
    const context = createDefaultContext(uuid());

    // Load dictation settings to get language preference
    const dictationSettings = await this.settingsService.getDictationSettings();
    if (dictationSettings) {
      context.sharedData.userPreferences.language =
        dictationSettings.selectedLanguage || "ja";
    }

    // Load vocabulary, replacements, and dictionary entries
    const vocabEntries = await getVocabulary({ limit: MAX_VOCABULARY_COUNT });
    for (const entry of vocabEntries) {
      // Always add word to vocabulary for Whisper hints
      context.sharedData.vocabulary.push(entry.word);

      // Build dictionary entry with readings
      const readings: string[] = [];
      if (entry.reading1) readings.push(entry.reading1);
      if (entry.reading2) readings.push(entry.reading2);
      if (entry.reading3) readings.push(entry.reading3);

      if (readings.length > 0) {
        context.sharedData.dictionaryEntries.push({
          word: entry.word,
          readings,
        });

        // Add readings as replacements for post-processing
        for (const reading of readings) {
          context.sharedData.replacements.set(reading, entry.word);
        }
      }

      // Legacy fallback: handle old isReplacement entries that haven't been migrated
      if (entry.isReplacement && entry.replacementWord) {
        context.sharedData.replacements.set(
          entry.word,
          entry.replacementWord,
        );
      }
    }

    return context;
  }

  /**
   * Simple pre-formatter for local Transcription models.
   * Handles leading space based on insertion context to avoid double spaces or unwanted leading whitespace.
   * Runs before LLM formatter (if configured) to ensure clean input.
   */
  private preFormatLocalTranscription(
    transcription: string,
    preSelectionText: string | null | undefined,
  ): string {
    if (!transcription.startsWith(" ")) {
      return transcription;
    }

    // Strip leading space only if previous text exists and ends with ASCII whitespace.
    // When there's no previous text (null/undefined/""), keep the leading space.
    const shouldStripLeadingSpace =
      preSelectionText !== undefined &&
      preSelectionText !== null &&
      (preSelectionText.length === 0 || /[ \t\r\n]$/.test(preSelectionText));

    return shouldStripLeadingSpace ? transcription.slice(1) : transcription;
  }

  /**
   * Detect whether a transcription consists solely of dictionary-registered
   * content (a Whisper "prompt echo").
   *
   * The recognition prompt sent to the speech model includes the user's
   * vocabulary so it can recognize those terms. On silent / empty / failed
   * audio the model often returns the prompt content verbatim instead of an
   * empty string. We strip every known dictionary token (words, readings and
   * replacement targets, length >= 2 to avoid over-matching) plus separators
   * and punctuation; if nothing meaningful remains, the result was just an echo
   * and should be discarded.
   */
  private isDictionaryEcho(
    text: string,
    session: StreamingSession,
  ): boolean {
    const stripSeparators = (s: string): string =>
      s.replace(/[\s、。，,.　・･,()（）「」『』:：;；!！?？\-ー~〜…]/g, "");

    const normalized = stripSeparators(text).toLowerCase();
    if (!normalized) {
      return false;
    }

    const { vocabulary, dictionaryEntries, replacements } =
      session.context.sharedData;

    // Collect every string the speech model could have echoed from the prompt.
    const candidates = new Set<string>();
    const add = (value?: string) => {
      if (!value) return;
      const n = stripSeparators(value).toLowerCase();
      if (n.length >= 2) candidates.add(n);
    };

    for (const word of vocabulary ?? []) add(word);
    for (const entry of dictionaryEntries ?? []) {
      add(entry.word);
      for (const reading of entry.readings ?? []) add(reading);
    }
    for (const [from, to] of replacements ?? []) {
      add(from);
      add(to);
    }

    // 画面上の固有名詞らしい語も認識のヒントに入れている。無音のときにそのまま返ってくることが
    // あるので、同じように捨てる。ただし画面の語を1つだけ話すことは普通にあるので（「Slack」など）、
    // 画面の語だけで捨てるのは、2語以上が並んでいるときに限る
    const dictionaryOnly = new Set(candidates);
    const contextTerms = getContextTerms(session.context.sharedData.accessibilityContext?.context)
      .map((term) => stripSeparators(term).toLowerCase())
      .filter((term) => term.length >= 2);
    for (const term of contextTerms) candidates.add(term);

    if (candidates.size === 0) {
      return false;
    }

    // Greedily remove dictionary tokens (longest first) from the normalized
    // text. If everything is consumed, the transcription was only dictionary
    // content.
    const sorted = [...candidates].sort((a, b) => b.length - a.length);
    let remaining = normalized;
    for (const candidate of sorted) {
      if (!remaining) break;
      remaining = remaining.split(candidate).join("");
    }

    if (remaining.length !== 0) return false;

    let withoutDictionary = normalized;
    for (const candidate of [...dictionaryOnly].sort((a, b) => b.length - a.length))
      withoutDictionary = withoutDictionary.split(candidate).join("");
    if (!withoutDictionary) return true;
    return contextTerms.filter((term) => normalized.includes(term)).length >= 2;
  }

  /**
   * Apply vocabulary replacements to transcription text.
   * For CJK readings (hiragana/katakana/kanji), uses simple string matching
   * since Unicode word boundaries don't work for Japanese text.
   * For non-CJK terms, uses word boundary matching to avoid partial replacements.
   * Longer patterns are replaced first to prevent substring conflicts.
   * Runs after LLM formatting as the final post-processing step.
   */
  private applyReplacements(
    text: string,
    replacements: Map<string, string>,
  ): string {
    if (replacements.size === 0 || !text) {
      return text;
    }

    let result = text;

    // Sort by length descending to replace longer patterns first
    const sortedEntries = [...replacements.entries()].sort(
      (a, b) => b[0].length - a[0].length,
    );

    for (const [word, replacement] of sortedEntries) {
      const escapedWord = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

      // CJK characters don't have word boundaries (no spaces between words),
      // so use simple case-insensitive matching for patterns containing CJK
      const containsCJK =
        /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(word);

      const regex = containsCJK
        ? new RegExp(escapedWord, "gi")
        : new RegExp(
            `(?<![\\p{L}\\p{N}])${escapedWord}(?![\\p{L}\\p{N}])`,
            "giu",
          );
      result = result.replace(regex, replacement);
    }

    return result;
  }

  private async formatWithProvider(
    provider: FormattingProvider,
    sessionId: string,
    text: string,
    session: StreamingSession,
  ): Promise<{ text: string; duration: number } | null> {
    const startTime = performance.now();
    const style = session.context.sharedData.userPreferences?.formattingStyle;

    // Get active preset for custom formatting instructions
    const activePreset = session.preset;

    // Get clipboard content for {{clipboard}} template variable
    let clipboardText: string | undefined = session.clipboardText;
    try {
      clipboardText ??= clipboard.readText();
    } catch (error) {
      logger.transcription.warn("Failed to read clipboard", { error });
    }

    try {
      const formattedText = await provider.format({
        text,
        context: {
          style,
          vocabulary: session.context.sharedData.vocabulary,
          dictionaryEntries: session.context.sharedData.dictionaryEntries,
          accessibilityContext: session.context.sharedData.accessibilityContext,
          clipboardText,
          previousChunk:
            session.transcriptionResults.length > 1
              ? session.transcriptionResults[
                  session.transcriptionResults.length - 2
                ]
              : undefined,
          aggregatedTranscription: text,
          preset: activePreset,
        },
      });

      const duration = performance.now() - startTime;

      logger.transcription.info("Text formatted successfully", {
        sessionId,
        originalLength: text.length,
        formattedLength: formattedText.length,
        formattingDuration: duration,
      });

      return { text: formattedText, duration };
    } catch (error) {
      logger.transcription.error("Formatting failed, using unformatted text", {
        sessionId,
        error,
      });
      // 整形されないまま貼り付けられる理由を知らせる（API キーが原因ならその内容、ほかは整形の失敗として）
      const kind = classifyOpenAIError(error);
      notifyOpenAI(kind === "api_error" ? "api_formatting_failed" : kind);
      return null;
    }
  }

  /**
   * Cleanup method
   */
  async dispose(): Promise<void> {
    await this.openaiWhisperProvider.dispose();
    this.formatterCache.clear();
    // VAD service is managed by ServiceManager
    logger.transcription.info("Transcription service disposed");
  }
}
