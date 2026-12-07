"use client";

import { useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import {
  Copy,
  Globe,
  MessageCircleQuestion,
  PenLine,
  Search,
  Sparkles,
  SquareArrowOutUpRight,
  X,
  type LucideIcon,
} from "lucide-react";
import { useDemoPhase, useTyped } from "../../hooks/useDemoPhase";
import { useIsMac } from "../../hooks/useIsMac";
import { KeyCombo, SUPER_KEYS } from "../demo/Keycap";
import { WidgetPill, type PillState } from "../demo/WidgetPill";

interface Scene {
  id: string;
  tab: string;
  icon: LucideIcon;
  /** タブの下に出す、ひとことの説明 */
  lead: string;
  /** 画面に見えているアプリの名前 */
  window: string;
  /** 選ぶ文章の前に置く文章 */
  before?: string;
  /** 選ぶ文章。無いときは、何も選ばずに話す */
  selection?: string;
  spoken: string;
  /** 書き換えたあとの文章（その場で書き換える場面だけ） */
  rewritten?: string;
  /** 答えのカード */
  card?: { text: string; sources?: { title: string; host: string }[] };
  /** 開くページ */
  page?: { address: string; title: string; items: string[] };
  steps: [string, string, string];
}

const scenes: Scene[] = [
  {
    id: "edit",
    tab: "書き換える",
    icon: PenLine,
    lead: "文章を選んで頼むと、その場で書き換わります。",
    window: "メッセージの下書き",
    before: "山田さん、お疲れ様です。",
    selection: "資料できたから送るね。あと来週の打ち合わせ、水曜にずらしてもらえる？",
    spoken: "敬語にして",
    rewritten:
      "資料が完成しましたのでお送りします。また、来週の打ち合わせを水曜日に変更していただけますでしょうか。",
    steps: ["文章を選ぶ", "「敬語にして」と話す", "選んだ部分だけが書き換わる"],
  },
  {
    id: "ask",
    tab: "選んで質問する",
    icon: MessageCircleQuestion,
    lead: "選んだ文章について聞くと、答えがカードで出ます。元の文章は変わりません。",
    window: "受信したメール",
    before: "Thanks for the update.",
    selection: "Let's circle back on this after the offsite and loop in legal by EOD Friday.",
    spoken: "これどういう意味？",
    card: {
      text: "「この件は合宿のあとであらためて話し合い、金曜の終業までに法務にも共有しましょう」という意味です。",
    },
    steps: ["文章を選ぶ", "「これどういう意味？」と聞く", "答えがカードで表示される"],
  },
  {
    id: "web",
    tab: "ウェブで調べる",
    icon: Search,
    lead: "何も選ばずに質問すると、ウェブを調べて答えます。アプリを切り替える必要はありません。",
    window: "作業中のドキュメント",
    before: "週末のチーム合宿のしおり（下書き）",
    spoken: "今週末の東京の天気は？",
    card: {
      text: "土曜は晴れで、最高気温は14度の見込みです。日曜は午後からくもりで、夜に雨が降るところがあります。",
      sources: [
        { title: "東京都の週間天気予報", host: "weather.example.jp" },
        { title: "週末の天気 関東", host: "news.example.com" },
      ],
    },
    steps: ["何も選ばない", "知りたいことを話す", "ウェブを調べた答えが出る"],
  },
  {
    id: "open",
    tab: "ページを開く",
    icon: SquareArrowOutUpRight,
    lead: "「探して」「開いて」と頼むと、検索結果のページをブラウザで開きます。",
    window: "作業中のドキュメント",
    before: "週末のチーム合宿のしおり（下書き）",
    spoken: "会場の近くのカフェを探して",
    card: { text: "地図で「会場の近くのカフェ」を検索しました。" },
    page: {
      address: "地図 ・ 会場の近くのカフェ",
      title: "検索結果",
      items: ["カフェ（徒歩3分）", "コーヒースタンド（徒歩5分）", "ベーカリーカフェ（徒歩8分）"],
    },
    steps: ["何も選ばない", "「〜を探して」と話す", "検索結果のページが開く"],
  },
];

// 待機 → 文章を選ぶ → キーを押して話す → 考え中 → 結果
const DURATIONS = [900, 1300, 2400, 1300, 4600];
const TOTAL = DURATIONS.reduce((sum, ms) => sum + ms, 0);

/** アプリの答えのカード（黒地に、スーパーモードの紫）と同じ見た目 */
function AnswerCard({ text, sources, still }: { text: string; sources?: { title: string; host: string }[]; still: boolean }) {
  return (
    <motion.div
      initial={still ? false : { opacity: 0, scale: 0.95, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="w-full max-w-sm overflow-hidden rounded-xl bg-black/85 text-left shadow-[0_8px_30px_rgba(0,0,0,0.35)] ring-1 ring-white/15 backdrop-blur-md"
    >
      <div className="flex items-center justify-between px-3 pb-1.5 pt-2.5">
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-fuchsia-200">
          <Sparkles className="size-3 drop-shadow-[0_0_4px_rgba(232,121,249,0.8)]" />
          スーパーモード
        </span>
        <X className="size-3 text-white/50" />
      </div>
      <div className="px-3">
        <p className="text-[13px] leading-relaxed text-white/90">{text}</p>
        {sources && (
          <div className="mt-2 border-t border-white/10 pt-2">
            <div className="mb-1 text-[10px] font-medium text-white/40">参照元</div>
            <ul className="flex flex-col gap-0.5">
              {sources.map((source) => (
                <li key={source.title} className="flex items-center gap-1.5 px-1 py-0.5 text-[11px]">
                  <Globe className="size-3 shrink-0 text-white/40" />
                  <span className="truncate text-sky-300 underline decoration-sky-300/50 underline-offset-2">
                    {source.title}
                  </span>
                  <span className="shrink-0 text-white/35">{source.host}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="px-3 pb-2.5 pt-2">
        <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 text-[11px] text-white/70">
          <Copy className="size-3" />
          コピー
        </span>
      </div>
    </motion.div>
  );
}

function Stage({ scene, playing, still, onDone }: { scene: Scene; playing: boolean; still: boolean; onDone: () => void }) {
  const isMac = useIsMac();
  const phase = useDemoPhase(DURATIONS, { playing, still, onDone });
  const spoken = useTyped(scene.spoken, phase >= 2, still, 900);
  const pill: PillState =
    phase < 2 ? "idle" : phase === 2 ? "listening" : phase === 3 ? "processing" : scene.rewritten ? "done" : "idle";
  const selected = Boolean(scene.selection) && phase >= 1;
  const done = phase === 4;
  // いま説明しているステップ（0: 選ぶ、1: 話す、2: 結果）
  const step = phase <= 1 ? 0 : phase <= 3 ? 1 : 2;

  let body: ReactNode = null;
  if (scene.selection) {
    body =
      done && scene.rewritten ? (
        <motion.span
          initial={still ? false : { backgroundColor: "rgba(196,181,253,0.9)" }}
          animate={{ backgroundColor: "rgba(196,181,253,0)" }}
          transition={{ duration: 1.6, ease: "easeOut" }}
          className="rounded-sm box-decoration-clone"
        >
          {scene.rewritten}
        </motion.span>
      ) : (
        <span
          className="rounded-sm box-decoration-clone bg-no-repeat transition-[background-size] duration-700 ease-out"
          style={{
            backgroundImage: "linear-gradient(rgba(147,197,253,0.65), rgba(147,197,253,0.65))",
            backgroundSize: selected ? "100% 100%" : "0% 100%",
          }}
        >
          {scene.selection}
        </span>
      );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_15rem] lg:gap-8">
      {/* 画面 */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-violet-100 via-nm-surface to-primary-100 p-3 shadow-nm-inset-md sm:p-5">
        <div className="relative flex min-h-[25rem] flex-col sm:min-h-[23rem]">
          {/* アプリのウィンドウ */}
          <div className="flex-1 overflow-hidden rounded-xl bg-white shadow-lg shadow-gray-400/20">
            <div className="flex items-center gap-2 border-b border-gray-100 px-3.5 py-2">
              <span className="flex gap-1.5" aria-hidden="true">
                <span className="size-2.5 rounded-full bg-red-300" />
                <span className="size-2.5 rounded-full bg-amber-300" />
                <span className="size-2.5 rounded-full bg-green-300" />
              </span>
              <span className="ml-1.5 text-xs font-medium text-gray-500">{scene.window}</span>
            </div>
            <div className="min-h-[9rem] px-4 py-3.5 text-sm leading-[1.9] text-gray-800">
              {scene.before && <p className={scene.selection ? "" : "font-semibold"}>{scene.before}</p>}
              {body ? (
                <p>{body}</p>
              ) : (
                <p className="text-gray-400">
                  集合: 土曜 10:00
                  <span className="demo-caret text-gray-500" />
                </p>
              )}
            </div>
          </div>

          {/* 開いたページ */}
          <AnimatePresence>
            {done && scene.page && (
              <motion.div
                initial={still ? false : { opacity: 0, y: 30, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.4, ease: "easeOut" }}
                className="absolute inset-x-3 top-8 overflow-hidden rounded-xl bg-white shadow-2xl shadow-gray-500/30 ring-1 ring-gray-200 sm:inset-x-8"
              >
                <div className="flex items-center gap-2 border-b border-gray-100 bg-gray-50 px-3 py-2">
                  <Globe className="size-3.5 text-gray-400" />
                  <span className="flex-1 truncate rounded-md bg-white px-2 py-1 text-[11px] text-gray-500 ring-1 ring-gray-200">
                    {scene.page.address}
                  </span>
                </div>
                <div className="px-3.5 py-3">
                  <div className="mb-2 text-[11px] font-semibold text-gray-400">{scene.page.title}</div>
                  <ul className="space-y-1.5">
                    {scene.page.items.map((item) => (
                      <li key={item} className="flex items-center gap-2 text-xs text-gray-700">
                        <span className="size-1.5 rounded-full bg-primary-400" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* 答えのカードとウィジェット（画面の下に出る） */}
          <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col items-center gap-2.5">
            <AnimatePresence>
              {done && scene.card && <AnswerCard key="card" text={scene.card.text} sources={scene.card.sources} still={still} />}
            </AnimatePresence>
            <div className="flex h-7 items-center">
              <AnimatePresence>
                {(phase === 2 || phase === 3) && (
                  <motion.span
                    initial={still ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="rounded-full bg-white/90 px-3 py-1 text-xs font-medium text-violet-700 shadow-sm"
                  >
                    「{spoken}
                    {phase === 2 && spoken !== scene.spoken ? <span className="demo-caret" /> : "」"}
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
            <WidgetPill state={pill} superMode doneLabel="書き換えました" />
          </div>
        </div>
      </div>

      {/* 手順 */}
      <div className="flex flex-col justify-center">
        <div className="mb-5 flex items-center gap-2.5">
          <KeyCombo keys={isMac ? SUPER_KEYS.mac : SUPER_KEYS.win} pressed={phase === 2} tone="super" />
        </div>
        <ol className="space-y-3">
          {scene.steps.map((label, i) => {
            const active = still || step === i;
            return (
              <li
                key={label}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-300 ${
                  active ? "bg-nm-surface font-semibold text-gray-900 shadow-nm-raised-sm" : "text-gray-400"
                }`}
              >
                <span
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors duration-300 ${
                    active ? "bg-violet-500 text-white" : "bg-nm-surface text-gray-400 shadow-nm-inset-sm"
                  }`}
                >
                  {i + 1}
                </span>
                {label}
              </li>
            );
          })}
        </ol>
        <p className="mt-5 text-xs leading-relaxed text-gray-400">※ 画面はイメージです。</p>
      </div>
    </div>
  );
}

/** スーパーモードの 4 つの使い方を、順番に動かして見せる */
export function SuperModeDemo() {
  const [index, setIndex] = useState(0);
  // 同じ場面をもう一度はじめから流すための番号
  const [round, setRound] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.35 });
  const still = useReducedMotion() ?? false;
  const scene = scenes[index] ?? scenes[0]!;
  const playing = inView;

  const select = (next: number) => {
    setIndex(next);
    setRound(round + 1);
  };

  return (
    <div
      ref={ref}
      className="rounded-3xl bg-nm-surface p-4 shadow-nm-raised-lg sm:p-7"
    >
      <div
        role="tablist"
        aria-label="スーパーモードの使い方"
        className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1 pb-2 pt-1 [scrollbar-width:none]"
      >
        {scenes.map((item, i) => {
          const active = i === index;
          return (
            <button
              key={item.id}
              role="tab"
              id={`super-tab-${item.id}`}
              aria-selected={active}
              aria-controls="super-panel"
              onClick={() => select(i)}
              className={`relative inline-flex shrink-0 items-center gap-2 overflow-hidden rounded-xl px-4 py-2.5 text-sm font-semibold transition-all duration-200 ${
                active
                  ? "bg-nm-surface text-violet-600 shadow-nm-inset-sm"
                  : "text-gray-500 shadow-nm-raised-sm hover:text-gray-800"
              }`}
            >
              <item.icon size={16} />
              {item.tab}
              {active && !still && (
                <span
                  key={round}
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-gradient-to-r from-violet-500 to-fuchsia-400"
                  style={{
                    animation: `demo-progress ${TOTAL}ms linear forwards`,
                    animationPlayState: playing ? "running" : "paused",
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      <div id="super-panel" role="tabpanel" aria-labelledby={`super-tab-${scene.id}`}>
        <p className="mb-5 min-h-[2.75rem] text-sm leading-relaxed text-gray-600 sm:min-h-0 sm:text-[15px]">
          {scene.lead}
        </p>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${index}-${round}`}
            initial={still ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={still ? undefined : { opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <Stage scene={scene} playing={playing} still={still} onDone={() => select((index + 1) % scenes.length)} />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
