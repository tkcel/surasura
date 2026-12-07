import {
  TranscriptionProvider,
  TranscribeParams,
  TranscribeContext,
} from "../../core/pipeline-types";
import { logger } from "../../../main/logger";
import { SettingsService } from "../../../services/settings-service";
import { getContextTerms } from "../../../services/app-target";
import OpenAI from "openai";
import { notifyOpenAI } from "../../../services/openai-error";

// スーパーモードでよく使う頼みごと。認識のヒントとして渡す
const SUPER_MODE_HINT =
  "要約して、翻訳して、英語にして、敬語にして、丁寧にして、短くして、箇条書きにして、校正して、言い換えて、要点を教えて、どういう意味ですか。";

// gpt-transcribe を使えない API キーのときに使うモデル
const FALLBACK_SPEECH_MODEL = "gpt-4o-transcribe";

export class OpenAIWhisperProvider implements TranscriptionProvider {
  // gpt-transcribe が使えないとわかった API キー（キーを入れ直したら、もう一度新しいモデルを試す）
  private static unavailableForKey: string | null = null;

  readonly name = "openai-whisper";

  // Frame aggregation state
  private frameBuffer: Float32Array[] = [];
  private frameBufferSpeechProbabilities: number[] = [];
  private currentSilenceFrameCount = 0;

  // Configuration
  private readonly FRAME_SIZE = 512; // 32ms at 16kHz
  private readonly MAX_SILENCE_DURATION_MS = 3000; // Max silence before transcribing
  private readonly SAMPLE_RATE = 16000;
  private readonly IGNORE_FULLY_SILENT_CHUNKS = true;

  private settingsService: SettingsService;

  constructor(settingsService: SettingsService) {
    this.settingsService = settingsService;
  }

  /**
   * Check if OpenAI API is configured
   */
  async isApiConfigured(): Promise<boolean> {
    const openaiConfig = await this.settingsService.getOpenAIConfig();
    return !!openaiConfig?.apiKey;
  }

  /**
   * Process an audio chunk - buffers and conditionally transcribes
   * Uses VAD result directly without additional threshold processing
   */
  async transcribe(params: TranscribeParams): Promise<string> {
    const { audioData, speechProbability = 1, context } = params;

    // Add frame to buffer with speech probability
    this.frameBuffer.push(audioData);
    this.frameBufferSpeechProbabilities.push(speechProbability);

    // Use VAD's speech probability directly - low probability indicates silence
    // VADService already applies its own threshold logic
    const isSpeech = speechProbability > 0;

    logger.transcription.debug(
      `Frame received - SpeechProb: ${speechProbability.toFixed(3)}, Buffer size: ${this.frameBuffer.length}, Silence count: ${this.currentSilenceFrameCount}`,
    );

    // Handle speech/silence logic based on VAD result
    if (isSpeech) {
      this.currentSilenceFrameCount = 0;
    } else {
      this.currentSilenceFrameCount++;
    }

    // Only transcribe if speech/silence patterns indicate we should
    if (!this.shouldTranscribe()) {
      return "";
    }

    return this.doTranscription(context);
  }

  /**
   * Flush any buffered audio and return transcription
   * Called at the end of a recording session
   */
  async flush(context: TranscribeContext): Promise<string> {
    if (this.frameBuffer.length === 0) {
      return "";
    }

    return this.doTranscription(context);
  }

