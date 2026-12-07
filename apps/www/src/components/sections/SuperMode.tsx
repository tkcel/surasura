import { Sparkles } from "lucide-react";
import { Keycap } from "../demo/Keycap";
import { SuperModeDemo } from "./SuperModeDemo";

const notes = [
  {
    title: "ショートカットは 1 つだけ",
    body: "書き換えるのか、答えるのか、ページを開くのかは、話した内容と選択の有無から AI が判断します。モードを切り替える操作はありません。",
  },
  {
    title: "聞いても、元の文章は変わらない",
    body: "質問のときは選んだ文章に手を加えず、答えをカードに出します。カードは動かせて、内容はコピーできます。",
  },
  {
    title: "ページを開く前に確認",
    body: "カードの中のリンクは、開く前に行き先を確かめられます。参照元も一緒に表示します。",
  },
];

export function SuperMode() {
  return (
    <section id="super-mode" className="relative scroll-mt-16 overflow-hidden bg-nm-surface py-20 md:py-24">
      {/* 紫のにじみ（アプリのスーパーモードと同じ色） */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 h-[520px] w-[900px] max-w-none -translate-x-1/2 opacity-60"
        style={{
          background:
            "radial-gradient(50% 50% at 50% 40%, rgba(196,181,253,0.55) 0%, rgba(240,171,252,0.2) 45%, rgba(255,255,255,0) 75%)",
        }}
      />

      <div className="relative mx-auto max-w-5xl px-4 sm:px-6">
        <div className="mb-12 text-center">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full bg-nm-surface px-4 py-2 text-sm font-semibold text-violet-600 shadow-nm-raised-sm">
            <Sparkles size={16} className="text-fuchsia-500" />
            スーパーモード
          </div>
          <h2 className="mb-5 text-3xl font-bold tracking-tight text-gray-900 md:text-4xl md:leading-tight">
            選んで、話す。
            <br className="sm:hidden" />
            <span className="bg-gradient-to-r from-violet-600 to-fuchsia-500 bg-clip-text text-transparent">
              書き換えも、
              <br className="sm:hidden" />
              調べものも。
            </span>
          </h2>
          <p className="mx-auto max-w-2xl text-base leading-relaxed text-gray-600 sm:text-lg">
            文章を選んで「短くして」「敬語にして」と話せば、その場で書き換え。
            質問すれば、答えがカードで届きます。いま使っているアプリから離れる必要はありません。
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm text-gray-500">
            <span className="inline-flex items-center gap-2">
              macOS
              <Keycap tone="super">Cmd</Keycap>
              <span className="text-gray-400">+</span>
              <Keycap tone="super">Fn</Keycap>
            </span>
            <span className="inline-flex items-center gap-2">
              Windows
              <Keycap tone="super">Ctrl</Keycap>
              <span className="text-gray-400">+</span>
              <Keycap tone="super">Win</Keycap>
              <span className="text-gray-400">+</span>
              <Keycap tone="super">Shift</Keycap>
            </span>
          </div>
        </div>

        <SuperModeDemo />

        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {notes.map((note) => (
            <div key={note.title} className="rounded-2xl bg-nm-surface p-6 shadow-nm-raised-md">
              <h3 className="mb-2 flex items-center gap-2 font-bold text-gray-900">
                <span className="size-2 rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-400" />
                {note.title}
              </h3>
              <p className="text-sm leading-relaxed text-gray-500">{note.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
