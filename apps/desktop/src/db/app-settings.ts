/**
 * Application Settings Management
 *
 * This module manages app settings with a section-based approach:
 * - Settings are organized into top-level sections (ui, transcription, recording, etc.)
 * - Each section is treated as an atomic unit - updates replace the entire section
 * - No deep merging is performed within sections to avoid complexity
 *
 * When updating settings:
 * - To update a single field, fetch the current section, modify it, and save the complete section
 * - The SettingsService handles this pattern correctly for all methods
 * - Direct calls to updateAppSettings should pass complete sections
 *
 * Settings Versioning:
 * - Settings have a version number for migrations
 * - When schema changes, increment CURRENT_SETTINGS_VERSION and add a migration function
 * - Migrations run automatically when loading settings with an older version
 */

import {
  DEFAULT_ANSWERING_INSTRUCTIONS,
  DEFAULT_CASUAL_INSTRUCTIONS,
  DEFAULT_STANDARD_INSTRUCTIONS,
} from "./default-presets";
import { safeStorage } from "electron";
import { eq } from "drizzle-orm";
import { db } from ".";
import {
  appSettings,
  type NewAppSettings,
  type AppSettingsData,
} from "./schema";
import { isMacOS } from "../utils/platform";

// Current settings schema version - increment when making breaking changes
const CURRENT_SETTINGS_VERSION = 26;

// Type for v1 settings (before shortcuts array migration)
interface AppSettingsDataV1 extends Omit<AppSettingsData, "shortcuts"> {
  shortcuts?: {
    pushToTalk?: string;
    toggleRecording?: string;
    toggleWindow?: string;
  };
}

// Migration function type
type MigrationFn = (data: unknown) => AppSettingsData;

