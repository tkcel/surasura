import { describe, it, expect } from "vitest";
import {
  STATUS_BAR_DEFAULT_BOTTOM,
  STATUS_BAR_MARGIN_BOTTOM,
  STATUS_BAR_MARGIN_TOP,
  STATUS_BAR_MARGIN_X,
  clampStatusBarPoint,
  statusBarPointFromPosition,
  statusBarPositionFromPoint,
} from "../../src/renderer/widget/lib/status-bar-position";

const size = { width: 1440, height: 900 };

describe("ステータスバーの位置", () => {
  it("保存した位置がなければ、画面下の中央に置く", () => {
    expect(statusBarPointFromPosition(null, size)).toEqual({
      x: 720,
      y: 900 - STATUS_BAR_DEFAULT_BOTTOM,
    });
  });

  it("割合で保存した位置を、画面の大きさに合わせて戻す", () => {
    const position = statusBarPositionFromPoint({ x: 360, y: 450 }, size);
    expect(position).toEqual({ x: 0.25, y: 0.5 });
    // 大きさの違うディスプレイでも、同じあたりに出る
    expect(statusBarPointFromPosition(position, { width: 2560, height: 1440 })).toEqual({ x: 640, y: 720 });
  });

  it("画面の外へは出さない", () => {
    expect(clampStatusBarPoint({ x: -50, y: -50 }, size)).toEqual({
      x: STATUS_BAR_MARGIN_X,
      y: STATUS_BAR_MARGIN_TOP,
    });
    expect(clampStatusBarPoint({ x: 5000, y: 5000 }, size)).toEqual({
      x: 1440 - STATUS_BAR_MARGIN_X,
      y: 900 - STATUS_BAR_MARGIN_BOTTOM,
    });
  });

  it("保存する割合は 0〜1 に収まる", () => {
    const position = statusBarPositionFromPoint({ x: 99999, y: 99999 }, size);
    expect(position.x).toBeGreaterThan(0);
    expect(position.x).toBeLessThanOrEqual(1);
    expect(position.y).toBeLessThanOrEqual(1);
  });
});
