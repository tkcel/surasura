import { Check, Sparkles } from "lucide-react";

export type PillState = "idle" | "listening" | "processing" | "done";

// アプリのウィジェットと同じ配色（スーパーモード中は、黒地に下から紫がにじむ）
const SUPER_BACKGROUND =
  "radial-gradient(90% 160% at 50% 135%, rgba(168,85,247,0.75) 0%, rgba(124,58,237,0.38) 38%, rgba(76,29,149,0.12) 62%, rgba(0,0,0,0) 80%), linear-gradient(90deg, rgba(10,6,20,0.94) 0%, rgba(24,12,48,0.94) 50%, rgba(10,6,20,0.94) 100%)";
const SUPER_BARS = [
  "bg-violet-500", "bg-violet-400", "bg-purple-400", "bg-fuchsia-400", "bg-fuchsia-300", "bg-pink-300",
  "bg-pink-300", "bg-fuchsia-300", "bg-fuchsia-400", "bg-purple-400", "bg-violet-400", "bg-violet-500",
];
const BAR_HEIGHTS = [8, 13, 18, 11, 20, 15, 19, 10, 17, 14, 9, 12];

/** 画面の下に出る、surasura のウィジェット（録音中の波形など）の見た目 */
export function WidgetPill({
  state,
  superMode = false,
  doneLabel = "入力しました",
}: {
  state: PillState;
  superMode?: boolean;
  doneLabel?: string;
}) {
  const active = state !== "idle";
  return (
    <div
      aria-hidden="true"
      className={`flex h-9 items-center justify-center gap-2 rounded-full ring-1 backdrop-blur-md transition-all duration-300 ${
        active ? "w-44 px-4" : "w-16 px-3"
      } ${
        superMode && active
          ? "ring-violet-400/50 shadow-[0_0_14px_0_rgba(139,92,246,0.45)]"
          : "bg-black/75 ring-black/60 shadow-[0_0_15px_0_rgba(0,0,0,0.35)]"
      }`}
      style={superMode && active ? { background: SUPER_BACKGROUND } : undefined}
    >
      {state === "idle" && <span className="h-1 w-6 rounded-full bg-white/40" />}
      {state === "done" && (
        <>
          <Check className="size-3.5 text-green-400" strokeWidth={3} />
          <span className="text-[11px] font-medium text-white/80">{doneLabel}</span>
        </>
      )}
      {(state === "listening" || state === "processing") && (
        <>
          {superMode && (
            <Sparkles className="size-3 shrink-0 text-fuchsia-200 drop-shadow-[0_0_4px_rgba(232,121,249,0.8)]" />
          )}
          <span className="flex h-5 items-center gap-[3px]">
            {BAR_HEIGHTS.map((height, i) => (
              <span
                key={i}
                className={`w-[3px] rounded-full ${superMode ? SUPER_BARS[i] : "bg-white"} ${
                  state === "listening" ? "demo-wave-bar" : "demo-think-bar"
                }`}
                style={{ height: state === "listening" ? height : 5, animationDelay: `${i * 70}ms` }}
              />
            ))}
          </span>
        </>
      )}
    </div>
  );
}
