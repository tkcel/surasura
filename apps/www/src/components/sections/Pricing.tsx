import { Code2, KeyRound, MicOff, Wallet } from "lucide-react";
import { FadeInUp, StaggerContainer } from "../motion";

const cards = [
  {
    icon: Wallet,
    title: "月額料金なし",
    description:
      "アプリは無料。AI の利用料は、使った分だけ OpenAI に直接支払います。使わない月は 0 円です。",
  },
  {
    icon: KeyRound,
    title: "サーバーを通さない",
    description:
      "surasura にはサーバーがありません。あなたの API キーで、お使いの端末から OpenAI と直接通信します。",
  },
  {
    icon: MicOff,
    title: "音声を保存しない",
    description: "録音した音声はファイルに残しません。履歴に残るのは、入力したテキストだけです。",
  },
  {
    icon: Code2,
    title: "ソースコードを公開",
    description: "アプリが何をしているかは、GitHub でいつでも確かめられます。",
  },
];

export function Pricing() {
  return (
    <section id="pricing" className="scroll-mt-16 bg-nm-surface py-20 md:py-24">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="mb-14 text-center">
          <p className="mb-3 text-sm font-semibold tracking-wide text-accent-600">料金とプライバシー</p>
          <h2 className="mb-4 text-3xl font-bold tracking-tight text-gray-900 md:text-4xl">
            自分の API キーで、
            <br className="sm:hidden" />
            直接つながる。
          </h2>
          <p className="mx-auto max-w-xl text-gray-500 sm:text-lg">
            OpenAI の API キーを設定するだけ。間に入るサービスはありません。
          </p>
        </div>

        <StaggerContainer className="grid gap-6 sm:grid-cols-2">
          {cards.map((card) => (
            <FadeInUp key={card.title} className="h-full">
              <div className="flex h-full gap-5 rounded-2xl bg-nm-surface p-7 shadow-nm-raised-md">
                <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-nm-surface shadow-nm-raised-sm">
                  <card.icon size={22} className="text-accent-500" />
                </div>
                <div>
                  <h3 className="mb-1.5 text-lg font-bold text-gray-900">{card.title}</h3>
                  <p className="text-sm leading-relaxed text-gray-500">{card.description}</p>
                </div>
              </div>
            </FadeInUp>
          ))}
        </StaggerContainer>

        <div className="mt-8 rounded-2xl bg-nm-surface px-6 py-5 shadow-nm-inset-sm">
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="mb-1 text-xs font-semibold text-gray-400">文字起こしのモデル</dt>
              <dd className="font-medium text-gray-700">GPT Transcribe</dd>
            </div>
            <div>
              <dt className="mb-1 text-xs font-semibold text-gray-400">整形・回答のモデル</dt>
              <dd className="font-medium text-gray-700">GPT-6 Luna / GPT-6.1 Terra</dd>
            </div>
          </dl>
        </div>

        <p className="mt-6 text-xs leading-relaxed text-gray-400">
          ※
          本ソフトウェアは個人・教育・研究・非営利目的でのみ無料でご利用いただけます。商用利用をご希望の場合は別途ライセンスが必要です。
        </p>
      </div>
    </section>
  );
}
