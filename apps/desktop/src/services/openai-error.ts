import { EventEmitter } from "node:events";

/**
 * OpenAI の呼び出しが失敗した理由。利用者に何を直せばよいかを伝えるために分ける。
 * 画面に出す文言は types/widget-notification.ts にある。
 */
export type OpenAIErrorKind =
  | "api_key_invalid" // キーが間違っている・無効になっている
  | "api_model_denied" // キー（プロジェクト）にモデルを使う権限がない
  | "api_quota" // 残高・利用枠がない
  | "api_rate_limit" // 一時的な混雑・回数制限
  | "api_network" // 通信できない
  | "api_error"; // そのほか

/** 利用者に知らせること。api_model_fallback は、以前のモデルに切り替えて処理できたときの知らせ */
export type OpenAINotice = OpenAIErrorKind | "api_model_fallback" | "api_formatting_failed";

/** エラーの文面から理由を見分ける（SDK のエラー・fetch のエラー・自前のエラー文のどれでも） */
export function classifyOpenAIError(error: unknown): OpenAIErrorKind {
  const status = (error as { status?: number } | null)?.status;
  const text = String((error as { message?: string } | null)?.message ?? error);
  const has = (pattern: RegExp) => pattern.test(text);
  if (status === 401 || has(/(^|[\s:])401\b|invalid_api_key|incorrect api key|invalid_organization/i))
    return "api_key_invalid";
  // 残高切れも 429 で返るので、回数制限より先に見る
  if (has(/insufficient_quota|exceeded your current quota|billing/i)) return "api_quota";
  if (status === 403 || has(/(^|[\s:])403\b|model_not_found|does not have access to model|permission/i))
    return "api_model_denied";
  if (status === 429 || has(/(^|[\s:])429\b|rate_limit/i)) return "api_rate_limit";
  if (has(/fetch failed|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|TimeoutError|timed out|network|Connection error/i))
    return "api_network";
  return "api_error";
}

/**
 * 処理の奥（認識・整形）で起きたことを、録音の管理側へ伝える。
 * 録音の管理側が受け取って、ウィジェットに通知を出す。
 */
export const openAINotices = new EventEmitter();

export function notifyOpenAI(notice: OpenAINotice): void {
  openAINotices.emit("notice", notice);
}