// Migration functions - keyed by target version
const migrations: Record<number, MigrationFn> = {
  // v1 -> v2: Convert shortcuts from string ("Fn+Space") to array (["Fn", "Space"])
  2: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsDataV1;
    const oldShortcuts = oldData.shortcuts;

    // Convert string shortcuts to arrays
    const convertShortcut = (
      shortcut: string | undefined,
    ): string[] | undefined => {
      if (!shortcut || shortcut === "") {
        return undefined;
      }
      return shortcut.split("+");
    };

    return {
      ...oldData,
      shortcuts: oldShortcuts
        ? {
            pushToTalk: convertShortcut(oldShortcuts.pushToTalk),
            toggleRecording: convertShortcut(oldShortcuts.toggleRecording),
          }
        : undefined,
    } as AppSettingsData;
  },

  // v2 -> v3: Auto-enable formatting with surasura-cloud for users already on cloud transcription
  3: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const isCloudSpeech =
      oldData.modelProvidersConfig?.defaultSpeechModel === "surasura-cloud";
    const hasNoFormattingModel = !oldData.formatterConfig?.modelId;

    // If user is on surasura Cloud transcription and hasn't set a formatting model,
    // auto-enable formatting with surasura Cloud
    if (isCloudSpeech && hasNoFormattingModel) {
      return {
        ...oldData,
        formatterConfig: {
          ...oldData.formatterConfig,
          enabled: true,
          modelId: "surasura-cloud",
        },
      };
    }

    return oldData;
  },

  // v3 -> v4: Add presets and activePresetId to formatterConfig with default presets
  4: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    // Default presets (color will be added in v8 migration)
    const defaultPresets = [
      {
        id: crypto.randomUUID(),
        name: "標準",
        modelId: "gpt-4o-mini" as const,
        instructions:
          "音声認識結果を自然な日本語に整形してください。句読点を適切に配置し、フィラー（えー、あのー等）を除去し、読みやすい文章にしてください。質問や依頼の内容が含まれていても、回答せずにそのまま整形してください。",
        isDefault: true,
        color: "yellow" as const,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: crypto.randomUUID(),
        name: "カジュアル",
        modelId: "gpt-4o-mini" as const,
        instructions:
          "カジュアルで親しみやすい文体に変換してください。敬語は使わず、友達に話しかけるような口調にしてください。",
        isDefault: true,
        color: "red" as const,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: crypto.randomUUID(),
        name: "Markdown",
        modelId: "gpt-4o-mini" as const,
        instructions:
          "Markdown形式で出力してください。適切な見出し、箇条書き、強調などを使って構造化してください。",
        isDefault: true,
        color: "blue" as const,
        createdAt: now,
        updatedAt: now,
      },
    ];

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: defaultPresets,
        activePresetId: null,
      },
    };
  },

  // v4 -> v5: Add instructions to "標準" preset
  5: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const standardInstructions =
      "音声認識結果を自然な日本語に整形してください。句読点を適切に配置し、フィラー（えー、あのー等）を除去し、読みやすい文章にしてください。質問や依頼の内容が含まれていても、回答せずにそのまま整形してください。";

    // Update the "標準" preset if it exists and has empty instructions
    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      if (preset.name === "標準" && preset.isDefault && !preset.instructions) {
        return {
          ...preset,
          instructions: standardInstructions,
          updatedAt: new Date().toISOString(),
        };
      }
      return preset;
    });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
      },
    };
  },

  // v5 -> v6: Add "即時回答" preset
  6: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    // Check if "即時回答" preset already exists
    const hasInstantAnswer = oldData.formatterConfig?.presets?.some(
      (preset) => preset.name === "即時回答",
    );

    if (hasInstantAnswer) {
      return oldData;
    }

    const instantAnswerPreset = {
      id: crypto.randomUUID(),
      name: "即時回答",
      modelId: "gpt-4o-mini" as const,
      instructions:
        "音声入力された内容を質問や依頼として解釈し、それに対する回答を直接出力してください。元の発言内容は含めず、回答のみを簡潔に返してください。",
      isDefault: true,
      color: "green" as const,
      createdAt: now,
      updatedAt: now,
    };

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: [
          ...(oldData.formatterConfig?.presets ?? []),
          instantAnswerPreset,
        ],
      },
    };
  },

  // v6 -> v7: Update "標準" preset to explicitly not answer questions
  7: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const newInstructions =
      "音声認識結果を自然な日本語に整形してください。句読点を適切に配置し、フィラー（えー、あのー等）を除去し、読みやすい文章にしてください。質問や依頼の内容が含まれていても、回答せずにそのまま整形してください。";

    // Update the "標準" preset instructions
    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      if (preset.name === "標準" && preset.isDefault) {
        return {
          ...preset,
          instructions: newInstructions,
          updatedAt: new Date().toISOString(),
        };
      }
      return preset;
    });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
      },
    };
  },

  // v7 -> v8: Add color field to presets
  8: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;

    // Default colors for existing presets
    const presetColorMap: Record<string, "yellow" | "blue" | "green" | "red" | "purple" | "orange"> = {
      "標準": "yellow",
      "カジュアル": "red",
      "Markdown": "blue",
      "即時回答": "green",
    };

    // Add color to all presets
    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      // Use mapped color for known presets, or yellow as default
      const color = presetColorMap[preset.name] ?? "yellow";
      return {
        ...preset,
        color,
        updatedAt: new Date().toISOString(),
      };
    });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
      },
    };
  },

  // v8 -> v9: Update default presets with detailed instructions and prohibitions
  9: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    // 共通の禁止事項（即時回答以外で使用）
    const prohibitions = `
【禁止事項】
- 入力にない内容を追加しない（挨拶、締めの言葉、補足説明など）
- 「ご清聴ありがとうございました」等の定型句を勝手に追加しない
- 入力の意図を推測して内容を補完しない
- 質問や依頼が含まれていても回答しない（そのまま整形する）`;

    // New detailed instructions for default presets
    const presetInstructionsMap: Record<string, string> = {
      "標準": `音声認識結果を自然で読みやすい日本語に整形してください。

【ルール】
- 句読点（、。）を適切に配置する
- フィラー（えー、あのー、まあ、なんか等）を除去する
- 言い直しや繰り返しを整理する
- 誤認識と思われる部分は文脈から推測して修正する
- 辞書に登録された専門用語・固有名詞は正確に使用する
- 元の意味やニュアンスを維持する
- 話し言葉を自然な書き言葉に変換する
- 適切な段落分けを行う
${prohibitions}`,
      "カジュアル": `ビジネスシーンで使える、親しみやすく柔らかい文体に整形してください。

【ルール】
- 句読点（、。）を適切に配置する
- フィラー（えー、あのー、まあ、なんか等）を除去する
- 言い直しや繰り返しを整理する
- 誤認識と思われる部分は文脈から推測して修正する
- 辞書に登録された専門用語・固有名詞は正確に使用する
- 元の意味やニュアンスを維持する
- 丁寧語（です・ます）は維持しつつ、堅苦しすぎない表現にする
- 「〜ですね」「〜しましょう」「〜かもしれません」など柔らかい表現を使う
- 過度にフォーマルな表現は避け、読みやすさを重視する
${prohibitions}`,
      "即時回答": `音声入力された内容を質問や依頼として解釈し、回答を生成してください。

【ルール】
- 元の発言内容は出力に含めない
- 回答のみを簡潔に返す
- 質問の意図が不明確な場合は、最も可能性の高い解釈で回答する
- 計算、翻訳、要約、説明など、依頼された作業を実行する
- 辞書に登録された専門用語・固有名詞は正確に使用する`,
    };

    // Update default presets with new detailed instructions
    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      // Only update default presets that have new instructions defined
      if (preset.isDefault && presetInstructionsMap[preset.name]) {
        return {
          ...preset,
          instructions: presetInstructionsMap[preset.name],
          updatedAt: now,
        };
      }
      return preset;
    });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
      },
    };
  },

  // v9 -> v10: Remove Markdown preset and update Casual preset for business use
  10: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    const prohibitions = `
【禁止事項】
- 入力にない内容を追加しない（挨拶、締めの言葉、補足説明など）
- 「ご清聴ありがとうございました」等の定型句を勝手に追加しない
- 入力の意図を推測して内容を補完しない
- 質問や依頼が含まれていても回答しない（そのまま整形する）`;

    const newCasualInstructions = `ビジネスシーンで使える、親しみやすく柔らかい文体に整形してください。

【ルール】
- 句読点（、。）を適切に配置する
- フィラー（えー、あのー、まあ、なんか等）を除去する
- 言い直しや繰り返しを整理する
- 誤認識と思われる部分は文脈から推測して修正する
- 辞書に登録された専門用語・固有名詞は正確に使用する
- 元の意味やニュアンスを維持する
- 丁寧語（です・ます）は維持しつつ、堅苦しすぎない表現にする
- 「〜ですね」「〜しましょう」「〜かもしれません」など柔らかい表現を使う
- 過度にフォーマルな表現は避け、読みやすさを重視する
${prohibitions}`;

    // Check if active preset is Markdown
    const activePresetId = oldData.formatterConfig?.activePresetId;
    const markdownPreset = oldData.formatterConfig?.presets?.find(
      (p) => p.name === "Markdown" && p.isDefault
    );
    const isMarkdownActive = markdownPreset && activePresetId === markdownPreset.id;

    // Remove Markdown preset and update Casual preset
    let updatedPresets = oldData.formatterConfig?.presets
      ?.filter((preset) => !(preset.name === "Markdown" && preset.isDefault))
      ?.map((preset) => {
        if (preset.name === "カジュアル" && preset.isDefault) {
          return {
            ...preset,
            instructions: newCasualInstructions,
            updatedAt: now,
          };
        }
        return preset;
      });

    // If Markdown was active, switch to 標準
    let newActivePresetId = activePresetId;
    if (isMarkdownActive) {
      const standardPreset = updatedPresets?.find(
        (p) => p.name === "標準" && p.isDefault
      );
      newActivePresetId = standardPreset?.id ?? null;
    }

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
        activePresetId: newActivePresetId,
      },
    };
  },

  // v10 -> v11: Update default presets to use {{transcription}} variable for explicit control
  11: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    const prohibitions = `
【禁止事項】
- 入力にない内容を追加しない（挨拶、締めの言葉、補足説明など）
- 「ご清聴ありがとうございました」等の定型句を勝手に追加しない
- 入力の意図を推測して内容を補完しない
- 質問や依頼が含まれていても回答しない（そのまま整形する）`;

    // New instructions using {{transcription}} variable
    const presetInstructionsMap: Record<string, string> = {
      "標準": `「{{transcription}}」を自然で読みやすい日本語に整形してください。

【ルール】
- 句読点（、。）を適切に配置する
- フィラー（えー、あのー、まあ、なんか等）を除去する
- 言い直しや繰り返しを整理する
- 誤認識と思われる部分は文脈から推測して修正する
- 辞書に登録された専門用語・固有名詞は正確に使用する
- 元の意味やニュアンスを維持する
- 話し言葉を自然な書き言葉に変換する
- 適切な段落分けを行う
${prohibitions}`,
      "カジュアル": `「{{transcription}}」をビジネスシーンで使える、親しみやすく柔らかい文体に整形してください。

【ルール】
- 句読点（、。）を適切に配置する
- フィラー（えー、あのー、まあ、なんか等）を除去する
- 言い直しや繰り返しを整理する
- 誤認識と思われる部分は文脈から推測して修正する
- 辞書に登録された専門用語・固有名詞は正確に使用する
- 元の意味やニュアンスを維持する
- 丁寧語（です・ます）は維持しつつ、堅苦しすぎない表現にする
- 「〜ですね」「〜しましょう」「〜かもしれません」など柔らかい表現を使う
- 過度にフォーマルな表現は避け、読みやすさを重視する
${prohibitions}`,
      "即時回答": `「{{transcription}}」を質問や依頼として解釈し、回答を生成してください。

【ルール】
- 元の発言内容は出力に含めない
- 回答のみを簡潔に返す
- 質問の意図が不明確な場合は、最も可能性の高い解釈で回答する
- 計算、翻訳、要約、説明など、依頼された作業を実行する
- 辞書に登録された専門用語・固有名詞は正確に使用する`,
    };

    // Update default presets with {{transcription}} variable
    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      if (preset.isDefault && presetInstructionsMap[preset.name]) {
        return {
          ...preset,
          instructions: presetInstructionsMap[preset.name],
          updatedAt: now,
        };
      }
      return preset;
    });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
      },
    };
  },

  // v11 -> v12: Add {{clipboard}} variable to "即時回答" preset and remove "翻訳" preset
  12: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    // New instructions for "即時回答" with {{clipboard}}
    const instantAnswerInstructions = `「{{transcription}}」を質問や依頼として解釈し、回答を生成してください。

【参考情報】
クリップボード: {{clipboard}}

【ルール】
- 元の発言内容は出力に含めない
- 回答のみを簡潔に返す
- 参考情報がある場合は、それを踏まえて回答する
- 質問の意図が不明確な場合は、最も可能性の高い解釈で回答する
- 計算、要約、説明など、依頼された作業を実行する
- 辞書に登録された専門用語・固有名詞は正確に使用する`;

    // Update "即時回答" preset and remove "翻訳" preset
    const updatedPresets = oldData.formatterConfig?.presets
      ?.filter((preset) => !(preset.isDefault && preset.name === "翻訳"))
      ?.map((preset) => {
        if (preset.isDefault && preset.name === "即時回答") {
          return {
            ...preset,
            instructions: instantAnswerInstructions,
            updatedAt: now,
          };
        }
        return preset;
      });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
      },
    };
  },

  // v12 -> v13: Add {{appName}} variable to "標準" preset and update preset colors
  13: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    const prohibitions = `
【禁止事項】
- 入力にない内容を追加しない（挨拶、締めの言葉、補足説明など）
- 「ご清聴ありがとうございました」等の定型句を勝手に追加しない
- 入力の意図を推測して内容を補完しない
- 質問や依頼が含まれていても回答しない（そのまま整形する）`;

    // New instructions with {{appName}} variable (標準 only)
    const presetInstructionsMap: Record<string, string> = {
      "標準": `「{{transcription}}」を自然で読みやすい日本語に整形してください。

現在のアプリ: {{appName}}

【ルール】
- 句読点（、。）を適切に配置する
- フィラー（えー、あのー、まあ、なんか等）を除去する
- 言い直しや繰り返しを整理する
- 誤認識と思われる部分は文脈から推測して修正する
- 辞書に登録された専門用語・固有名詞は正確に使用する
- 元の意味やニュアンスを維持する
- 話し言葉を自然な書き言葉に変換する
- アプリの用途に合わせた文体にする（Slackならカジュアル、メールなら丁寧など）
${prohibitions}`,
    };

    // New color assignments for default presets
    const presetColorMap: Record<string, string> = {
      "標準": "green",
      "カジュアル": "red",
      "即時回答": "purple",
    };

    // Update default presets with {{appName}} variable and new colors
    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      if (preset.isDefault) {
        const updates: Record<string, unknown> = { updatedAt: now };
        if (presetInstructionsMap[preset.name]) {
          updates.instructions = presetInstructionsMap[preset.name];
        }
        if (presetColorMap[preset.name]) {
          updates.color = presetColorMap[preset.name];
        }
        return { ...preset, ...updates };
      }
      return preset;
    });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
      },
    };
  },

  // v13 -> v14: Change "カジュアル" preset color from blue to red
  14: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    // Update "カジュアル" preset color to red
    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      if (preset.isDefault && preset.name === "カジュアル") {
        return {
          ...preset,
          color: "red" as const,
          updatedAt: now,
        };
      }
      return preset;
    });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
      },
    };
  },

  // v14 -> v15: Update "カジュアル" preset to be more casual (not business casual)
  15: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    const prohibitions = `
【禁止事項】
- 入力にない内容を追加しない（挨拶、締めの言葉、補足説明など）
- 「ご清聴ありがとうございました」等の定型句を勝手に追加しない
- 入力の意図を推測して内容を補完しない
- 質問や依頼が含まれていても回答しない（そのまま整形する）`;

    const newCasualInstructions = `「{{transcription}}」を友達と話すようなフランクな口調に整形してください。

【ルール】
- 句読点（、。）を適切に配置する
- フィラー（えー、あのー、まあ、なんか等）を除去する
- 言い直しや繰り返しを整理する
- 誤認識と思われる部分は文脈から推測して修正する
- 辞書に登録された専門用語・固有名詞は正確に使用する
- 元の意味やニュアンスを維持する
- 敬語（です・ます）は使わず、「だよ」「だね」「かな」「じゃん」などの砕けた語尾を使う
- 「〜かも」「〜っぽい」「めっちゃ」「すごい」などの口語表現を適宜使う
- 堅苦しくない、親しみやすい表現にする
${prohibitions}`;

    // Update "カジュアル" preset with new casual instructions
    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      if (preset.isDefault && preset.name === "カジュアル") {
        return {
          ...preset,
          instructions: newCasualInstructions,
          updatedAt: now,
        };
      }
      return preset;
    });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
      },
    };
  },

  // v15 -> v16: Update "即時回答" preset to use gpt-4o for better quality
  16: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    // Update "即時回答" preset to use gpt-4o
    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      if (preset.isDefault && preset.name === "即時回答") {
        return {
          ...preset,
          modelId: "gpt-4o" as const,
          updatedAt: now,
        };
      }
      return preset;
    });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
      },
    };
  },

  // v16 -> v17: Encrypt existing plaintext API keys using safeStorage
  17: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const ENCRYPTED_PREFIX = "enc:v1:";

    const apiKey = oldData.modelProvidersConfig?.openai?.apiKey;
    if (!apiKey || apiKey.startsWith(ENCRYPTED_PREFIX)) {
      return oldData;
    }

    try {
      if (!safeStorage.isEncryptionAvailable()) {
        console.log(
          "[Settings] safeStorage not available, skipping API key encryption",
        );
        return oldData;
      }
      const encrypted = safeStorage.encryptString(apiKey);
      const encryptedKey =
        ENCRYPTED_PREFIX + encrypted.toString("base64");

      return {
        ...oldData,
        modelProvidersConfig: {
          ...oldData.modelProvidersConfig,
          openai: {
            ...oldData.modelProvidersConfig?.openai,
            apiKey: encryptedKey,
          },
        },
      };
    } catch (e) {
      console.error(
        "[Settings] Failed to encrypt API key during migration, keeping plaintext",
        e,
      );
      return oldData;
    }
  },

  // v17 -> v18: Add homophone disambiguation rule to "標準" and "カジュアル" presets
  18: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    const homophoneRule =
      "- 同音異義語は、話題や前後の文脈から意味を正確に判断し、適切な漢字表記を選択する";

    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      if (
        preset.isDefault &&
        (preset.name === "標準" || preset.name === "カジュアル") &&
        !preset.instructions.includes("同音異義語")
      ) {
        // Insert after the "誤認識" rule line
        const updated = preset.instructions.replace(
          "- 誤認識と思われる部分は文脈から推測して修正する",
          `- 誤認識と思われる部分は文脈から推測して修正する\n${homophoneRule}`,
        );
        return { ...preset, instructions: updated, updatedAt: now };
      }
      return preset;
    });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
      },
    };
  },

  // v18 -> v19: Add line break and bullet point formatting rules to "標準" and "カジュアル" presets
  19: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    const structuringRules = `- 話題や内容が変わる箇所で改行を入れて段落を分ける
- 複数の項目や要点を列挙している場合は箇条書き（・）にする
- 1つの段落が3文以上続く場合は、意味のまとまりで改行を入れる`;

    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      if (
        preset.isDefault &&
        !preset.instructions.includes("箇条書き")
      ) {
        if (preset.name === "標準") {
          const updated = preset.instructions.replace(
            "- アプリの用途に合わせた文体にする（Slackならカジュアル、メールなら丁寧など）",
            `- アプリの用途に合わせた文体にする（Slackならカジュアル、メールなら丁寧など）\n${structuringRules}`,
          );
          return { ...preset, instructions: updated, updatedAt: now };
        }
        if (preset.name === "カジュアル") {
          const updated = preset.instructions.replace(
            "- 堅苦しくない、親しみやすい表現にする",
            `- 堅苦しくない、親しみやすい表現にする\n${structuringRules}`,
          );
          return { ...preset, instructions: updated, updatedAt: now };
        }
      }
      return preset;
    });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
      },
    };
  },

  // v19 -> v20: Upgrade default models for better accuracy
  // - Formatting presets: gpt-4o-mini → gpt-4.1-mini, gpt-4o → gpt-4.1
  // - Default speech model: whisper-1 → gpt-4o-transcribe
  20: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    // Upgrade formatting model defaults
    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      if (!preset.isDefault) return preset;

      if (preset.modelId === "gpt-4o-mini") {
        return { ...preset, modelId: "gpt-4.1-mini" as const, updatedAt: now };
      }
      if (preset.modelId === "gpt-4o") {
        return { ...preset, modelId: "gpt-4.1" as const, updatedAt: now };
      }
      return preset;
    });

    // Upgrade default speech model
    const currentSpeechModel = oldData.modelProvidersConfig?.defaultSpeechModel;
    const newSpeechModel =
      !currentSpeechModel || currentSpeechModel === "whisper-1"
        ? "gpt-4o-transcribe"
        : currentSpeechModel;

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
      },
      modelProvidersConfig: {
        ...oldData.modelProvidersConfig,
        defaultSpeechModel: newSpeechModel,
      },
    };
  },

  // v20 -> v21: Upgrade formatting/answering models to GPT-5 series
  // - Formatting presets: gpt-4.1-mini → gpt-5-mini
  // - Answering presets: gpt-4.1 → gpt-5
  21: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      if (!preset.isDefault) return preset;

      if (preset.modelId === "gpt-4.1-mini") {
        return { ...preset, modelId: "gpt-5-mini" as const, updatedAt: now };
      }
      if (preset.modelId === "gpt-4.1") {
        return { ...preset, modelId: "gpt-5" as const, updatedAt: now };
      }
      return preset;
    });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
      },
    };
  },

  // v21 -> v22: Change "即時回答" preset model from gpt-5 to gpt-5-mini for faster response
  22: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      if (preset.isDefault && preset.name === "即時回答" && preset.modelId === "gpt-5") {
        return { ...preset, modelId: "gpt-5-mini" as const, updatedAt: now };
      }
      return preset;
    });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        enabled: oldData.formatterConfig?.enabled ?? false,
        presets: updatedPresets,
      },
    };
  },

  // v22 -> v23: Add formattingEnabled to presets, switch default models to gpt-5-nano,
  // remove global enabled flag (formatting is now per-preset)
  23: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      // Replace "カジュアル" default preset with "文字起こし" (formatting disabled)
      if (preset.isDefault && preset.name === "カジュアル") {
        return {
          ...preset,
          name: "文字起こし",
          formattingEnabled: false,
          instructions: "",
          color: "blue" as const,
          modelId: "gpt-5-nano" as const,
          updatedAt: now,
        };
      }

      // Add formattingEnabled: true to all other existing presets
      const updated = {
        ...preset,
        formattingEnabled: true as const,
        updatedAt: now,
      };

      // Switch default formatting presets from gpt-5-mini to gpt-5-nano
      if (preset.isDefault && preset.type !== "answering" && preset.modelId === "gpt-5-mini") {
        return { ...updated, modelId: "gpt-5-nano" as const };
      }

      return updated;
    });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        presets: updatedPresets,
      },
    };
  },

  // v23 -> v24: Replace "カジュアル" with "文字起こし", set speechModelId on all presets,
  // remove global defaultSpeechModel (now per-preset)
  24: (data: unknown): AppSettingsData => {
    const oldData = data as AppSettingsData;
    const now = new Date().toISOString();

    // Inherit global speech model as default for all presets
    const globalSpeechModel = oldData.modelProvidersConfig?.defaultSpeechModel || "gpt-4o-transcribe";
    const speechModelId = (
      globalSpeechModel === "gpt-4o-transcribe" ||
      globalSpeechModel === "gpt-4o-mini-transcribe" ||
      globalSpeechModel === "whisper-1"
    ) ? globalSpeechModel : "gpt-4o-transcribe";

    const updatedPresets = oldData.formatterConfig?.presets?.map((preset) => {
      if (preset.isDefault && preset.name === "カジュアル") {
        return {
          ...preset,
          name: "文字起こし",
          formattingEnabled: false,
          instructions: "",
          color: "blue" as const,
          modelId: "gpt-5-nano" as const,
          speechModelId: speechModelId as "gpt-4o-transcribe" | "gpt-4o-mini-transcribe" | "whisper-1",
          updatedAt: now,
        };
      }
      // Set speechModelId on all presets that don't have one
      if (!preset.speechModelId) {
        return {
          ...preset,
          speechModelId: speechModelId as "gpt-4o-transcribe" | "gpt-4o-mini-transcribe" | "whisper-1",
          updatedAt: now,
        };
      }
      return preset;
    });

    return {
      ...oldData,
      formatterConfig: {
        ...oldData.formatterConfig,
        presets: updatedPresets,
      },
    };
  },
  // v24 -> v25: Push to Talk を廃止し、音声入力のキーを Fn の1回押しに揃える
  25: (data: unknown): AppSettingsData => {
    const settings = data as AppSettingsData;
    const shortcuts = settings.shortcuts;
    if (!shortcuts) return settings;
    const next = { ...shortcuts, pushToTalk: undefined };
    const disabled = settings.shortcutsDisabled
      ? { ...settings.shortcutsDisabled, pushToTalk: false }
      : settings.shortcutsDisabled;
    const toggle = shortcuts.toggleRecording;
    // Fn を単独でほかの機能に割り当てている人と、音声入力のキーを自分で変えた人はそのままにする
    const fnAssigned = Object.entries(shortcuts).some(
      ([name, keys]) =>
        name !== "pushToTalk" && keys?.length === 1 && keys[0] === "Fn",
    );
    if (
      isMacOS() &&
      !fnAssigned &&
      toggle?.length === 2 &&
      toggle.includes("Fn") &&
      toggle.includes("Space")
    ) {
      next.toggleRecording = ["Fn"];
    }
    return { ...settings, shortcuts: next, shortcutsDisabled: disabled };
  },
  // v25 -> v26: モデルと既定プリセットを新しい内容に揃える
  // - 文字起こし: gpt-4o-transcribe 系（2027-02 に提供終了）→ gpt-transcribe
  // - 既定プリセット: 整形モデルを gpt-6-luna に、「標準」「即時回答」の指示を書き直し、「カジュアル」を追加
  26: (data: unknown): AppSettingsData => {
    const settings = data as AppSettingsData;
    const presets = settings.formatterConfig?.presets;
    const oldSpeech = ["gpt-4o-transcribe", "gpt-4o-mini-transcribe", "whisper-1"];
    const providers = settings.modelProvidersConfig;
    const nextProviders =
      providers?.defaultSpeechModel && oldSpeech.includes(providers.defaultSpeechModel)
        ? { ...providers, defaultSpeechModel: "gpt-transcribe" }
        : providers;
    if (!presets) return { ...settings, modelProvidersConfig: nextProviders };
    const now = new Date().toISOString();
    const rewritten: Record<string, string> = {
      "標準": DEFAULT_STANDARD_INSTRUCTIONS,
      "即時回答": DEFAULT_ANSWERING_INSTRUCTIONS,
    };
    let next = presets.map((preset) => {
      const speechModelId =
        !preset.speechModelId || oldSpeech.includes(preset.speechModelId)
          ? ("gpt-transcribe" as const)
          : preset.speechModelId;
      if (!preset.isDefault) return { ...preset, speechModelId };
      return {
        ...preset,
        speechModelId,
        modelId: "gpt-6-luna" as const,
        ...(rewritten[preset.name] && { instructions: rewritten[preset.name] }),
        updatedAt: now,
      };
    });
    if (next.length < 5 && !next.some((preset) => preset.name === "カジュアル")) {
      // 「標準」の直後に並べる
      const at = next.findIndex((p) => p.name === "標準" && p.isDefault) + 1;
      next = [
        ...next.slice(0, at),
        {
          id: crypto.randomUUID(),
          name: "カジュアル",
          type: "formatting" as const,
          modelId: "gpt-6-luna" as const,
          speechModelId: "gpt-transcribe" as const,
          formattingEnabled: true,
          instructions: DEFAULT_CASUAL_INSTRUCTIONS,
          isDefault: true,
          color: "orange" as const,
          createdAt: now,
          updatedAt: now,
        },
        ...next.slice(at),
      ];
    }
    return {
      ...settings,
      modelProvidersConfig: nextProviders,
      formatterConfig: { ...settings.formatterConfig, presets: next },
    };
  },
};

