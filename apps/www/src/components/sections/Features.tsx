import { BookA, History, LayoutTemplate, MessageSquareQuote, ScanText, SlidersHorizontal } from "lucide-react";
import { FadeInUp, StaggerContainer } from "../motion";

const formats = [
  { apps: "Slack・Notion・AI チャット", rule: "Markdown", sample: "- 箇条書きや **太字** を使う" },
  { apps: "メール・チャット・文書作成", rule: "記号なしの文章", sample: "宛名・本文・結びを改行で分ける" },
  { apps: "ターミナル・エディタ", rule: "そのまま", sample: "コマンドやコードを一字一句保つ" },
];

const features = [
  {
    icon: ScanText,
    title: "前後の文章を読んで合わせる",
    description: "入力欄の前後の文章を読み取り、言葉づかいや、人名・用語の表記を文脈に合わせます。",
    accent: false,
  },
  {
    icon: MessageSquareQuote,
    title: "話し言葉を、書き言葉に",
    description: "「えーっと」や言い直しを取り除き、句読点と改行を入れます。「はてな」と言えば「？」に。",
    accent: true,
  },
  {
    icon: BookA,
    title: "辞書",
    description: "社名や人名、専門用語を登録しておくと、聞き取りと表記が安定します。",
    accent: true,
  },
  {
    icon: SlidersHorizontal,
    title: "プリセット",
    description: "標準・カジュアル・即時回答を用意。AI への指示を書いて、自分用のプリセットも作れます。",
    accent: false,
  },
  {
    icon: History,
    title: "履歴",
    description: "入力した文章はあとから検索してコピーできます。直前の結果をもう一度貼り付けることも。",
    accent: false,
  },
];

export function Features() {
  return (
    <section id="features" className="relative scroll-mt-16 overflow-hidden bg-nm-surface py-20 md:py-24">
      <img
        src="/nyoro.svg"
        alt=""
        className="absolute -bottom-32 -left-40 w-[500px] rotate-[-20deg] opacity-10"
      />

      <div className="relative mx-auto max-w-5xl px-4 sm:px-6">
        <div className="mb-14 text-center">
          <p className="mb-3 text-sm font-semibold tracking-wide text-primary-600">整え方</p>
          <h2 className="mb-4 text-3xl font-bold tracking-tight text-gray-900 md:text-4xl">
            文字起こしで
            <br className="sm:hidden" />
            終わらせない。
          </h2>
          <p className="mx-auto max-w-xl text-gray-500 sm:text-lg">
            聞き取った言葉を、入力する場所にふさわしい文章へ。手で直す時間を減らします。
          </p>
        </div>

        <StaggerContainer className="grid gap-6 md:grid-cols-6">
          {/* 貼り付け先に合わせた書式 */}
          <FadeInUp className="md:col-span-6">
            <div className="rounded-3xl bg-nm-surface p-7 shadow-nm-raised-lg md:p-10">
              <div className="flex flex-col gap-8 md:flex-row md:items-center">
                <div className="md:w-2/5">
                  <div className="mb-5 flex size-12 items-center justify-center rounded-xl bg-nm-surface shadow-nm-raised-sm">
                    <LayoutTemplate size={22} className="text-primary-600" />
                  </div>
                  <h3 className="mb-3 text-xl font-bold text-gray-900 md:text-2xl">
                    貼り付け先のアプリに合わせた書式
                  </h3>
                  <p className="text-sm leading-relaxed text-gray-500 md:text-[15px]">
                    いま入力しようとしているアプリを見て、書式を選びます。同じ話し方のまま、Slack
                    では箇条書きに、メールでは読みやすい文章になります。
                  </p>
                </div>
                <ul className="flex-1 space-y-3">
                  {formats.map((format) => (
                    <li
                      key={format.apps}
                      className="flex flex-col gap-1.5 rounded-2xl bg-nm-surface px-5 py-4 shadow-nm-inset-sm sm:flex-row sm:items-center sm:gap-4"
                    >
                      <span className="text-sm font-semibold text-gray-800 sm:w-52 sm:shrink-0">
                        {format.apps}
                      </span>
                      <span className="inline-flex w-fit shrink-0 rounded-full bg-primary-100 px-2.5 py-0.5 text-xs font-semibold text-primary-700">
                        {format.rule}
                      </span>
                      <span className="text-xs text-gray-500">{format.sample}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </FadeInUp>

          {features.map((feature, index) => (
            <FadeInUp key={feature.title} hoverLift className={`h-full ${index < 2 ? "md:col-span-3" : "md:col-span-2"}`}>
              <div className="h-full rounded-2xl bg-nm-surface p-7 shadow-nm-raised-md">
                <div className="mb-5 flex size-12 items-center justify-center rounded-xl bg-nm-surface shadow-nm-raised-sm">
                  <feature.icon size={22} className={feature.accent ? "text-accent-500" : "text-primary-600"} />
                </div>
                <h3 className="mb-2 text-lg font-bold text-gray-900">{feature.title}</h3>
                <p className="text-sm leading-relaxed text-gray-500">{feature.description}</p>
              </div>
            </FadeInUp>
          ))}
        </StaggerContainer>
      </div>
    </section>
  );
}
