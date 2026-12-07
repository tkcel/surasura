/**
 * Core pipeline types - Simple interfaces without over-engineering
 */

// Re-export context types from dedicated file
import { PipelineContext, DictionaryEntry } from "./context";
import { GetAccessibilityContextResult } from "@surasura/types";
import { FormatPreset } from "../../types/formatter";
export { PipelineContext, SharedPipelineData, DictionaryEntry } from "./context";

// Context for transcription operations (shared between transcribe and flush)
export interface TranscribeContext {
  sessionId?: string;
  vocabulary?: string[];
  accessibilityContext?: GetAccessibilityContextResult | null;
  previousChunk?: string;
  aggregatedTranscription?: string;
  language?: string;
  formattingEnabled?: boolean;
  /** スーパーモードの録音。短い頼みごと（「要約して」など）を聞き取りやすくする語を、認識のヒントに足す */
  superMode?: boolean;
  speechModelOverride?: string; // プリセット単位の文字起こしモデル指定
}

// Transcription input parameters
export interface TranscribeParams {
  audioData: Float32Array;
  speechProbability?: number; // Speech probability from frontend VAD (0-1)
  context: TranscribeContext;
}

// Formatting input parameters
export interface FormatParams {
  text: string;
  context: {
    style?: string;
    vocabulary?: string[];
    dictionaryEntries?: DictionaryEntry[];
    accessibilityContext?: GetAccessibilityContextResult | null;
    clipboardText?: string;
    previousChunk?: string;
    aggregatedTranscription?: string;
    preset?: FormatPreset | null;
  };
}

// Transcription provider interface
export interface TranscriptionProvider {
  readonly name: string;
  transcribe(params: TranscribeParams): Promise<string>;
  flush(context: TranscribeContext): Promise<string>;
  reset(): void; // Clear internal buffers without transcribing
}

// Formatting provider interface
export interface FormattingProvider {
  readonly name: string;
  format(params: FormatParams): Promise<string>;
}

// Pipeline execution result
export interface PipelineResult {
  transcription: string;
  sessionId: string;
  metadata: {
    duration?: number;
    provider: string;
    formatted: boolean;
  };
}

// Streaming context for pipeline processing
export interface StreamingPipelineContext extends PipelineContext {
  sessionId: string;
  isPartial: boolean;
  isFinal: boolean;
  accumulatedTranscription?: string[]; // Store all partial results
}

// Session data for streaming transcription
export interface StreamingSession {
  superMode?: boolean;
  /** 録音を始めたときのプリセット。録音の途中で切り替えても、この録音には始めたときのものを使う */
  preset?: FormatPreset | null;
  /** 途中の音声区間の認識に失敗したときのエラー（最後まで処理したあとで利用者に知らせる） */
  chunkError?: unknown;
  /** 録音を始めたときのクリップボード（即時回答の {{clipboard}} 用） */
  clipboardText?: string;
  context: StreamingPipelineContext;
  transcriptionResults: string[]; // Accumulate all transcription chunks
  firstChunkReceivedAt?: number; // When first audio chunk arrived at transcription service
  recordingStartedAt?: number; // When user pressed record button (from RecordingManager)
  recordingStoppedAt?: number; // When user released record button (from RecordingManager)
  finalizationStartedAt?: number; // When finalizeSession() was called
}

// Simple pipeline configuration
export interface PipelineConfig {
  transcriptionProvider: TranscriptionProvider;
  formattingProvider?: FormattingProvider;
  saveToDatabase: boolean;
}
