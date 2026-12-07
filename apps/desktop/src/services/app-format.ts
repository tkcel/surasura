// 貼り付け先のアプリに合わせた書式の決まり。
// アプリ名（ネイティブアプリ）と、ブラウザで開いているサイトのホスト名から書式を1つ選び、
// その説明をユーザーメッセージの「貼り付け先の書式」として渡す。
// 固定のプロンプト側には入れない（先頭を共通に保ち、プロンプトキャッシュを効かせるため）。
// ここにないアプリは null（各プロンプトの既定 = 装飾のないプレーンテキスト）。

const FORMATS: Record<string, string> = {
  // Slack は貼り付けた文字列を標準の Markdown として解釈する（実機で確認: *x* は斜体、**x** が太字、
  // ~x~ は変換されず ~~x~~ が取り消し線、「## 」の行は太字の行、「- 」「1. 」はリスト、「・」はそのまま）。
  slack:
    "Slack。貼り付けると Markdown として表示される。太字は **太字**（アスタリスク2つ。1つだと斜体になる）、取り消し線は ~~取り消し~~、コードは `コード`、複数行のコードは ``` で囲む、引用は行頭に「> 」。箇条書きは行頭に「- 」、手順は「1. 」。表は表示されないので使わない。見出しが必要なら **太字** の1行にする。URL はそのまま書く。",
  aiChat:
    "AI チャットの入力欄（ChatGPT、Claude、Gemini など）。Markdown を使う。箇条書きは「- 」、手順は「1. 」、強調は **太字**、コードは `コード` と ``` のコードブロック。依頼が長く複数の観点を含むときだけ「## 見出し」で区切る。短い依頼は装飾せず、そのままの文章にする。",
  markdown:
    "Markdown を表示できるアプリ（Notion、Obsidian、GitHub など）。標準の Markdown を使う。見出しは「## 」、箇条書きは「- 」、手順は「1. 」、チェック項目は「- [ ] 」、強調は **太字**、コードは `コード` と ``` のコードブロック、引用は「> 」。比較や一覧を求められたときは表を使ってよい。",
  discord:
    "Discord。Markdown を使う。強調は **太字**、斜体は *斜体*、コードは `コード` と ``` のコードブロック、引用は「> 」、箇条書きは「- 」、手順は「1. 」。表は表示されないので使わない。段落は短くする。",
  chat:
    "チャット（Teams、LINE、Chatwork、メッセージなど）。記法は表示されないので、*、#、` などの記号による装飾は使わない。短い段落にし、箇条書きは行頭に「・」、手順は「1. 」。",
  mail:
    "メール。記法は表示されないので、*、#、` などの記号による装飾は使わない。宛名、本文、結びを改行で分け、段落の間は空行を1つ入れる。箇条書きは行頭に「・」、手順は「1. 」。",
  document:
    "文書作成アプリ（Google ドキュメント、Word、Pages、スライド、表計算など）。記法は表示されないので、*、#、` などの記号による装飾は使わない。段落を分け、箇条書きは行頭に「・」、手順は「1. 」。",
  social:
    "SNS の投稿欄。記法は表示されないので、記号による装飾は使わない。短い段落にし、箇条書きは行頭に「・」。",
  code:
    "コードエディタまたはターミナル。記号による装飾や箇条書きは足さず、プレーンテキストにする。コマンド、コード、ファイル名、識別子は一字一句そのまま保つ。",
};

// ネイティブアプリ: アプリ名（小文字）に含まれる語で判定する。上から順に見る。
const APPS: [string, string[]][] = [
  ["slack", ["slack"]],
  ["discord", ["discord"]],
  ["aiChat", ["chatgpt", "claude", "gemini", "copilot", "perplexity", "codex", "cursor", "windsurf"]],
  ["markdown", ["notion", "obsidian", "github", "linear", "bear", "typora", "craft", "logseq", "zed"]],
  ["chat", ["teams", "line", "chatwork", "messages", "メッセージ", "messenger", "whatsapp", "telegram", "zoom", "google chat"]],
  ["mail", ["mail", "メール", "outlook", "spark", "thunderbird", "gmail"]],
  ["document", ["word", "pages", "keynote", "powerpoint", "excel", "numbers", "textedit", "テキストエディット", "メモ", "notes", "onenote"]],
  ["code", ["terminal", "ターミナル", "iterm", "warp", "ghostty", "kitty", "alacritty", "code", "xcode", "intellij", "pycharm", "webstorm", "android studio", "sublime", "vim"]],
];

// ブラウザ: ホスト名が一致するか、そのサブドメインのとき。path まで見る必要があるものは扱わない。
const SITES: [string, string[]][] = [
  ["slack", ["app.slack.com", "slack.com"]],
  ["discord", ["discord.com"]],
  ["aiChat", ["chatgpt.com", "chat.openai.com", "claude.ai", "gemini.google.com", "copilot.microsoft.com", "perplexity.ai", "grok.com", "notebooklm.google.com", "aistudio.google.com"]],
  ["markdown", ["notion.so", "notion.com", "github.com", "gitlab.com", "linear.app", "zenn.dev", "qiita.com", "esa.io", "hackmd.io", "note.com", "backlog.com", "backlog.jp", "atlassian.net"]],
  ["chat", ["teams.microsoft.com", "teams.live.com", "chatwork.com", "chat.google.com", "messenger.com", "web.whatsapp.com", "web.telegram.org"]],
  ["mail", ["mail.google.com", "outlook.office.com", "outlook.live.com", "outlook.office365.com", "mail.yahoo.co.jp"]],
  ["document", ["docs.google.com", "sheets.google.com", "slides.google.com", "office.com", "sharepoint.com", "canva.com", "figma.com"]],
  ["social", ["x.com", "twitter.com", "facebook.com", "instagram.com", "threads.net", "threads.com", "linkedin.com", "bsky.app"]],
];

const BROWSER = /(^|[^a-z])(chrome|safari|firefox|edge|arc|brave|opera|vivaldi|chromium|dia|orion|zen)([^a-z]|$)/;

export function appFormatKey(appName = "", appSite = ""): string | null {
  const site = appSite.toLowerCase().replace(/^www\./, "");
  if (site)
    for (const [key, hosts] of SITES)
      if (hosts.some((h) => site === h || site.endsWith("." + h))) return key;
  const name = appName.toLowerCase().trim();
  // ブラウザで、知らないサイト（またはサイト不明）のときは決めない。
  // 「Microsoft Edge」を Word などと取り違えないよう、ブラウザはアプリ名で判定しない。
  if (!name || BROWSER.test(name)) return null;
  for (const [key, words] of APPS)
    if (words.some((w) => (/^[a-z ]+$/.test(w) ? new RegExp(`(^|[^a-z])${w}([^a-z]|$)`).test(name) : name.includes(w))))
      return key;
  return null;
}

export function appFormat(appName?: string, appSite?: string): string | null {
  const key = appFormatKey(appName, appSite);
  return key ? FORMATS[key] : null;
}
