import { describe, expect, it } from "vitest";
import { classifyOpenAIError } from "../../src/services/openai-error";

describe("OpenAI のエラーの見分け", () => {
  it.each([
    ["Error: OpenAI Whisper transcription failed: Error: 401 invalid_api_key", "api_key_invalid"],
    ["AuthenticationError: 401 Incorrect API key provided: sk-xxxx", "api_key_invalid"],
    ["OpenAI chat/completions failed: 401 invalid_api_key", "api_key_invalid"],
    ["Error: 403 model_not_found", "api_model_denied"],
    ["Project `proj_x` does not have access to model `gpt-transcribe`", "api_model_denied"],
    ["OpenAI responses failed: 429 insufficient_quota", "api_quota"],
    ["RateLimitError: 429 You exceeded your current quota, please check your plan and billing details", "api_quota"],
    ["OpenAI chat/completions failed: 429 rate_limit_exceeded", "api_rate_limit"],
    ["TypeError: fetch failed", "api_network"],
    ["TimeoutError: The operation was aborted due to timeout", "api_network"],
    ["OpenAI chat/completions failed: 500 server_error", "api_error"],
    ["Super mode returned no usable result", "api_error"],
  ])("%s → %s", (message, kind) => {
    expect(classifyOpenAIError(new Error(message))).toBe(kind);
  });

  it("SDK のエラーは status でも見分ける", () => {
    expect(classifyOpenAIError(Object.assign(new Error("x"), { status: 401 }))).toBe("api_key_invalid");
    expect(classifyOpenAIError(Object.assign(new Error("x"), { status: 403 }))).toBe("api_model_denied");
  });
});
