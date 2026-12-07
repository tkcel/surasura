import { Keyboard, Mic, TextCursorInput } from "lucide-react";
import { Keycap } from "../demo/Keycap";
import { FadeInUp, StaggerContainer } from "../motion";

const steps = [
  {
    icon: Keyboard,
    title: "キーを 1 回押す",
    description: "文字を入れたい場所にカーソルを置いて、キーを押して離すと録音が始まります。",
  },
  {
    icon: Mic,
    title: "そのまま話す",
    description: "言いよどんでも、言い直しても大丈夫。思いついた順に話してください。",
  },
  {
    icon: TextCursorInput,
    title: "もう一度押すと入力される",
    description: "AI が整えた文章が、カーソルの位置にそのまま入ります。貼り付けの操作は要りません。",
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="relative scroll-mt-16 bg-nm-surface py-20 md:py-24">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="mb-14 text-center">
          <p className="mb-3 text-sm font-semibold tracking-wide text-primary-600">使い方</p>
          <h2 className="mb-4 text-3xl font-bold tracking-tight text-gray-900 md:text-4xl">
            押して、話して、
            <br className="sm:hidden" />
            もう一度押す。
          </h2>
          <p className="mx-auto max-w-xl text-gray-500 sm:text-lg">
            覚えることはキーひとつ。どのアプリの、どの入力欄でも同じように使えます。
          </p>
        </div>

        <StaggerContainer className="grid gap-6 md:grid-cols-3">
          {steps.map((step, index) => (
            <FadeInUp key={step.title} className="h-full">
              <div className="relative h-full rounded-2xl bg-nm-surface p-7 shadow-nm-raised-md">
                <span className="absolute right-6 top-5 font-brand text-4xl font-bold text-gray-300/70">
                  {index + 1}
                </span>
                <div className="mb-5 flex size-12 items-center justify-center rounded-xl bg-nm-surface shadow-nm-raised-sm">
                  <step.icon size={22} className="text-primary-600" />
                </div>
                <h3 className="mb-2 text-lg font-bold text-gray-900">{step.title}</h3>
                <p className="text-sm leading-relaxed text-gray-500">{step.description}</p>
              </div>
            </FadeInUp>
          ))}
        </StaggerContainer>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-4 text-sm text-gray-500">
          <span className="inline-flex items-center gap-2">
            macOS
            <Keycap>Fn</Keycap>
          </span>
          <span className="inline-flex items-center gap-2">
            Windows
            <Keycap>Ctrl</Keycap>
            <span className="text-gray-400">+</span>
            <Keycap>Win</Keycap>
            <span className="text-gray-400">+</span>
            <Keycap>Space</Keycap>
          </span>
          <span className="text-xs text-gray-400">キーは設定で変えられます</span>
        </div>
      </div>
    </section>
  );
}
