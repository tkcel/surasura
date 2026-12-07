import type { GetAccessibilityContextResult } from "@surasura/types";

// 貼り付け先のアプリ。整形のときにアプリに合う書式（Slack の記法、Markdown など）を選ぶために使う。
// ブラウザのときは、開いているページの URL からホスト名だけを取り出す。
// パス・クエリは使わない（OpenAI へも送らない）。
export function getAppTarget(context: GetAccessibilityContextResult["context"] | undefined) {
  const name = context?.application?.name?.slice(0, 150) || undefined;
  let site: string | undefined;
  try {
    const url = new URL(context?.windowInfo?.url ?? "");
    if (/^https?:$/.test(url.protocol) && /^[a-z0-9.-]{1,100}$/.test(url.hostname)) site = url.hostname;
  } catch {
    // URL がない、または URL として読めない
  }
  return { name, site };
}

// 入力欄の前後の文章とウィンドウ名。整形のときに、書きかけの文章とのつながりや表記を合わせるために使う。
// 何も選択していなくても読み取る。文字を打てる入力欄にカーソルがあるときだけで、
// パスワード欄と、パスワード管理アプリでは読み取らない。送る量は下の文字数まで。
const BEFORE_MAX = 1000;
const AFTER_MAX = 300;
const TITLE_MAX = 100;
const PRIVATE_APPS = /1password|bitwarden|lastpass|keepass|dashlane|keeper|enpass|keychain|キーチェーン|パスワード|passwords/i;

export function getAppSurroundings(context: GetAccessibilityContextResult["context"] | undefined) {
  const app = (context?.application?.name ?? "") + " " + (context?.application?.bundleIdentifier ?? "");
  const sel = context?.textSelection;
  if (!context || PRIVATE_APPS.test(app) || context.focusedElement?.isSecure || sel?.isSecure) return {};
  const windowTitle = context.windowInfo?.title?.trim().slice(0, TITLE_MAX) || undefined;
  if (!sel?.isEditable || sel.isPlaceholder) return { windowTitle };
  return {
    windowTitle,
    textBefore: sel.preSelectionText?.slice(-BEFORE_MAX) || undefined,
    textAfter: sel.postSelectionText?.slice(0, AFTER_MAX) || undefined,
  };
}

// 音声認識に渡す、画面上の固有名詞らしい語（英字の語、カタカナ語、「〇〇さん」の名前）。
// 前後の文章とウィンドウ名から拾う。認識が人名や製品名を取り違えにくくなる。
const TERM = /[A-Za-z][A-Za-z0-9+#.-]{2,}|[ァ-ヴー]{3,}|[一-龠々]{1,4}(?=さん|様|氏|くん)/g;
const TERMS_MAX = 20;
const TERMS_CHARS = 160;

export function getContextTerms(context: GetAccessibilityContextResult["context"] | undefined): string[] {
  const { windowTitle = "", textBefore = "", textAfter = "" } = getAppSurroundings(context);
  // カーソルに近い語を優先する（直前の文章は後ろから、直後の文章は前から）
  const found = [
    ...(textBefore.match(TERM) ?? []).reverse(),
    ...(textAfter.match(TERM) ?? []),
    ...(windowTitle.match(TERM) ?? []),
  ];
  const terms: string[] = [];
  let chars = 0;
  for (const term of new Set(found)) {
    if (terms.length >= TERMS_MAX || chars + term.length > TERMS_CHARS) break;
    if (term.length > 30) continue;
    terms.push(term);
    chars += term.length + 2;
  }
  return terms;
}
