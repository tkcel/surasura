import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { api } from "@/trpc/react";

/**
 * 「今すぐアップデート」を選んだあと、ダウンロードの進み具合を画面いっぱいに表示する。
 * 終わるとアプリが再起動するので、その間ほかの操作はさせない。
 */
export function UpdateProgressOverlay() {
  // 画面をあとから開いた場合に備えて、現在の状態を最初に取得する
  const initial = api.updater.getProgressState.useQuery();
  const [latest, setLatest] = useState<typeof initial.data>();
  api.updater.onProgressState.useSubscription(undefined, {
    onData: setLatest,
  });

  const state = latest ?? initial.data;
  if (!state || state.phase === "idle") return null;

  const installing = state.phase === "installing";
  const version = state.version ? `v${state.version}` : "新しいバージョン";

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="update-progress-title"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-background p-8"
    >
      <div className="w-full max-w-sm space-y-5 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10">
          {installing ? (
            <Loader2 className="h-6 w-6 animate-spin" />
          ) : (
            <Download className="h-6 w-6" />
          )}
        </div>
        <div className="space-y-1">
          <h2 id="update-progress-title" className="text-lg font-semibold">
            {installing
              ? "アップデートをインストールしています"
              : `${version} をダウンロードしています`}
          </h2>
          <p className="text-sm text-muted-foreground">
            {installing
              ? "まもなくアプリが再起動します。"
              : "終わるとアプリが自動で再起動します。このままお待ちください。"}
          </p>
        </div>
        <div className="space-y-2">
          <Progress value={state.percent} aria-label="ダウンロードの進み具合" />
          <p className="text-sm tabular-nums text-muted-foreground">
            {state.percent}%
          </p>
        </div>
      </div>
    </div>
  );
}
