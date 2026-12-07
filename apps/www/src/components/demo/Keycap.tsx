import type { ReactNode } from "react";

/** キーボードのキーの見た目。pressed のときは押し込まれた状態 */
export function Keycap({
  children,
  pressed = false,
  tone = "primary",
  className = "",
}: {
  children: ReactNode;
  pressed?: boolean;
  tone?: "primary" | "super";
  className?: string;
}) {
  const active = tone === "super" ? "text-violet-600 shadow-nm-inset-sm" : "text-primary-600 shadow-nm-inset-sm";
  return (
    <kbd
      className={`inline-flex h-9 min-w-9 items-center justify-center rounded-lg bg-nm-surface px-2.5 font-sans text-sm font-semibold transition-all duration-200 ${
        pressed ? `${active} translate-y-px` : "text-gray-600 shadow-nm-raised-sm"
      } ${className}`}
    >
      {children}
    </kbd>
  );
}

/** 「Cmd + Fn」のようなキーの組み合わせ */
export function KeyCombo({
  keys,
  pressed = false,
  tone = "primary",
}: {
  keys: string[];
  pressed?: boolean;
  tone?: "primary" | "super";
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {keys.map((key, i) => (
        <span key={key} className="inline-flex items-center gap-1.5">
          {i > 0 && <span className="text-xs text-gray-400">+</span>}
          <Keycap pressed={pressed} tone={tone}>
            {key}
          </Keycap>
        </span>
      ))}
    </span>
  );
}

export const VOICE_KEYS = { mac: ["Fn"], win: ["Ctrl", "Win", "Space"] };
export const SUPER_KEYS = { mac: ["Cmd", "Fn"], win: ["Ctrl", "Win", "Shift"] };
