import { describe, it, expect } from "vitest";
import { getPasteTarget } from "../../src/services/paste-target";

type Context = Parameters<typeof getPasteTarget>[0];

// テストに必要な項目だけを持つ文脈を作る
const context = (
  focusedElement: Record<string, unknown>,
  extra: { caret?: boolean; selectionEditable?: boolean } = {},
) =>
  ({
    focusedElement,
    metrics: { textMarkerSucceeded: extra.caret === true },
    textSelection: extra.selectionEditable === undefined ? null : { isEditable: extra.selectionEditable },
  }) as unknown as Context;

describe("貼り付け先の判定", () => {
  describe("Mac", () => {
    it("テキスト欄には貼り付ける", () => {
      expect(getPasteTarget(context({ role: "AXTextField" }), "darwin").isNativeTextInput).toBe(true);
      expect(getPasteTarget(context({ role: "AXTextArea" }), "darwin").isNativeTextInput).toBe(true);
    });

    it("ウェブページは、入力位置があるときだけ貼り付ける", () => {
      expect(getPasteTarget(context({ role: "AXWebArea" }, { caret: true }), "darwin").isWebEditable).toBe(true);
      expect(getPasteTarget(context({ role: "AXWebArea" }), "darwin").isWebEditable).toBe(false);
    });

    it("パスワード欄を見分ける", () => {
      expect(getPasteTarget(context({ role: "AXTextField", subrole: "AXSecureTextField" }), "darwin").isSecure).toBe(true);
    });

    it("入力欄でなければ貼り付けない", () => {
      const target = getPasteTarget(context({ role: "AXButton" }), "darwin");
      expect(target.isNativeTextInput || target.isWebEditable).toBe(false);
    });
  });

  describe("Windows", () => {
    it("テキスト欄（Edit）には貼り付ける", () => {
      expect(getPasteTarget(context({ role: "TextField" }), "win32").isNativeTextInput).toBe(true);
    });

    it("文書（Document）は、入力位置があるときだけ貼り付ける", () => {
      expect(getPasteTarget(context({ role: "TextArea" }, { caret: true }), "win32").isWebEditable).toBe(true);
      expect(getPasteTarget(context({ role: "TextArea" }), "win32").isWebEditable).toBe(false);
    });

    it("Chromium の入力欄（フォーカスが Group に付く）は、中の入力欄が編集できるときに貼り付ける", () => {
      expect(getPasteTarget(context({ role: "Group" }, { caret: true, selectionEditable: true }), "win32").isWebEditable).toBe(true);
      expect(getPasteTarget(context({ role: "Group" }, { caret: true, selectionEditable: false }), "win32").isWebEditable).toBe(false);
    });

    it("パスワード欄を見分ける", () => {
      expect(getPasteTarget(context({ role: "TextField", subrole: "SecureTextField" }), "win32").isSecure).toBe(true);
    });

    it("入力欄でなければ貼り付けない", () => {
      const target = getPasteTarget(context({ role: "Unknown" }), "win32");
      expect(target.isNativeTextInput || target.isWebEditable).toBe(false);
    });

    it("Mac の名前の部品は、Windows では入力欄として扱わない（逆も同じ）", () => {
      expect(getPasteTarget(context({ role: "AXTextField" }), "win32").isNativeTextInput).toBe(false);
      expect(getPasteTarget(context({ role: "TextField" }), "darwin").isNativeTextInput).toBe(false);
    });
  });

  it("文脈が取れなければ貼り付けない", () => {
    const target = getPasteTarget(null, "win32");
    expect(target.isNativeTextInput || target.isWebEditable).toBe(false);
  });
});
