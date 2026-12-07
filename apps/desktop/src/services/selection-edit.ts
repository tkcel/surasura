import type { GetAccessibilityContextResult } from "@surasura/types";

export function getEditTarget(result: GetAccessibilityContextResult) {
  const ctx = result.context;
  const sel = ctx?.textSelection;
  const field = ctx?.focusedElement;
  if (
    !ctx ||
    !field ||
    field.isSecure ||
    field.subrole === "AXSecureTextField" ||
    !sel?.selectedText?.trim() ||
    !sel.isEditable ||
    sel.isSecure ||
    sel.isPlaceholder ||
    sel.hasMultipleRanges ||
    // 選択範囲が読み取った本文からはみ出していた = 実際の選択の一部しか読めていない。
    // そのまま編集すると、選択全体が一部分の編集結果で置き換わってしまう。
    ctx.metrics?.errors?.some((e) => e.startsWith("SelectionRange clamped")) ||
    !sel.selectionRange ||
    sel.selectionRange.length !== sel.selectedText.length ||
    sel.selectedText.length > 8000
  )
    return null;
  return {
    text: sel.selectedText,
    demo: false,
    // Keep the focus fingerprint in this recording only. Never send it to the API.
    fingerprint: JSON.stringify([
      ctx.application.pid,
      ctx.windowInfo?.title,
      ctx.windowInfo?.url,
      field.role,
      field.title,
      field.description,
      sel.selectionRange.location,
      sel.preSelectionText?.slice(-64),
      sel.postSelectionText?.slice(0, 64),
    ]),
  };
}

/**
 * 書き換えられない場所（ウェブページの本文など）で選択されている文章。
 * スーパーモードで、選択した文章について質問するときに使う。
 */
export function getReadOnlySelection(result: GetAccessibilityContextResult) {
  const ctx = result.context;
  const sel = ctx?.textSelection;
  const field = ctx?.focusedElement;
  const text = sel?.selectedText;
  if (
    !text?.trim() ||
    field?.isSecure ||
    field?.subrole === "AXSecureTextField" ||
    sel?.isSecure ||
    sel?.isPlaceholder ||
    text.length > SELECTION_MAX
  )
    return null;
  return text;
}

/**
 * アクセシビリティで選択を読めなかったとき、コピー操作で読み取ってよいか。
 * ブラウザのページ本文などは、選択していてもアクセシビリティでは読めないことがある。
 * 入力欄にいるとき（選択がないときのコピーが行全体をコピーするエディタがある）、
 * 保護された入力欄、Finder（ファイルがコピーされる）では行わない。
 * 入力欄かどうかは役割で見る（Chrome はページ本文の AXWebArea も「編集できる」と報告する）。
 */
const INPUT_ROLES = ["AXTextField", "AXTextArea", "AXComboBox", "AXSearchField"];
export function canCopySelection(result: GetAccessibilityContextResult) {
  const ctx = result.context;
  const field = ctx?.focusedElement;
  return !(
    // ページ内の検索欄などが返ることがある。実際にカーソルがある入力欄だけを除く
    (INPUT_ROLES.includes(field?.role ?? "") && field?.isFocused !== false) ||
    field?.isSecure ||
    field?.subrole === "AXSecureTextField" ||
    ctx?.textSelection?.isSecure ||
    ctx?.application?.bundleIdentifier === "com.apple.finder"
  );
}

/**
 * 画面上で途中を「…」に省略されたリンクが入っているか（Slack は長い URL をこの形で返す）。
 * このまま編集して書き戻すと、リンクが壊れる。コピー操作なら元の URL を読める。
 */
export function hasShortenedLink(text: string) {
  return /[\w-]+(\.[\w-]+)+\/\S*…/.test(text);
}

/** リンクを含む文章か。選択範囲の上に貼ると、貼り付けずに選択範囲をリンクに変えるアプリがある（Slack など）。 */
export function containsLink(text: string) {
  return /https?:\/\/\S|(^|\s)[\w-]+(\.[\w-]+)+\/\S/i.test(text);
}

/**
 * 書き換えた結果が「元の文章＋続き」になっているとき、その続きを返す（そうでなければ null）。
 * 続きだけを選択範囲の末尾に足せば、元の文章のメンションやリンク（アプリ内の書式）を壊さずに済む。
 * 空白や改行の違いは無視して比べる（モデルが行末の空白を落とすことがある）。
 */
export function appendedPart(original: string, result: string) {
  let at = 0;
  for (const ch of original) {
    if (/\s/.test(ch)) continue;
    while (at < result.length && /\s/.test(result[at])) at++;
    if (result.slice(at, at + ch.length) !== ch) return null;
    at += ch.length;
  }
  const rest = result.slice(at);
  // 元の文章が空白や改行で終わっているなら、それを生かす（続きの先頭の空白は重ねない）
  return /\s$/.test(original) ? rest.replace(/^\s+/, "") : rest;
}

/**
 * スーパーモードで読むだけの選択（要約・質問の資料）の長さの上限。
 * 書き換える選択は 8000 字まで（getEditTarget）。それより長い選択は、読むだけの選択として扱われ、結果はカードに出る。
 */
export const SELECTION_MAX = 30000;

/**
 * 選択した文章が長すぎて使えないか。長すぎる選択は「選択なし」として進めず、利用者に知らせる
 * （黙って進めると、選んだ文章についての頼みごとが、文章なしの質問として処理されてしまう）。
 */
export function selectionTooLong(text: string | null | undefined) {
  return (text?.length ?? 0) > SELECTION_MAX;
}

/** コピー操作で読み取った文章を、スーパーモードで使える形にする（空や長すぎるものは使わない）。 */
export function copiedSelection(text: string | undefined) {
  return text?.trim() && text.length <= SELECTION_MAX ? text : "";
}

/** スーパーモードの依頼と結果。発話の内容から、モデルが動作を決める（services/super-mode.ts）。 */
export interface SuperModeRequest {
  /** 選択されている文章（なければ空） */
  selected: string;
  /** 選択範囲を書き換えられるか */
  editable: boolean;
  demo?: boolean;
  /** edit: 選択範囲を書き換える / answer: 答えを表示する / open: ページを開く */
  kind?: "edit" | "answer" | "open";
  url?: string;
  /** answer: ウェブ検索で参照したページ（カードに表示する） */
  sources?: SuperSource[];
}

export interface SuperSource {
  title: string;
  url: string;
}

export function matchesEditTarget(
  original: NonNullable<ReturnType<typeof getEditTarget>>,
  current: GetAccessibilityContextResult,
) {
  const target = getEditTarget(current);
  return (
    !original.demo &&
    target !== null &&
    target.text === original.text &&
    target.fingerprint === original.fingerprint
  );
}
