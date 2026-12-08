// ステータスバーの位置。バーの「下端の中央」を、画面（ウィジェットのウィンドウ）の幅・高さに対する割合で持つ。
// 割合で持つので、大きさの違う別のディスプレイへ移っても、同じあたりに出る

export interface StatusBarPosition {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

/** 画面の端から最低これだけ離す（バーが広がっても、ほぼ画面の中に収まる幅） */
export const STATUS_BAR_MARGIN_X = 76;
/** 上端から最低これだけ離す（広がったバーの高さ 24px と、少しの余白） */
export const STATUS_BAR_MARGIN_TOP = 32;
/** 下端から最低これだけ離す */
export const STATUS_BAR_MARGIN_BOTTOM = 4;
/** 既定の位置（画面下の中央）での、下端からの距離 */
export const STATUS_BAR_DEFAULT_BOTTOM = 8;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

/** 画面の外へ出ないように収める（px） */
export function clampStatusBarPoint(point: StatusBarPosition, size: Size): StatusBarPosition {
  return {
    x: clamp(point.x, STATUS_BAR_MARGIN_X, size.width - STATUS_BAR_MARGIN_X),
    y: clamp(point.y, STATUS_BAR_MARGIN_TOP, size.height - STATUS_BAR_MARGIN_BOTTOM),
  };
}

/** 保存した位置（割合。null は既定）を、いまの画面での位置（px）にする */
export function statusBarPointFromPosition(position: StatusBarPosition | null, size: Size): StatusBarPosition {
  if (!position) return { x: size.width / 2, y: size.height - STATUS_BAR_DEFAULT_BOTTOM };
  return clampStatusBarPoint({ x: position.x * size.width, y: position.y * size.height }, size);
}

/** いまの画面での位置（px）を、保存する形（割合）にする */
export function statusBarPositionFromPoint(point: StatusBarPosition, size: Size): StatusBarPosition {
  const clamped = clampStatusBarPoint(point, size);
  return {
    x: Math.min(1, Math.max(0, clamped.x / size.width)),
    y: Math.min(1, Math.max(0, clamped.y / size.height)),
  };
}

/** 保存した位置にバーを置く CSS。画面の大きさが変わっても、端からはみ出さない */
export function statusBarPositionStyle(position: StatusBarPosition): {
  position: "fixed";
  left: string;
  top: string;
  transform: string;
} {
  return {
    position: "fixed",
    left: `clamp(${STATUS_BAR_MARGIN_X}px, ${position.x * 100}%, calc(100% - ${STATUS_BAR_MARGIN_X}px))`,
    top: `clamp(${STATUS_BAR_MARGIN_TOP}px, ${position.y * 100}%, calc(100% - ${STATUS_BAR_MARGIN_BOTTOM}px))`,
    transform: "translate(-50%, -100%)",
  };
}