  /**
   * Shared transcription logic - aggregates buffer, calls OpenAI Whisper API
   */
  private async doTranscription(context: TranscribeContext): Promise<string> {
    try {
      const isAllSilent = this.isAllSilent();

      // Aggregate buffered frames
      const aggregatedAudio = this.aggregateFrames();

      // Clear buffers immediately after aggregation
      this.reset();

      if (isAllSilent && this.IGNORE_FULLY_SILENT_CHUNKS) {
        logger.transcription.debug("Skipping transcription - all silent");
        return "";
      }

      logger.transcription.debug(
        `Starting OpenAI Whisper transcription of ${aggregatedAudio.length} samples (${((aggregatedAudio.length / this.SAMPLE_RATE) * 1000).toFixed(0)}ms)`,
      );

      // Get OpenAI API key
      const openaiConfig = await this.settingsService.getOpenAIConfig();
      if (!openaiConfig?.apiKey) {
        throw new Error("OpenAI API key is not configured");
      }

      // Convert Float32Array to WAV format
      const wavBuffer = this.float32ToWav(aggregatedAudio);

      // Get speech model from preset override, or use default
      const requestedModel = context.speechModelOverride || "gpt-transcribe";
      // API キーのプロジェクトで gpt-transcribe が使えないとわかったら、以前のモデルで続ける
      const speechModel =
        requestedModel === "gpt-transcribe" &&
        OpenAIWhisperProvider.unavailableForKey === openaiConfig.apiKey
          ? FALLBACK_SPEECH_MODEL
          : requestedModel;
      const language = context.language !== "auto" ? context.language : undefined;
      const prompt = this.generateRecognitionPrompt(context);

      const viaSdk = async (model: string) => {
        const openai = new OpenAI({ apiKey: openaiConfig.apiKey });
        const audioFile = new File([wavBuffer], "audio.wav", { type: "audio/wav" });
        return openai.audio.transcriptions.create({ file: audioFile, model, language, prompt });
      };

      let response: { text?: string };
      if (speechModel === "gpt-transcribe") {
        // gpt-transcribe は language の代わりに languages[] を受け取る（社員版のサーバーと同じ呼び方）
        const form = new FormData();
        form.set("model", speechModel);
        if (prompt) form.set("prompt", prompt.slice(0, 1024));
        if (language) form.append("languages[]", language);
        form.set("file", new Blob([wavBuffer], { type: "audio/wav" }), "speech.wav");
        const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
          method: "POST",
          headers: { Authorization: "Bearer " + openaiConfig.apiKey },
          body: form,
          signal: AbortSignal.timeout(120000),
        });
        if (res.ok) {
          response = (await res.json()) as { text?: string };
        } else {
          const body = (await res.json().catch(() => null)) as {
            error?: { code?: string; type?: string };
          } | null;
          const code = body?.error?.code ?? body?.error?.type ?? "";
          if (code !== "model_not_found") throw new Error(`${res.status} ${code}`.trim());
          // このキーでは新しいモデルを使えない。以前のモデルでやり直し、以後もそちらを使う
          logger.transcription.warn("gpt-transcribe is not available for this API key, falling back", {
            fallback: FALLBACK_SPEECH_MODEL,
          });
          OpenAIWhisperProvider.unavailableForKey = openaiConfig.apiKey;
          notifyOpenAI("api_model_fallback");
          response = await viaSdk(FALLBACK_SPEECH_MODEL);
        }
      } else {
        response = await viaSdk(speechModel);
      }

      const text = response.text || "";

      logger.transcription.debug(
        `OpenAI Whisper transcription completed, length: ${text.length}`,
      );

