import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Globe, Sparkles, X } from "lucide-react";
import { motion } from "framer-motion";
import { useMouseEventCapture } from "../contexts/MouseEventContext";
import { api } from "@/trpc/react";

// スーパーモードの答えを出すカード。
// ・時間が経っても閉じない（× を押すか、次のスーパーモードの答えが出るまで残る）
// ・見出しをつかんで動かせる。ふつうのウィンドウと同じく、四辺と四隅で大きさを変えられる（位置と大きさは次回も同じ）
// ・ページへのリンクは、開く前に確認する（「今後は確認しない」で省ける）

export interface SuperSource {
  title: string;
  url: string;
}

interface SuperCardProps {
  text: string;
  sources?: SuperSource[];
  onCopy: (text: string) => Promise<unknown>;
  onOpenLink: (url: string) => void;
  onClose: () => void;
}

const LAYOUT_KEY = "superCardLayout";
const SKIP_CONFIRM_KEY = "superCardSkipLinkConfirm";
const MIN_WIDTH = 320;
const MIN_HEIGHT = 170;
const DEFAULT_WIDTH = 480;
const HOVER_DEBOUNCE_MS = 100;
// クリックを受け取る権利の名前。ステータス表示とは別に数える（カードから出ても、ステータス表示の分を切らない）
const CAPTURE_OWNER = "super-card";
const URL_PATTERN = /https:\/\/[^\s<>"'「」（）()、。]+/g;

interface Edge {
  top?: boolean;
  bottom?: boolean;
  left?: boolean;
  right?: boolean;
}

// つかめる場所（area）、合わせたときのカーソル（cursor）と印（mark）。辺は幅 6px、角は 14px 四方
type CursorName = "arrow" | "pointer" | "grab" | "grabbing" | "ns-resize" | "ew-resize" | "nwse-resize" | "nesw-resize";

const RESIZE_HANDLES: { label: string; edge: Edge; cursor: CursorName; area: string; mark: string }[] = [
  { label: "高さを変える（上）", cursor: "ns-resize", edge: { top: true }, area: "inset-x-3.5 top-0 z-[5] h-1.5", mark: "inset-x-0 top-0 h-0.5 bg-fuchsia-300" },
  { label: "高さを変える（下）", cursor: "ns-resize", edge: { bottom: true }, area: "inset-x-3.5 bottom-0 z-[5] h-1.5", mark: "inset-x-0 bottom-0 h-0.5 bg-fuchsia-300" },
  { label: "幅を変える（左）", cursor: "ew-resize", edge: { left: true }, area: "inset-y-3.5 left-0 z-[5] w-1.5", mark: "inset-y-0 left-0 w-0.5 bg-fuchsia-300" },
  { label: "幅を変える（右）", cursor: "ew-resize", edge: { right: true }, area: "inset-y-3.5 right-0 z-[5] w-1.5", mark: "inset-y-0 right-0 w-0.5 bg-fuchsia-300" },
  { label: "大きさを変える（左上）", cursor: "nwse-resize", edge: { top: true, left: true }, area: "left-0 top-0 z-[6] size-3.5", mark: "left-0 top-0 size-3 rounded-tl-xl border-l-2 border-t-2 border-fuchsia-300" },
  { label: "大きさを変える（右上）", cursor: "nesw-resize", edge: { top: true, right: true }, area: "right-0 top-0 z-[6] size-3.5", mark: "right-0 top-0 size-3 rounded-tr-xl border-r-2 border-t-2 border-fuchsia-300" },
  { label: "大きさを変える（左下）", cursor: "nesw-resize", edge: { bottom: true, left: true }, area: "bottom-0 left-0 z-[6] size-3.5", mark: "bottom-0 left-0 size-3 rounded-bl-xl border-b-2 border-l-2 border-fuchsia-300" },
  { label: "大きさを変える（右下）", cursor: "nwse-resize", edge: { bottom: true, right: true }, area: "bottom-0 right-0 z-[6] size-3.5", mark: "bottom-0 right-0 size-3 rounded-br-xl border-b-2 border-r-2 border-fuchsia-300" },
];

interface Layout {
  /** 既定の位置（画面下の中央）からのずれ */
  x: number;
  y: number;
  width: number;
  /** 0 のときは内容に合わせる */
  height: number;
}

function loadLayout(): Layout {
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "null");
    if (saved && [saved.x, saved.y, saved.width, saved.height].every((n) => Number.isFinite(n)))
      return clampLayout(saved);
  } catch {
    // 保存した内容を読めないときは既定に戻す
  }
  return { x: 0, y: 0, width: DEFAULT_WIDTH, height: 0 };
}