/**
 * Run migrations from current version to target version
 */
function migrateSettings(data: unknown, fromVersion: number): AppSettingsData {
  let currentData = data;

  for (let v = fromVersion + 1; v <= CURRENT_SETTINGS_VERSION; v++) {
    const migrationFn = migrations[v];
    if (migrationFn) {
      currentData = migrationFn(currentData);
      console.log(`[Settings] Migrated settings from v${v - 1} to v${v}`);
    }
  }

  return currentData as AppSettingsData;
}

// Singleton ID for app settings (we only have one settings record)
const SETTINGS_ID = 1;

// Platform-specific default shortcuts (array format)
export const getDefaultShortcuts = () => {
  if (isMacOS()) {
    return {
      selectionEdit: ["Cmd", "Fn"],
      // Push to Talk は廃止した（空のまま残すのは、古い設定との互換のため）
      pushToTalk: [] as string[],
      toggleRecording: ["Fn"],
      cancelRecording: ["Escape"],
      selectPreset1: ["Cmd", "Alt", "1"],
      selectPreset2: ["Cmd", "Alt", "2"],
      selectPreset3: ["Cmd", "Alt", "3"],
      selectPreset4: ["Cmd", "Alt", "4"],
      selectPreset5: ["Cmd", "Alt", "5"],
    };
  } else {
    // Windows and Linux
    return {
      pushToTalk: [] as string[],
      toggleRecording: ["Ctrl", "Win", "Space"],
      selectionEdit: ["Ctrl", "Win", "Shift"],
      cancelRecording: ["Escape"],
      selectPreset1: ["Ctrl", "Alt", "1"],
      selectPreset2: ["Ctrl", "Alt", "2"],
      selectPreset3: ["Ctrl", "Alt", "3"],
      selectPreset4: ["Ctrl", "Alt", "4"],
      selectPreset5: ["Ctrl", "Alt", "5"],
    };
  }
};

