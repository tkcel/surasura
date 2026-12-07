"use client";

import { useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { Hash, Mail, Mic, SquareTerminal, type LucideIcon } from "lucide-react";
import { useDemoPhase, useTyped } from "../../hooks/useDemoPhase";
import { useIsMac } from "../../hooks/useIsMac";
import { KeyCombo, VOICE_KEYS } from "../demo/Keycap";
import { WidgetPill, type PillState } from "../demo/WidgetPill";

interface Scene {
  app: string;
  icon: LucideIcon;
  /** 貼り付け先での整え方 */
  rule: string;
  /** 入力欄の上に出る行（宛先など） */
  field: string;
  spoken: string;
  dark?: boolean;
  result: ReactNode;
}

const scenes: Scene[] = [
  {
    app: "Slack",
    icon: Hash,
    rule: "Markdown で整える",
    field: "#general へのメッセージ",
    spoken:
      "えーっと、明日のリリースの前に確認してほしいことが二つあって、ダウンロードのリンクと、あとリリースノートの誤字です",
    result: (
      <>
        <p>
          明日のリリース前に、次の <strong className="font-bold">2点</strong> を確認してください。
        </p>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
          <li>ダウンロードのリンク</li>
          <li>リリースノートの誤字</li>
        </ul>
      </>
    ),
  },
  {
    app: "メール",
    icon: Mail,
    rule: "記号を使わない文章に",
    field: "宛先: 田中さん",
    spoken: "田中さんお疲れ様です、えー、打ち合わせなんですけど、木曜の15時からでお願いできますか",
    result: (
      <>
        <p>田中さん</p>
        <p className="mt-3">お疲れ様です。</p>
        <p>打ち合わせは、木曜の15時からでお願いできますか。</p>
      </>
    ),
  },
  {
    app: "ターミナル",
    icon: SquareTerminal,
    rule: "コマンドはそのまま",
    field: "AI コーディングツールへの指示",
    spoken: "えー、npm run build を実行して、あのー、エラーが出たら直してください",
    dark: true,
    result: (
      <p className="font-mono text-[13px]">
        <span className="select-none text-emerald-400">❯ </span>
        npm run build を実行して、エラーが出たら直してください
      </p>
    ),
  },
];

// 待機 → 録音中 → 整形中 → 入力された
const DURATIONS = [800, 3600, 1100, 3800];

function ScenePlayer({ scene, playing, still, onDone }: { scene: Scene; playing: boolean; still: boolean; onDone: () => void }) {
  const isMac = useIsMac();
  const phase = useDemoPhase(DURATIONS, { playing, still, onDone });
  const spoken = useTyped(scene.spoken, phase >= 1, still, 2900);
  const pill: PillState = ["idle", "listening", "processing", "done"][phase] as PillState;

  return (
    <div className="flex flex-col gap-4">
      {/* 話した言葉 */}
      <div className="rounded-2xl bg-nm-surface p-4 shadow-nm-inset-sm">
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-gray-400">
          <Mic size={13} className={phase === 1 ? "text-primary-600" : ""} />
          話した言葉
        </div>
        <p className="min-h-[4.5rem] text-sm leading-relaxed text-gray-500">
          {spoken ? (
            <>
              「{spoken}
              {phase === 1 ? <span className="demo-caret text-primary-500" /> : "」"}
            </>
          ) : (
            <span className="text-gray-300">キーを押して、話しはじめます</span>
          )}
        </p>
      </div>

      {/* 入力先のアプリ */}
      <div
        className={`overflow-hidden rounded-2xl shadow-nm-raised-md ${scene.dark ? "bg-gray-900" : "bg-white"}`}
      >
        <div
          className={`flex items-center gap-2 border-b px-4 py-2.5 ${
            scene.dark ? "border-white/10" : "border-gray-100"
          }`}
        >
          <span className="flex gap-1.5" aria-hidden="true">
            <span className="size-2.5 rounded-full bg-red-300" />
            <span className="size-2.5 rounded-full bg-amber-300" />
            <span className="size-2.5 rounded-full bg-green-300" />
          </span>
          <span className={`ml-2 text-xs font-medium ${scene.dark ? "text-gray-400" : "text-gray-500"}`}>
            {scene.field}
          </span>
        </div>
        <div
          className={`min-h-[7.5rem] px-4 py-3.5 text-sm leading-relaxed ${
            scene.dark ? "text-gray-100" : "text-gray-800"
          }`}
        >
          {phase === 3 ? (
            <motion.div
              initial={still ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
            >
              {scene.result}
            </motion.div>
          ) : (
            <span className={`demo-caret ${scene.dark ? "text-gray-400" : "text-gray-400"}`} />
          )}
        </div>
      </div>

      {/* ウィジェットとキー */}
      <div className="flex items-center justify-between gap-3">
        <KeyCombo keys={isMac ? VOICE_KEYS.mac : VOICE_KEYS.win} pressed={phase === 1} />
        <WidgetPill state={pill} />
        <span className="hidden w-16 text-right text-xs font-medium text-gray-400 sm:block">
          {["待機中", "録音中", "整形中", "完了"][phase]}
        </span>
      </div>
    </div>
  );
}

/** ファーストビューのデモ。話した言葉が、貼り付け先のアプリに合わせて整って入力される様子を見せる */
export function HeroDemo() {
  const [index, setIndex] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.3 });
  const still = useReducedMotion() ?? false;
  const scene = scenes[index] ?? scenes[0]!;

  return (
    <div
      ref={ref}
      className="rounded-3xl bg-nm-surface p-5 shadow-nm-raised-lg sm:p-6"
    >
      {/* 入力先の切り替え */}
      <div className="mb-4 flex flex-wrap items-center gap-2" role="tablist" aria-label="入力先のアプリ">
        {scenes.map((item, i) => (
          <button
            key={item.app}
            role="tab"
            aria-selected={i === index}
            onClick={() => setIndex(i)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all duration-200 ${
              i === index
                ? "bg-nm-surface text-primary-600 shadow-nm-inset-sm"
                : "text-gray-500 shadow-nm-raised-sm hover:text-gray-700"
            }`}
          >
            <item.icon size={14} />
            {item.app}
          </button>
        ))}
        <span className="ml-auto hidden text-xs font-medium text-accent-600 sm:inline">{scene.rule}</span>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={index}
          initial={still ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={still ? undefined : { opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          <ScenePlayer
            scene={scene}
            playing={inView}
            still={still}
            onDone={() => setIndex((index + 1) % scenes.length)}
          />
        </motion.div>
      </AnimatePresence>

      <p className="mt-3 text-center text-xs font-medium text-accent-600 sm:hidden">{scene.rule}</p>
    </div>
  );
}
