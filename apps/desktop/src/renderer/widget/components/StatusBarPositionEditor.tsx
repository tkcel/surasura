import React, { useCallback, useEffect, useRef, useState } from "react";
import { Move } from "lucide-react";
import { api } from "@/trpc/react";
import { useMouseEventCapture } from "../contexts/MouseEventContext";
import {
  type StatusBarPosition,
  clampStatusBarPoint,
  statusBarPointFromPosition,
  statusBarPositionFromPoint,
} from "../lib/status-bar-position";

// ステータスバーの位置を変える編集モード。設定画面の「位置を変更」で始まる。
// 画面全体を薄く暗くして、バーの見本をつかんで動かす。「完了」を押すまでは保存しない

interface StatusBarPositionEditorProps {
  /** いま保存されている位置（null は既定） */
  position: StatusBarPosition | null;
  /** 終える。位置を渡すと保存（null は既定に戻す）、何も渡さなければ取り消し */
  onFinish: (position?: StatusBarPosition | null) => void;
}

const CAPTURE_OWNER = "status-bar-position";
type CursorName = "arrow" | "pointer" | "grab" | "grabbing";

const windowSize = () => ({ width: window.innerWidth, height: window.innerHeight });

export const StatusBarPositionEditor: React.FC<StatusBarPositionEditorProps> = ({ position, onFinish }) => {
  // 動かしている途中の位置（割合）。null は既定の位置
  const [draft, setDraft] = useState<StatusBarPosition | null>(position);
  const [size, setSize] = useState(windowSize);
  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);
  const { enableCapture, disableCapture } = useMouseEventCapture();

  // 編集中は、画面のどこを押してもウィジェットで受け取る（うしろのアプリを誤って押さない）
  useEffect(() => {
    enableCapture(CAPTURE_OWNER);
    const interval = setInterval(() => enableCapture(CAPTURE_OWNER), 1500);
    return () => {
      clearInterval(interval);
      disableCapture(CAPTURE_OWNER);
    };
  }, [enableCapture, disableCapture]);

  // 別のディスプレイへ移ったときなど、画面の大きさが変わったら置き直す
  useEffect(() => {
    const onResize = () => setSize(windowSize());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // カーソルの形。このウィンドウでは CSS の cursor が効かないので、メインプロセスに頼む（Mac のみ）
  const setCursorMutation = api.widget.setCursor.useMutation();
  const sendCursor = useRef(setCursorMutation.mutate);
  sendCursor.current = setCursorMutation.mutate;
  const shownCursor = useRef<CursorName>("arrow");
  const zoneCursor = useRef<CursorName>("arrow");
  const showCursor = useCallback((cursor: CursorName) => {
    if (shownCursor.current === cursor) return;
    shownCursor.current = cursor;
    sendCursor.current({ cursor });
  }, []);
  const cursorZone = (cursor: CursorName) => ({
    onMouseEnter: () => {
      zoneCursor.current = cursor;
      if (!draggingRef.current) showCursor(cursor);
    },
    onMouseLeave: () => {
      zoneCursor.current = "arrow";
      if (!draggingRef.current) showCursor("arrow");
    },
  });
  useEffect(() => () => sendCursor.current({ cursor: "arrow" }), []);

  const point = statusBarPointFromPosition(draft, size);

  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const current = windowSize();
    const start = statusBarPointFromPosition(draft, current);
    const origin = { x: event.clientX, y: event.clientY };
    draggingRef.current = true;
    setDragging(true);
    showCursor("grabbing");
    const move = (e: PointerEvent) => {
      const next = clampStatusBarPoint(
        { x: start.x + e.clientX - origin.x, y: start.y + e.clientY - origin.y },
        current,
      );
      setDraft(statusBarPositionFromPoint(next, current));
    };
    const end = (e: PointerEvent) => {
      target.releasePointerCapture(e.pointerId);
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", end);
      target.removeEventListener("pointercancel", end);
      draggingRef.current = false;
      setDragging(false);
      showCursor(zoneCursor.current);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", end);
    target.addEventListener("pointercancel", end);
  };

  const buttonClass =
    "rounded-md px-3 py-1.5 text-[12px] transition-colors cursor-pointer disabled:cursor-default disabled:opacity-40";

  return (
    <div className="fixed inset-0 z-[10000] select-none bg-black/35" style={{ pointerEvents: "auto" }}>
      {/* 説明と操作。画面の中央に出す */}
      <div
        role="dialog"
        aria-label="ステータスバーの位置を変更"
        className="absolute left-1/2 top-1/2 w-[340px] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-neutral-900/95 p-4 text-white shadow-2xl ring-1 ring-white/15"
      >
        <div className="flex items-center gap-2 text-[13px] font-medium">
          <Move aria-hidden="true" className="size-4 text-sky-300" />
          ステータスバーの位置を変更
        </div>
        <p className="mt-1.5 text-[12px] leading-relaxed text-white/70">
          青い枠のバーをつかんで、置きたい場所まで動かしてください。「完了」を押すと保存します。
        </p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            className={`${buttonClass} bg-white/10 text-white/80 hover:bg-white/20`}
            onClick={() => setDraft(null)}
            disabled={draft === null}
            {...cursorZone("pointer")}
          >
            既定の位置に戻す
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              className={`${buttonClass} bg-white/10 text-white/80 hover:bg-white/20`}
              onClick={() => onFinish()}
              {...cursorZone("pointer")}
            >
              キャンセル
            </button>
            <button
              type="button"
              className={`${buttonClass} bg-sky-500 font-medium text-white hover:bg-sky-400`}
              onClick={() => onFinish(draft)}
              {...cursorZone("pointer")}
            >
              完了
            </button>
          </div>
        </div>
      </div>

      {/* バーの見本。これをつかんで動かす */}
      <div
        role="slider"
        aria-label="ステータスバーの位置"
        aria-valuetext={draft ? "移動済み" : "既定の位置"}
        tabIndex={-1}
        onPointerDown={startDrag}
        {...cursorZone("grab")}
        className={`absolute flex h-[24px] w-[120px] items-center justify-center gap-1.5 rounded-[24px] bg-black/80 text-[10px] text-white/90 ring-2 ring-sky-400 backdrop-blur-md ${
          dragging ? "shadow-[0px_0px_18px_2px_rgba(56,189,248,0.7)]" : "shadow-[0px_0px_12px_0px_rgba(56,189,248,0.5)]"
        }`}
        style={{ left: point.x, top: point.y, transform: "translate(-50%, -100%)", touchAction: "none" }}
      >
        <Move aria-hidden="true" className="size-3 text-sky-300" />
        ドラッグで移動
      </div>
    </div>
  );
};
