import type { GetAccessibilityContextResult } from "@surasura/types";

// 自動で貼り付けてよい場所（文字を打てる入力欄）にカーソルがあるかを判定する。
// Mac と Windows では、補助プログラムが返す部品の種類（role）の名前が違う。
//   Mac:     AXTextField / AXTextArea / AXComboBox / AXWebArea、subrole に AXSecureTextField / AXSearchField
//   Windows: TextField（Edit）/ TextArea（Document）/ Group / Unknown、subrole に SecureTextField
// どちらでもなければ貼り付けず、結果のパネルを出す（打てない場所に貼って結果を失わないため）

type Context = NonNullable<GetAccessibilityContextResult>["context"];

const MAC_EDITABLE_ROLES = new Set(["AXTextField", "AXTextArea", "AXComboBox"]);
const MAC_EDITABLE_SUBROLES = new Set(["AXSecureTextField", "AXSearchField"]);

export interface PasteTarget {
  /** OS の入力欄（テキスト欄など） */
  isNativeTextInput: boolean;
  /** ウェブページや文書の中の、文字を打てる場所 */
  isWebEditable: boolean;
  /** パスワード欄 */
  isSecure: boolean;
}

export function getPasteTarget(context: Context | null | undefined, platform: NodeJS.Platform = process.platform): PasteTarget {
  const element = context?.focusedElement;
  const role = element?.role ?? "";
  const subrole = element?.subrole ?? "";
  // 選択かカーソル（入力位置）を読めたか。読めていれば、その部品は実際に文字を打てる状態にある
  const hasCaret = context?.metrics?.textMarkerSucceeded === true;

  if (platform === "win32") {
    return {
      isNativeTextInput: role === "TextField",
      // Document（メモ帳・Word・ブラウザのページ全体）は、読むだけのページでも同じ種類になるので、
      // 入力位置があるときだけ貼り付ける。Chromium の入力欄（Slack・Notion など）は、
      // フォーカスが Group などに付くことがあり、その中の入力欄が編集できると分かったときに貼り付ける
      isWebEditable: hasCaret && (role === "TextArea" || context?.textSelection?.isEditable === true),
      isSecure: subrole === "SecureTextField" || element?.isSecure === true,
    };
  }

  return {
    // isEditable は入力欄でない部品でも true になることがあるので、種類で判定する
    isNativeTextInput: MAC_EDITABLE_ROLES.has(role) || MAC_EDITABLE_SUBROLES.has(subrole),
    // AXWebArea（Electron やブラウザ）は、ページ全体が「編集できる」と返ることがあるので、入力位置があるときだけ
    isWebEditable: role === "AXWebArea" && hasCaret,
    isSecure: subrole === "AXSecureTextField",
  };
}
