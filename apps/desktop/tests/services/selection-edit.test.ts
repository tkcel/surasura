import { describe, expect, it } from "vitest";
import type { GetAccessibilityContextResult } from "@surasura/types";
import {
  canCopySelection,
  copiedSelection,
  getEditTarget,
  getReadOnlySelection,
  matchesEditTarget,
  selectionTooLong,
} from "../../src/services/selection-edit";

function capture() {
  return {
    context: {
      application: { pid: 1 },
      windowInfo: { title: "文書" },
      focusedElement: { role: "AXTextArea", title: "本文", isSecure: false },
      textSelection: {
        selectedText: "明日の予定",
        isEditable: true,
        selectionRange: { location: 4, length: 5 },
      },
    },
  } as GetAccessibilityContextResult;
}

describe("選択文の音声編集", () => {
  it("同じ入力先と選択範囲だけを置換する", () => {
    const original = getEditTarget(capture())!;
    expect(matchesEditTarget(original, capture())).toBe(true);
    for (const change of [
      (c: NonNullable<GetAccessibilityContextResult["context"]>) => {
        c.application.pid++;
      },
      (c: NonNullable<GetAccessibilityContextResult["context"]>) => {
        c.windowInfo!.title = "別の文書";
      },
      (c: NonNullable<GetAccessibilityContextResult["context"]>) => {
        c.textSelection!.selectionRange!.location++;
      },
      (c: NonNullable<GetAccessibilityContextResult["context"]>) => {
        c.textSelection!.selectedText = "昨日の予定";
      },
    ]) {
      const updated = capture();
      change(updated.context!);
      expect(matchesEditTarget(original, updated)).toBe(false);
    }
    expect(matchesEditTarget({ ...original, demo: true }, capture())).toBe(
      false,
    );
  });
  it("保護された入力欄、複数選択、部分的な読み取りを拒否する", () => {
    for (const patch of [
      { isSecure: true },
      { isEditable: false },
      { hasMultipleRanges: true },
      { selectedText: "" },
      { selectedText: "途中" },
    ]) {
      const c = capture();
      Object.assign(c.context!.textSelection!, patch);
      expect(getEditTarget(c)).toBeNull();
    }
  });
  it("スーパーモード: 書き換えられない場所の選択も、質問の資料として読み取る", () => {
    const readOnly = capture();
    readOnly.context!.textSelection!.isEditable = false;
    expect(getEditTarget(readOnly)).toBeNull();
    expect(getReadOnlySelection(readOnly)).toBe("明日の予定");
    for (const patch of [
      { selectedText: "" },
      { selectedText: "  " },
      { isSecure: true },
      { isPlaceholder: true },
      { selectedText: "文".repeat(30001) },
    ]) {
      const c = capture();
      Object.assign(c.context!.textSelection!, patch);
      expect(getReadOnlySelection(c)).toBeNull();
    }
    // 書き換える上限（8000 字）を超える選択は、編集の対象にはしないが、読むだけの選択としては使う
    const long = capture();
    Object.assign(long.context!.textSelection!, { selectedText: "文".repeat(8001), selectionRange: { location: 0, length: 8001 } });
    expect(getEditTarget(long)).toBeNull();
    expect(getReadOnlySelection(long)).toHaveLength(8001);
    const secureField = capture();
    secureField.context!.focusedElement!.isSecure = true;
    expect(getReadOnlySelection(secureField)).toBeNull();
  });
  it("スーパーモード: 選択を読めないとき、入力欄と Finder 以外ではコピー操作で読み取る", () => {
    // ブラウザのページ本文（入力欄にいない）や、何も読み取れなかったとき
    expect(canCopySelection({ context: null } as GetAccessibilityContextResult)).toBe(true);
    const page = capture();
    // Chrome は、ページ本文（AXWebArea）も「編集できる」と報告する
    Object.assign(page.context!.focusedElement!, { role: "AXWebArea", isEditable: true, isFocused: true });
    expect(canCopySelection(page)).toBe(true);
    // 入力欄（選択がないときのコピーが行全体をコピーするエディタがある）、保護された欄、Finder
    const field = capture();
    Object.assign(field.context!.focusedElement!, { isEditable: true, isFocused: true });
    expect(canCopySelection(field)).toBe(false);
    // ページ内の検索欄のように、カーソルのない入力欄が返ってきたときはコピーで読み取る
    Object.assign(field.context!.focusedElement!, { isFocused: false });
    expect(canCopySelection(field)).toBe(true);
    const secure = capture();
    secure.context!.focusedElement!.isSecure = true;
    expect(canCopySelection(secure)).toBe(false);
    const finder = capture();
    Object.assign(finder.context!.application, { bundleIdentifier: "com.apple.finder" });
    expect(canCopySelection(finder)).toBe(false);
    expect(copiedSelection("記事の段落")).toBe("記事の段落");
    for (const text of [undefined, "", "  ", "文".repeat(30001)]) expect(copiedSelection(text)).toBe("");
  });
  it("スーパーモード: 長すぎる選択は、選択なしとは区別する（利用者に知らせるため）", () => {
    expect(selectionTooLong("文".repeat(30001))).toBe(true);
    for (const text of [undefined, "", "文".repeat(30000)]) expect(selectionTooLong(text)).toBe(false);
  });
  it("選択範囲が読み取った本文からはみ出していたら（一部しか読めていない）拒否する", () => {
    const c = capture();
    c.context!.metrics = {
      errors: ["SelectionRange clamped: original exceeded content bounds"],
    } as NonNullable<GetAccessibilityContextResult["context"]>["metrics"];
    expect(getEditTarget(c)).toBeNull();
  });
});

describe("リンクを含む選択文", () => {
  it("途中を省略されたリンクを見分ける", async () => {
    const { hasShortenedLink } = await import("../../src/services/selection-edit");
    expect(hasShortenedLink("docs.google.com/spreadsheets/d/1l70GTeP8FWP…/edit?gid=0#gid=0\n設問7について")).toBe(true);
    expect(hasShortenedLink("https://docs.google.com/spreadsheets/d/abc/edit\n設問7について")).toBe(false);
    expect(hasShortenedLink("そうですね…あとで確認します")).toBe(false);
  });
  it("リンクを含む文章を見分ける", async () => {
    const { containsLink } = await import("../../src/services/selection-edit");
    expect(containsLink("https://example.com/a\n本文")).toBe(true);
    expect(containsLink("docs.google.com/spreadsheets/d/x\n本文")).toBe(true);
    expect(containsLink("@山田\nhttps://example.com/a\n本文")).toBe(true);
    expect(containsLink("v1.2 のリリースです。A/B テストも行います")).toBe(false);
  });
});

describe("元の文章に続きを足す書き換え", () => {
  it("続きだけを取り出す（空白や改行の違いは無視する）", async () => {
    const { appendedPart } = await import("../../src/services/selection-edit");
    expect(appendedPart("@山田 \nhttps://example.com/a\n本文です。", "@山田\nhttps://example.com/a\n本文です。\n追記しました。")).toBe("\n追記しました。");
    expect(appendedPart("本文です。\n", "本文です。\n追記しました。")).toBe("追記しました。");
    expect(appendedPart("本文です。", "本文です。")).toBe("");
  });
  it("元の文章が変わっていれば null", async () => {
    const { appendedPart } = await import("../../src/services/selection-edit");
    expect(appendedPart("金曜までに出します。", "月曜までに出します。追記しました。")).toBeNull();
    expect(appendedPart("本文です。", "本文")).toBeNull();
  });
});