/** カードが画面の外へ出て、つかめなくならないようにする */
function clampLayout(layout: Layout): Layout {
  const maxWidth = Math.max(MIN_WIDTH, window.innerWidth - 40);
  const maxHeight = Math.max(MIN_HEIGHT, window.innerHeight - 120);
  const width = Math.min(Math.max(layout.width, MIN_WIDTH), maxWidth);
  const height = layout.height ? Math.min(Math.max(layout.height, MIN_HEIGHT), maxHeight) : 0;
  const reachX = Math.max(0, window.innerWidth / 2 - 80);
  return {
    width,
    height,
    x: Math.min(Math.max(layout.x, -reachX), reachX),
    // 既定の位置より下へは動かせない（下にあるステータス表示に重なって、押せなくなるため）
    y: Math.min(Math.max(layout.y, -(window.innerHeight - 160)), 0),
  };
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** 本文の中の https の URL をリンクにする */
function withLinks(text: string, onLink: (url: string) => void, zone: object) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const url = match[0].replace(/[.,;:!?]+$/, "");
    const start = match.index ?? 0;
    if (start > last) parts.push(text.slice(last, start));
    parts.push(
      <button
        key={start}
        onClick={() => onLink(url)}
        {...zone}
        className="inline break-all rounded text-left text-sky-300 underline decoration-sky-300/50 underline-offset-2 hover:bg-sky-400/20 hover:text-white hover:decoration-white cursor-pointer"
      >
        {url}
      </button>,
    );
    last = start + url.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

export const SuperCard: React.FC<SuperCardProps> = ({ text, sources = [], onCopy, onOpenLink, onClose }) => {
  const [layout, setLayout] = useState<Layout>(loadLayout);
  const [copied, setCopied] = useState(false);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const [skipNextTime, setSkipNextTime] = useState(false);
  const { enableCapture, disableCapture } = useMouseEventCapture();
  const hoveredRef = useRef(false);
  const busyRef = useRef(false); // 動かしている・大きさを変えている最中
  const leaveTimer = useRef<NodeJS.Timeout | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  // カーソルの形。このウィンドウは前面のアプリのものではなく CSS の cursor が効かないので、
  // メインプロセス経由で補助プログラムに変えてもらう（Mac のみ。ほかでは何も起きない）
  const setCursorMutation = api.widget.setCursor.useMutation();
  const sendCursor = useRef(setCursorMutation.mutate);
  sendCursor.current = setCursorMutation.mutate;
  const zoneCursor = useRef<CursorName>("arrow"); // いまマウスがある場所のカーソル
  const shownCursor = useRef<CursorName>("arrow");
  const showCursor = useCallback((cursor: CursorName) => {
    if (shownCursor.current === cursor) return;
    shownCursor.current = cursor;
    sendCursor.current({ cursor });
  }, []);
  /** 場所ごとのカーソル。その場所に入ったら変え、出たら矢印に戻す（つかんで引いている間は変えない） */
  const cursorZone = useCallback(
    (cursor: CursorName) => ({
      onMouseEnter: () => {
        zoneCursor.current = cursor;
        if (!busyRef.current) showCursor(cursor);
      },
      onMouseLeave: () => {
        zoneCursor.current = "arrow";
        if (!busyRef.current) showCursor("arrow");
      },
    }),
    [showCursor],
  );
  useEffect(() => () => sendCursor.current({ cursor: "arrow" }), []);

  // カードの上にいる間（と、動かしている間）は、クリックをカードで受け取り続ける
  useEffect(() => {
    const interval = setInterval(() => {
      if (hoveredRef.current || busyRef.current) enableCapture(CAPTURE_OWNER);
    }, 1500);
    return () => {
      clearInterval(interval);
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
      disableCapture(CAPTURE_OWNER);
    };
  }, [enableCapture, disableCapture]);

  const handleEnter = useCallback(() => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    hoveredRef.current = true;
    enableCapture(CAPTURE_OWNER);
  }, [enableCapture]);

  const handleLeave = useCallback(() => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => {
      hoveredRef.current = false;
      if (!busyRef.current) {
        showCursor("arrow");
        disableCapture(CAPTURE_OWNER);
      }
    }, HOVER_DEBOUNCE_MS);
  }, [disableCapture, showCursor]);

  /** つかんで引く操作（移動と大きさの変更で共通）。離したときに位置と大きさを保存する */
  const startGesture = useCallback(
    (event: React.PointerEvent, apply: (start: Layout, dx: number, dy: number) => Layout, during?: CursorName) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const target = event.currentTarget as HTMLElement;
      target.setPointerCapture(event.pointerId);
      const origin = { x: event.clientX, y: event.clientY };
      // 高さを内容まかせにしているときは、いまの実際の高さから始める
      const start = { ...layoutRef.current, height: layoutRef.current.height || cardRef.current?.offsetHeight || MIN_HEIGHT };
      const keepsHeight = layoutRef.current.height !== 0;
      busyRef.current = true;
      if (during) showCursor(during);
      enableCapture(CAPTURE_OWNER);
      const move = (e: PointerEvent) => {
        const next = apply(start, e.clientX - origin.x, e.clientY - origin.y);
        setLayout(clampLayout(next));
      };
      const end = (e: PointerEvent) => {
        target.releasePointerCapture(e.pointerId);
        target.removeEventListener("pointermove", move);
        target.removeEventListener("pointerup", end);
        target.removeEventListener("pointercancel", end);
        busyRef.current = false;
        // 離したら、いまマウスがある場所のカーソルに戻す
        showCursor(hoveredRef.current ? zoneCursor.current : "arrow");
        localStorage.setItem(LAYOUT_KEY, JSON.stringify(layoutRef.current));
        if (!hoveredRef.current) disableCapture(CAPTURE_OWNER);
      };
      target.addEventListener("pointermove", move);
      target.addEventListener("pointerup", end);
      target.addEventListener("pointercancel", end);
      return keepsHeight;
    },
    [enableCapture, disableCapture, showCursor],
  );

  const startMove = useCallback(
    (event: React.PointerEvent) => {
      if ((event.target as HTMLElement).closest("button")) return;
      const autoHeight = layoutRef.current.height === 0;
      // 動かすだけのときは、高さを内容まかせのままにする
      startGesture(event, (start, dx, dy) => ({ ...start, height: autoHeight ? 0 : start.height, x: start.x + dx, y: start.y + dy }), "grabbing");
    },
    [startGesture],
  );

  /**
   * 大きさを変える。ふつうのウィンドウと同じく、つかんだ辺や角だけが動き、反対側は動かない。
   * カードは画面下の中央を基準に置いているので、幅や高さが変わった分だけ位置（x・y）も合わせる。
   */
  const startResize = useCallback(
    (event: React.PointerEvent, edge: Edge) => {
      event.stopPropagation();
      startGesture(event, (start, dx, dy) => {
        const maxWidth = Math.max(MIN_WIDTH, window.innerWidth - 40);
        const maxHeight = Math.max(MIN_HEIGHT, window.innerHeight - 120);
        const width = Math.min(Math.max(start.width + (edge.right ? dx : edge.left ? -dx : 0), MIN_WIDTH), maxWidth);
        // 下の辺は、既定の位置（ステータス表示のすぐ上）より下へは伸ばせない
        const height = Math.min(
          Math.max(start.height + (edge.bottom ? dy : edge.top ? -dy : 0), MIN_HEIGHT),
          edge.bottom ? Math.min(maxHeight, start.height - start.y) : maxHeight,
        );
        return {
          width,
          height,
          x: start.x + ((width - start.width) / 2) * (edge.left ? -1 : edge.right ? 1 : 0),
          y: start.y + (edge.bottom ? height - start.height : 0),
        };
      });
    },
    [startGesture],
  );

  const handleCopy = useCallback(async () => {
    try {
      await onCopy(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // コピーできなかったときは、表示を変えない
    }
  }, [text, onCopy]);

  const requestOpen = useCallback(
    (url: string) => {
      if (localStorage.getItem(SKIP_CONFIRM_KEY) === "1") onOpenLink(url);
      else {
        setSkipNextTime(false);
        setPendingUrl(url);
      }
    },
    [onOpenLink],
  );

  const confirmOpen = useCallback(() => {
    if (!pendingUrl) return;
    if (skipNextTime) localStorage.setItem(SKIP_CONFIRM_KEY, "1");
    onOpenLink(pendingUrl);
    setPendingUrl(null);
  }, [pendingUrl, skipNextTime, onOpenLink]);

  return (
    <div
      ref={cardRef}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      className="relative mb-2"
      style={{
        pointerEvents: "auto",
        width: layout.width,
        maxWidth: "calc(100vw - 40px)",
        ...(layout.height ? { height: layout.height } : { maxHeight: 440 }),
        transform: `translate(${layout.x}px, ${layout.y}px)`,
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        className="relative flex h-full max-h-[inherit] flex-col overflow-hidden rounded-xl bg-black/80 backdrop-blur-md ring-[1px] ring-black/60 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.40)] before:content-[''] before:absolute before:inset-[1px] before:rounded-[11px] before:outline before:outline-white/15 before:pointer-events-none"
      >
        {/* 見出し（ここをつかんで動かす） */}
        <div
          onPointerDown={startMove}
          {...cursorZone("grab")}
          className="flex shrink-0 cursor-grab items-center justify-between px-3 pb-1.5 pt-2.5 active:cursor-grabbing select-none"
        >
          <span className="flex items-center gap-1.5 text-[11px] font-medium text-fuchsia-200">
            <Sparkles aria-hidden="true" className="size-3 drop-shadow-[0_0_4px_rgba(232,121,249,0.8)]" />
            スーパーモード
          </span>
          <button
            onClick={() => {
              disableCapture(CAPTURE_OWNER);
              onClose();
            }}
            {...cursorZone("pointer")}
            className="flex size-[18px] items-center justify-center rounded transition-colors hover:bg-white/10 cursor-pointer"
            aria-label="閉じる"
          >
            <X className="size-3 text-white/50" />
          </button>
        </div>

        {/* 本文と参照元 */}
        <div className="min-h-0 flex-1 overflow-y-auto px-3" style={{ scrollbarWidth: "none" }}>
          <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-white/90">{withLinks(text, requestOpen, cursorZone("pointer"))}</p>
          {sources.length > 0 && (
            <div className="mt-2 border-t border-white/10 pt-2">
              <div className="mb-1 text-[10px] font-medium text-white/40">参照元</div>
              <ul className="flex flex-col gap-0.5">
                {sources.map((source) => (
                  <li key={source.url || source.title}>
                    {source.url ? (
                      <button
                        onClick={() => requestOpen(source.url)}
                        {...cursorZone("pointer")}
                        title={source.url}
                        // このウィンドウは前面のアプリのものではないので、macOS がカーソルの形を変えさせない。
                        // 押せることは、背景色・文字色・右端の矢印で示す
                        className="group flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left text-[11px] transition-colors hover:bg-sky-400/20 hover:ring-1 hover:ring-sky-300/40 cursor-pointer"
                      >
                        <Globe aria-hidden="true" className="size-3 shrink-0 text-white/40 group-hover:text-sky-200" />
                        <span className="truncate text-sky-300 underline decoration-sky-300/50 underline-offset-2 group-hover:text-white group-hover:decoration-white">
                          {source.title}
                        </span>
                        <span className="shrink-0 text-white/35 group-hover:text-white/70">{hostOf(source.url)}</span>
                        <ExternalLink aria-hidden="true" className="ml-auto size-3 shrink-0 text-sky-200 opacity-0 group-hover:opacity-100" />
                      </button>
                    ) : (
                      <span className="flex items-center gap-1.5 px-1 py-0.5 text-[11px] text-white/60">
                        <Globe aria-hidden="true" className="size-3 shrink-0 text-white/40" />
                        <span className="truncate">{source.title}</span>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* コピー */}
        <div className="shrink-0 px-3 pb-2.5 pt-2">
          <button
            onClick={handleCopy}
            {...cursorZone("pointer")}
            className="flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 text-[11px] text-white/70 transition-colors hover:bg-white/20 active:bg-white/30 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="size-3 text-green-400" />
                <span className="text-green-400">コピーしました</span>
              </>
            ) : (
              <>
                <Copy className="size-3" />
                <span>コピー</span>
              </>
            )}
          </button>
        </div>

        {/* 大きさを変えるつまみ。ふつうのウィンドウと同じく、四辺と四隅をつかんで引く。
            カーソルの形は変えられないので（前面のアプリのウィンドウではないため）、合わせたときだけ色で示す */}
        {RESIZE_HANDLES.map((handle) => (
          <div
            key={handle.label}
            onPointerDown={(e) => startResize(e, handle.edge)}
            {...cursorZone(handle.cursor)}
            aria-label={handle.label}
            className={`group/edge absolute ${handle.area}`}
          >
            <span className={`absolute opacity-0 transition-opacity group-hover/edge:opacity-100 ${handle.mark}`} />
          </div>
        ))}

        {/* ページを開く前の確認 */}
        {pendingUrl && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-black/75 p-3 backdrop-blur-sm">
            <div role="dialog" aria-modal="true" aria-label="ページを開く確認" className="flex max-h-full w-full max-w-[300px] flex-col gap-2 overflow-y-auto rounded-lg bg-neutral-900 p-3 ring-1 ring-white/15">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-white/90">
                <ExternalLink aria-hidden="true" className="size-3.5 text-white/60" />
                このページをブラウザで開きますか？
              </div>
              <div className="rounded bg-white/5 px-2 py-1.5">
                <div className="text-[12px] text-white/90">{hostOf(pendingUrl)}</div>
                <div className="line-clamp-2 break-all text-[10px] text-white/45">{pendingUrl}</div>
              </div>
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-white/70">
                <input
                  type="checkbox"
                  checked={skipNextTime}
                  onChange={(e) => setSkipNextTime(e.target.checked)}
                  className="size-3 accent-fuchsia-400"
                />
                今後は確認しない
              </label>
              <div className="flex justify-end gap-1.5">
                <button
                  onClick={() => setPendingUrl(null)}
                  className="rounded-md bg-white/10 px-2.5 py-1 text-[11px] text-white/70 transition-colors hover:bg-white/20 cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  onClick={confirmOpen}
                  className="rounded-md bg-fuchsia-500/80 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-fuchsia-500 cursor-pointer"
                >
                  開く
                </button>
              </div>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
};
