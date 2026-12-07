// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, act } from "@testing-library/react";

// 「今すぐアップデート」を選んだあとに出る進み具合の画面。状態は tRPC 経由で受け取るので、そこをモックする。
type State = { phase: "idle" | "downloading" | "installing"; version?: string; percent: number };
const state = vi.hoisted(() => ({
  initial: undefined as State | undefined,
  push: (_next: State) => {},
}));

vi.mock("@/trpc/react", () => ({
  api: {
    updater: {
      getProgressState: { useQuery: () => ({ data: state.initial }) },
      onProgressState: {
        useSubscription: (_input: unknown, opts: { onData: (next: State) => void }) => {
          state.push = opts.onData;
        },
      },
    },
  },
}));

import { UpdateProgressOverlay } from "../../src/renderer/main/components/update-progress-overlay";

describe("UpdateProgressOverlay", () => {
  beforeEach(() => {
    state.initial = undefined;
  });

  it("更新していないときは何も表示しない", () => {
    state.initial = { phase: "idle", percent: 0 };
    const { container } = render(<UpdateProgressOverlay />);
    expect(container.innerHTML).toBe("");
  });

  it("状態をまだ取得できていないときも何も表示しない", () => {
    const { container } = render(<UpdateProgressOverlay />);
    expect(container.innerHTML).toBe("");
  });

  it("ダウンロードが始まると版と進み具合を表示し、進むたびに更新する", () => {
    state.initial = { phase: "idle", percent: 0 };
    render(<UpdateProgressOverlay />);
    act(() => state.push({ phase: "downloading", version: "0.8.3", percent: 0 }));
    expect(screen.getByText("v0.8.3 をダウンロードしています")).toBeTruthy();
    expect(screen.getByText("0%")).toBeTruthy();
    act(() => state.push({ phase: "downloading", version: "0.8.3", percent: 42 }));
    expect(screen.getByText("42%")).toBeTruthy();
  });

  it("ダウンロード中に開いた画面にも、現在の進み具合を表示する", () => {
    state.initial = { phase: "downloading", version: "0.8.3", percent: 60 };
    render(<UpdateProgressOverlay />);
    expect(screen.getByText("60%")).toBeTruthy();
  });

  it("ダウンロードが済むと、再起動することを伝える", () => {
    state.initial = { phase: "downloading", version: "0.8.3", percent: 99 };
    render(<UpdateProgressOverlay />);
    act(() => state.push({ phase: "installing", version: "0.8.3", percent: 100 }));
    expect(screen.getByText("アップデートをインストールしています")).toBeTruthy();
    expect(screen.getByText("まもなくアプリが再起動します。")).toBeTruthy();
  });

  it("失敗して片づけられたら消える", () => {
    state.initial = { phase: "downloading", version: "0.8.3", percent: 10 };
    const { container } = render(<UpdateProgressOverlay />);
    act(() => state.push({ phase: "idle", percent: 0 }));
    expect(container.innerHTML).toBe("");
  });
});