// Default settings
const defaultSettings: AppSettingsData = {
  formatterConfig: {},
  ui: {
    theme: "system",
  },
  preferences: {
    launchAtLogin: true,
    soundEnabled: true,
  },
  transcription: {
    language: "ja",
    autoTranscribe: true,
    confidenceThreshold: 0.8,
    enablePunctuation: true,
    enableTimestamps: false,
  },
  recording: {
    defaultFormat: "wav",
    sampleRate: 16000,
    autoStopSilence: true,
    silenceThreshold: 3,
    maxRecordingDuration: 60,
  },
  shortcuts: getDefaultShortcuts(),
  modelProvidersConfig: {
    defaultSpeechModel: "",
    defaultLanguageModel: "",
  },
};

// Track whether migrations have been run this session
let migrationCompleted = false;

/**
 * Initialize settings and run migrations if needed.
 * This should be called once at app startup.
 */
export async function initializeSettings(): Promise<void> {
  if (migrationCompleted) {
    return;
  }

  const result = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.id, SETTINGS_ID));

  if (result.length === 0) {
    // Create default settings if none exist (includes default presets)
    await createDefaultSettings();
    migrationCompleted = true;
    console.log("[Settings] Created default settings");
    return;
  }

  const record = result[0];
  let data = record.data;
  let needsUpdate = false;

  // Check if migration is needed
  if (record.version < CURRENT_SETTINGS_VERSION) {
    data = migrateSettings(data, record.version);
    needsUpdate = true;
    console.log(
      `[Settings] Migration complete: v${record.version} -> v${CURRENT_SETTINGS_VERSION}`,
    );
  }

  // Ensure default presets exist (for users who migrated before presets were added)
  if (
    !data.formatterConfig?.presets ||
    data.formatterConfig.presets.length === 0
  ) {
    data = {
      ...data,
      formatterConfig: {
        ...data.formatterConfig,
        presets: generateDefaultPresets(),
        activePresetId: data.formatterConfig?.activePresetId ?? null,
      },
    };
    needsUpdate = true;
    console.log("[Settings] Added default format presets");
  }

  // Save if any changes were made
  if (needsUpdate) {
    const now = new Date();
    await db
      .update(appSettings)
      .set({
        data: data,
        version: CURRENT_SETTINGS_VERSION,
        updatedAt: now,
      })
      .where(eq(appSettings.id, SETTINGS_ID));
  }

  migrationCompleted = true;
}

