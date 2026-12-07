export type WidgetNotificationType =
  | "selection_too_long"
  | "super_failed"
  | "no_audio"
  | "empty_transcript"
  | "paste_fallback"
  | "max_duration"
  | "api_key_invalid"
  | "api_model_denied"
  | "api_quota"
  | "api_rate_limit"
  | "api_network"
  | "api_error"
  | "api_model_fallback"
  | "api_formatting_failed";

export interface WidgetNotificationConfig {
  title: string;
  description: string;
}

export interface WidgetNotification {
  id: string;
  type: WidgetNotificationType;
  title: string;
  timestamp: number;
  transcription?: string;
}

// Template function to generate description with mic name (used on frontend)
export const getNotificationDescription = (
  type: WidgetNotificationType,
  microphoneName?: string,
): string => {
  const micDisplay = microphoneName || "マイク";
  switch (type) {
    case "selection_too_long":
      return "3万文字以内で選択し直してください";
    case "super_failed":
      return "通信状態と OpenAI の API キーを確認して、もう一度お試しください";
    case "max_duration":
      return "ここまでの内容を入力します。続きはもう一度始めてください";
    case "no_audio":
      return `「${micDisplay}」から音声が検出されませんでした`;
    case "empty_transcript":
      return `「${micDisplay}」から音声を認識できませんでした`;
    case "paste_fallback":
      return "クリップボードにコピーしました";
    case "api_key_invalid":
      return "設定の「AIプロバイダー設定」で、正しい API キーを入れ直してください";
    case "api_model_denied":
      return "この API キーのプロジェクトではモデルを使えません。OpenAI のプロジェクト設定でモデルを許可するか、別のキーを使ってください";
    case "api_quota":
      return "OpenAI の残高または利用枠がありません。OpenAI の請求設定を確認してください";
    case "api_rate_limit":
      return "OpenAI の利用が一時的に制限されています。少し待ってからもう一度お試しください";
    case "api_network":
      return "OpenAI に接続できませんでした。通信状態を確認してください";
    case "api_error":
      return "OpenAI の処理でエラーが起きました。もう一度お試しください";
    case "api_model_fallback":
      return "この API キーでは新しいモデルを使えないため、以前のモデルで処理しました";
    case "api_formatting_failed":
      return "整形できなかったため、文字起こしのまま入力しました";
  }
};

export const WIDGET_NOTIFICATION_CONFIG: Record<
  WidgetNotificationType,
  WidgetNotificationConfig
> = {
  selection_too_long: {
    title: "選択した文章が長すぎます",
    description: "3万文字以内で選択し直してください",
  },
  super_failed: {
    title: "スーパーモードを処理できませんでした",
    description: "通信状態と API キーを確認してください",
  },
  max_duration: {
    title: "10分に達したので終了しました",
    description: "ここまでの内容を入力します",
  },
  no_audio: {
    title: "音声が検出されません",
    description: "マイクの設定を確認してください",
  },
  empty_transcript: {
    title: "音声を認識できません",
    description: "マイクに近づいて話してみてください",
  },
  paste_fallback: {
    title: "クリップボードにコピーしました",
    description: "テキスト入力欄が見つかりませんでした",
  },
  api_key_invalid: {
    title: "OpenAI の API キーが正しくありません",
    description: "API キーを入れ直してください",
  },
  api_model_denied: {
    title: "この API キーではモデルを使えません",
    description: "OpenAI のプロジェクト設定を確認してください",
  },
  api_quota: {
    title: "OpenAI の残高・利用枠がありません",
    description: "OpenAI の請求設定を確認してください",
  },
  api_rate_limit: {
    title: "OpenAI の利用が制限されています",
    description: "少し待ってからお試しください",
  },
  api_network: {
    title: "OpenAI に接続できません",
    description: "通信状態を確認してください",
  },
  api_error: {
    title: "処理できませんでした",
    description: "もう一度お試しください",
  },
  api_model_fallback: {
    title: "以前のモデルで処理しました",
    description: "この API キーでは新しいモデルを使えません",
  },
  api_formatting_failed: {
    title: "整形できませんでした",
    description: "文字起こしのまま入力しました",
  },
};

export const WIDGET_NOTIFICATION_TIMEOUT = 2000;
// API のエラーは読んで対処してもらう必要があるので、長めに表示する
export const WIDGET_API_NOTIFICATION_TIMEOUT = 8000;
export const notificationTimeout = (type: WidgetNotificationType): number =>
  type.startsWith("api_") ? WIDGET_API_NOTIFICATION_TIMEOUT : WIDGET_NOTIFICATION_TIMEOUT;