      return text;
    } catch (error) {
      logger.transcription.error("OpenAI Whisper transcription failed:", error);
      throw new Error(`OpenAI Whisper transcription failed: ${error}`);
    }
  }

  /**
   * Clear internal buffers without transcribing
   */
  reset(): void {
    this.frameBuffer = [];
    this.frameBufferSpeechProbabilities = [];
    this.currentSilenceFrameCount = 0;
  }

  private shouldTranscribe(): boolean {
    const bufferDurationMs =
      ((this.frameBuffer.length * this.FRAME_SIZE) / this.SAMPLE_RATE) * 1000;
    const silenceDurationMs =
      ((this.currentSilenceFrameCount * this.FRAME_SIZE) / this.SAMPLE_RATE) *
      1000;

    // If we have speech and then significant silence, transcribe
    if (
      this.frameBuffer.length > 0 &&
      silenceDurationMs > this.MAX_SILENCE_DURATION_MS
    ) {
      logger.transcription.debug(
        `Transcribing due to ${silenceDurationMs}ms of silence`,
      );
      return true;
    }

    // If buffer is too large (e.g., 30 seconds), transcribe anyway
    if (bufferDurationMs > 30000) {
      logger.transcription.debug(
        `Transcribing due to buffer size: ${bufferDurationMs}ms`,
      );
      return true;
    }

    logger.transcription.debug("Not transcribing", {
      bufferDurationMs,
      silenceDurationMs,
      frameBufferLength: this.frameBuffer.length,
      silenceFrameCount: this.currentSilenceFrameCount,
    });

    return false;
  }

  private aggregateFrames(): Float32Array {
    const totalLength = this.frameBuffer.reduce(
      (sum, frame) => sum + frame.length,
      0,
    );
    const aggregated = new Float32Array(totalLength);

    let offset = 0;
    for (const frame of this.frameBuffer) {
      aggregated.set(frame, offset);
      offset += frame.length;
    }

    return aggregated;
  }

  private isAllSilent(): boolean {
    const bufferDurationMs =
      ((this.frameBuffer.length * this.FRAME_SIZE) / this.SAMPLE_RATE) * 1000;
    const silenceDurationMs =
      ((this.currentSilenceFrameCount * this.FRAME_SIZE) / this.SAMPLE_RATE) *
      1000;

    return bufferDurationMs === silenceDurationMs;
  }

  /**
   * Convert Float32Array audio data to WAV format
   */
  private float32ToWav(samples: Float32Array): ArrayBuffer {
    const numChannels = 1;
    const sampleRate = this.SAMPLE_RATE;
    const bitsPerSample = 16;
    const bytesPerSample = bitsPerSample / 8;
    const blockAlign = numChannels * bytesPerSample;
    const byteRate = sampleRate * blockAlign;
    const dataSize = samples.length * bytesPerSample;
    const bufferSize = 44 + dataSize;

    const buffer = new ArrayBuffer(bufferSize);
    const view = new DataView(buffer);

    // WAV header
    this.writeString(view, 0, "RIFF");
    view.setUint32(4, bufferSize - 8, true);
    this.writeString(view, 8, "WAVE");
    this.writeString(view, 12, "fmt ");
    view.setUint32(16, 16, true); // fmt chunk size
    view.setUint16(20, 1, true); // audio format (PCM)
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitsPerSample, true);
    this.writeString(view, 36, "data");
    view.setUint32(40, dataSize, true);

    // Convert float samples to 16-bit PCM
    let offset = 44;
    for (let i = 0; i < samples.length; i++) {
      const sample = Math.max(-1, Math.min(1, samples[i]));
      const int16 = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, int16, true);
      offset += 2;
    }

    return buffer;
  }

  private writeString(view: DataView, offset: number, string: string): void {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  }

  /**
   * 音声認識プロンプトを生成
   * 辞書の単語と前回までの認識結果を含めることで認識精度を向上させる
   */
  private generateRecognitionPrompt(context: TranscribeContext): string {
    // 画面上の固有名詞らしい語（入力欄の前後の文章とウィンドウ名から拾う）。
    // ヒント全体が 1024 字に収まるよう、辞書の分を詰める
    const terms = getContextTerms(context.accessibilityContext?.context).join(", ");
    const prompt = [
      // スーパーモードの短い頼みごとは、音の似た語に聞き間違えられやすい（「要約して」→「予約して」）
      context.superMode && SUPER_MODE_HINT,
      context.vocabulary
        ?.join(", ")
        .slice(0, 700 - terms.length - (context.superMode ? SUPER_MODE_HINT.length : 0)),
      terms,
      context.aggregatedTranscription?.slice(-300),
    ]
      .filter(Boolean)
      .join(" ");
    logger.transcription.debug(`Generated recognition prompt length: ${prompt.length}`);

    return prompt;
  }

  async dispose(): Promise<void> {
    this.reset();
    logger.transcription.info("OpenAI Whisper provider disposed");
  }
}
