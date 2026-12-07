import { FormattingProvider, FormatParams } from "../../core/pipeline-types";
import { logger } from "../../../main/logger";
import { notifyOpenAI } from "../../../services/openai-error";
import { constructFormatterPrompt } from "./formatter-prompt";
import { openAISuperCall, type SuperCall } from "../../../services/super-mode";

export class OpenAIFormatter implements FormattingProvider {
  readonly name = "openai";

  private call: SuperCall;
  // gpt-6 系が使えないとわかった API キー（キーを入れ直したら、もう一度新しいモデルを試す）
  private static unavailableForKey: string | null = null;
  private apiKey: string;
  private model: string;

  constructor(apiKey: string, model: string = "gpt-6-luna") {
    this.call = openAISuperCall(apiKey, 60000);
    this.apiKey = apiKey;
    this.model = model;
  }

  async format(params: FormatParams): Promise<string> {
    try {
      const { text, context } = params;

      // Construct the formatter prompt using the extracted function
      const { systemPrompt, userPrompt, allowsAnswer } = constructFormatterPrompt(
        context,
        context.preset,
        text,
      );

      logger.pipeline.info("Formatting request", {
        model: this.model,
        systemPromptLength: systemPrompt.length,
        userPromptLength: userPrompt.length,
      });

      // 社員版のサーバーと同じ呼び方。整形は速度優先で推論なし、質問に答えるプリセットだけ軽く推論する。
      // gpt-5 系・o 系は推論を切れないので最小にする（絞らないと上限まで考え続けて本文が空で返る）
      const request = (model: string) => {
        const legacyReasoning = model.startsWith("gpt-5") || model.startsWith("o");
        const reasoning = legacyReasoning || model.startsWith("gpt-6");
        return this.call("chat/completions", {
          model,
          store: false,
          ...(reasoning
            ? {
                // gpt-6 系は推論なしでも規則（文末の「？」、記号の読み替えなど）を守れる。
                // gpt-5 系は推論を最小にすると規則を落とすので、少し考えさせる
                reasoning_effort: allowsAnswer || legacyReasoning ? "low" : "none",
              }
            : { temperature: 0.1 }),
          max_completion_tokens: legacyReasoning ? 4000 : 2000,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        });
      };
      // API キーのプロジェクトで gpt-6 系が使えないときは、gpt-5 系でやり直し、以後もそちらを使う
      // gpt-5-nano は長い規則を守りきれない（疑問文が「。」で終わる、など）ので gpt-5-mini を使う
      const fallback = "gpt-5-mini";
      const isNew = this.model.startsWith("gpt-6");
      let raw: unknown;
      let usedModel = this.model;
      if (isNew && OpenAIFormatter.unavailableForKey === this.apiKey) {
        usedModel = fallback;
        raw = await request(fallback);
      } else {
        try {
          raw = await request(this.model);
        } catch (error) {
          if (!isNew || !String(error).includes("model_not_found")) throw error;
          logger.pipeline.warn("Model is not available for this API key, falling back", {
            model: this.model,
            fallback,
          });
          OpenAIFormatter.unavailableForKey = this.apiKey;
          notifyOpenAI("api_model_fallback");
          usedModel = fallback;
          raw = await request(fallback);
        }
      }
      const out = raw as {
        choices?: { message?: { content?: string }; finish_reason?: string }[];
      };
      const aiResponse = out.choices?.[0]?.message?.content ?? "";
      // 途中で切れた結果は使わない（文章が短くなって貼り付けられるのを防ぐ）
      if (aiResponse && out.choices?.[0]?.finish_reason !== "stop") {
        logger.pipeline.warn("Formatting was cut off, using original text", {
          model: this.model,
          finishReason: out.choices?.[0]?.finish_reason,
        });
        return text;
      }

      logger.pipeline.info("Formatting raw response", {
        model: usedModel,
        rawResponse: aiResponse,
      });

      // 本文だけが返る。古い形式（<formatted_text> タグ）で返ってきたときは中身を取り出す
      const match = aiResponse.match(
        /<formatted_text>([\s\S]*?)<\/formatted_text>/,
      );
      const formattedText = match ? match[1].trim() : aiResponse.trim();

      // 本文が空で返ったら、話した内容を失わないよう元の文字起こしを使う
      if (!formattedText) {
        logger.pipeline.warn("Formatting returned empty text, using original", {
          model: this.model,
        });
        return text;
      }

      // 出力検証: 回答を許可しないプリセットで、出力が入力より大幅に長い場合は
      // 回答と判断して元のテキストを返す（整形では通常、テキスト長は大きく変わらない）
      if (!allowsAnswer) {
        const lengthRatio = formattedText.length / text.length;
        const isLikelyAnswer = lengthRatio > 1.5 && formattedText.length - text.length > 50;

        if (isLikelyAnswer) {
          logger.pipeline.warn("Formatting output appears to be an answer, using original text", {
            originalLength: text.length,
            formattedLength: formattedText.length,
            lengthRatio,
          });
          return text;
        }
      }

      logger.pipeline.debug("Formatting completed", {
        original: text,
        formatted: formattedText,
        hadXmlTags: !!match,
      });

      return formattedText;
    } catch (error) {
      logger.pipeline.error("Formatting failed:", error);
      throw error;
    }
  }
}
