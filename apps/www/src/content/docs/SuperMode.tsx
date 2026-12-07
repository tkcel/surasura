import {
  DocsH1,
  DocsH2,
  DocsH3,
  DocsP,
  DocsList,
  DocsListItem,
  DocsOrderedList,
  DocsNote,
  DocsTable,
  DocsTh,
  DocsTd,
  DocsLink,
  Strong,
  Kbd,
  NextPage,
  RelatedPages,
} from "./components";

export function SuperMode() {
  return (
    <>
      <DocsH1>スーパーモード</DocsH1>

      <DocsP>
        スーパーモードは、話しかけて「頼む」ための機能です。
        ふつうの音声入力は話した内容をそのまま文章にしますが、スーパーモードでは、選んだ文章の書き換えや、質問への回答、ウェブでの調べものを頼めます。
        何をするかは、文章を選んでいるかどうかと、話した内容からsurasuraが判断します。
      </DocsP>

      <DocsH2>使い方</DocsH2>

      <DocsOrderedList>
        <DocsListItem>
          <Kbd>Cmd + Fn</Kbd>（macOS）または <Kbd>Ctrl + Win + Shift</Kbd>（Windows）を<Strong>1回押して離す</Strong>
        </DocsListItem>
        <DocsListItem>頼みたいことを話す（例: 「もっと短くして」「これはどういう意味？」）</DocsListItem>
        <DocsListItem>
          同じキーをもう一度押す（音声入力のキーを押しても終われます）
        </DocsListItem>
        <DocsListItem>書き換えた文章が入力されるか、答えのカードが表示される</DocsListItem>
      </DocsOrderedList>

      <DocsNote>
        スーパーモード中は、ウィジェットが紫色になります。途中でやめたいときは、録音キャンセルのキー（初期設定は <Kbd>Esc</Kbd>）を押してください。
      </DocsNote>

      <DocsH2>できること</DocsH2>

      <DocsTable>
        <thead>
          <tr>
            <DocsTh>状況</DocsTh>
            <DocsTh>話す内容の例</DocsTh>
            <DocsTh>結果</DocsTh>
          </tr>
        </thead>
        <tbody>
          <tr>
            <DocsTd>入力欄の文章を選んでいる</DocsTd>
            <DocsTd>「短くして」「敬語にして」「英語にして」</DocsTd>
            <DocsTd>選んだ文章が、その場で書き換わる</DocsTd>
          </tr>
          <tr>
            <DocsTd>文章を選んでいる</DocsTd>
            <DocsTd>「これはどういう意味？」「要点を3つにまとめて」</DocsTd>
            <DocsTd>答えがカードに表示される（選んだ文章は変わらない）</DocsTd>
          </tr>
          <tr>
            <DocsTd>何も選んでいない</DocsTd>
            <DocsTd>「今日の東京の天気は？」「〇〇の最新バージョンは？」</DocsTd>
            <DocsTd>ウェブを調べて、答えと出典をカードに表示する</DocsTd>
          </tr>
          <tr>
            <DocsTd>何も選んでいない</DocsTd>
            <DocsTd>「〇〇の公式サイトを開いて」「〇〇を検索して」</DocsTd>
            <DocsTd>そのページをブラウザで開く</DocsTd>
          </tr>
        </tbody>
      </DocsTable>

      <DocsH3>文章を書き換える</DocsH3>
      <DocsP>
        メールやチャットの入力欄で文章を選び、どう直したいかを話します。
        書き換えた文章は、選んでいた部分と置き換わります。貼り付け先のアプリに合わせて、書式（Markdownを使うか、記号を使わないか）も整えます。
      </DocsP>
      <DocsList>
        <DocsListItem>「もっと丁寧にして」「カジュアルにして」</DocsListItem>
        <DocsListItem>「半分の長さにして」「箇条書きにして」</DocsListItem>
        <DocsListItem>「誤字を直して」「英語に訳して」</DocsListItem>
      </DocsList>

      <DocsH3>選んだ文章について質問する</DocsH3>
      <DocsP>
        ウェブページやPDFなど、書き換えられない場所の文章を選んだときは、質問として扱います。
        入力欄の文章でも、「どういう意味？」のように質問すれば、書き換えずに答えを表示します。
      </DocsP>

      <DocsH3>ウェブで調べる・ページを開く</DocsH3>
      <DocsP>
        何も選ばずに質問すると、必要に応じてウェブを検索して答えます。答えのカードには、参考にしたページへのリンクが付きます。
        「開いて」「検索して」と頼むと、答える代わりにそのページを開きます。
      </DocsP>

      <DocsNote>
        文章を選んでいるときは、ウェブ検索を使いません。選んだ文章が検索に送られることはありません。
      </DocsNote>

      <DocsH2>答えのカード</DocsH2>

      <DocsP>
        質問への答えは、ウィジェットの上にカードで表示されます。使っているアプリの操作を邪魔しないよう、カードを出してもアプリのフォーカスは移りません。
      </DocsP>
      <DocsList>
        <DocsListItem><Strong>コピー</Strong>: 答えをクリップボードにコピーします</DocsListItem>
        <DocsListItem><Strong>出典</Strong>: ウェブを調べたときは、参考にしたページを開けます</DocsListItem>
        <DocsListItem><Strong>閉じる</Strong>: 「×」を押すまで、または次の答えが出るまで表示されたままです</DocsListItem>
      </DocsList>

      <DocsH2>設定</DocsH2>

      <DocsP>
        スーパーモードの設定は、設定画面の「ショートカット」にあります。
      </DocsP>
      <DocsList>
        <DocsListItem>
          <Strong>ショートカットキー</Strong>: 好きなキーに変えられます。使わない場合は無効にもできます
        </DocsListItem>
        <DocsListItem>
          <Strong>モデル</Strong>: GPT-6 Luna（速くて安い、初期設定）と GPT-6.1 Terra（より高品質、料金は約10倍）から選べます
        </DocsListItem>
      </DocsList>

      <DocsNote>
        お使いのAPIキーで選んだモデルが使えない場合は、自動で GPT-5 Mini に切り替わり、その旨の通知が表示されます。
      </DocsNote>

      <DocsH2>うまくいかないとき</DocsH2>

      <DocsList>
        <DocsListItem>
          <Strong>書き換えたいのに、答えのカードが出る</Strong>: 選んだ場所が書き換えられない場所（ウェブページの本文など）か、頼み方が質問になっています。「〜にして」「〜に直して」と頼んでください
        </DocsListItem>
        <DocsListItem>
          <Strong>選んだ文章が読み取られない</Strong>: アクセシビリティの権限が必要です。<DocsLink to="/docs/troubleshooting">トラブルシューティング</DocsLink>を確認してください
        </DocsListItem>
        <DocsListItem>
          <Strong>エラーの通知が出る</Strong>: APIキーや利用枠に問題があると、原因を書いた通知が表示されます
        </DocsListItem>
      </DocsList>

      <NextPage current="super-mode" />

      <RelatedPages
        links={[
          { to: "/docs/settings", title: "設定", description: "ショートカットキーの変更" },
          { to: "/docs/presets", title: "プリセット", description: "ふつうの音声入力の整形スタイル" },
        ]}
      />
    </>
  );
}