// Get all app settings (migrations should already be complete via initializeSettings)
export async function getAppSettings(): Promise<AppSettingsData> {
  const result = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.id, SETTINGS_ID));

  if (result.length === 0) {
    // Fallback: create default settings if none exist
    return await createDefaultSettings();
  }

  return result[0].data;
}

// Update app settings (shallow merge at top level only)
// IMPORTANT: When updating a section, always pass the complete section.
// This function does NOT deep merge nested objects.
export async function updateAppSettings(
  newSettings: Partial<AppSettingsData>,
): Promise<AppSettingsData> {
  const currentSettings = await getAppSettings();

  // Simple shallow merge - each top-level section is replaced entirely
  const mergedSettings: AppSettingsData = {
    ...currentSettings,
    ...newSettings,
  };

  const now = new Date();

  await db
    .update(appSettings)
    .set({
      data: mergedSettings,
      updatedAt: now,
    })
    .where(eq(appSettings.id, SETTINGS_ID));

  return mergedSettings;
}

// Replace all app settings (complete override)
export async function replaceAppSettings(
  newSettings: AppSettingsData,
): Promise<AppSettingsData> {
  const now = new Date();

  await db
    .update(appSettings)
    .set({
      data: newSettings,
      updatedAt: now,
    })
    .where(eq(appSettings.id, SETTINGS_ID));

  return newSettings;
}

// Get a specific setting section
export async function getSettingsSection<K extends keyof AppSettingsData>(
  section: K,
): Promise<AppSettingsData[K]> {
  const settings = await getAppSettings();
  return settings[section];
}

//! Update a specific setting section (replaces the entire section)
//! IMPORTANT: This replaces the entire section with newData.
//! Make sure to pass the complete section data, not partial updates.
export async function updateSettingsSection<K extends keyof AppSettingsData>(
  section: K,
  newData: AppSettingsData[K],
): Promise<AppSettingsData> {
  return await updateAppSettings({
    [section]: newData,
  } as Partial<AppSettingsData>);
}

// Reset settings to defaults
export async function resetAppSettings(): Promise<AppSettingsData> {
  // Generate presets first so we can set the first one as active
  const presets = generateDefaultPresets();

  // Generate settings with default presets
  const settingsWithPresets: AppSettingsData = {
    ...defaultSettings,
    formatterConfig: {
      ...defaultSettings.formatterConfig,
      presets: presets,
      activePresetId: presets[0]?.id ?? null, // 最初のプリセット（標準）を選択
    },
  };
  return await replaceAppSettings(settingsWithPresets);
}

// Generate default format presets
export function generateDefaultPresets() {
  const now = new Date().toISOString();

  return [
    {
      id: crypto.randomUUID(),
      name: "標準",
      type: "formatting" as const,
      modelId: "gpt-6-luna" as const,
      speechModelId: "gpt-transcribe" as const,
      formattingEnabled: true,
      instructions: DEFAULT_STANDARD_INSTRUCTIONS,
      isDefault: true,
      color: "green" as const,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      name: "カジュアル",
      type: "formatting" as const,
      modelId: "gpt-6-luna" as const,
      speechModelId: "gpt-transcribe" as const,
      formattingEnabled: true,
      instructions: DEFAULT_CASUAL_INSTRUCTIONS,
      isDefault: true,
      color: "orange" as const,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      name: "文字起こし",
      type: "formatting" as const,
      modelId: "gpt-6-luna" as const,
      speechModelId: "gpt-transcribe" as const,
      formattingEnabled: false,
      instructions: "",
      isDefault: true,
      color: "blue" as const,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: crypto.randomUUID(),
      name: "即時回答",
      type: "answering" as const,
      modelId: "gpt-6-luna" as const,
      speechModelId: "gpt-transcribe" as const,
      formattingEnabled: true,
      instructions: DEFAULT_ANSWERING_INSTRUCTIONS,
      isDefault: true,
      color: "purple" as const,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

// Create default settings (internal helper)
async function createDefaultSettings(): Promise<AppSettingsData> {
  const now = new Date();

  // Generate presets first so we can set the first one as active
  const presets = generateDefaultPresets();

  // Generate settings with default presets
  const settingsWithPresets: AppSettingsData = {
    ...defaultSettings,
    formatterConfig: {
      ...defaultSettings.formatterConfig,
      presets: presets,
      activePresetId: presets[0]?.id ?? null, // 最初のプリセット（標準）を選択
    },
  };

  const newSettings: NewAppSettings = {
    id: SETTINGS_ID,
    data: settingsWithPresets,
    version: CURRENT_SETTINGS_VERSION,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(appSettings).values(newSettings);
  return settingsWithPresets;
}

// Export default settings for reference
export { defaultSettings };
