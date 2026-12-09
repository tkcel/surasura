import { useRef, useState } from "react";
import { FloatingButton } from "./components/FloatingButton";
import { useWidgetNotifications } from "../../hooks/useWidgetNotifications";
import { usePresetNotifications } from "@/hooks/usePresetNotifications";
import { api } from "@/trpc/react";
import { PasteFallbackPanel } from "../../components/PasteFallbackPanel";
import { SuperCard } from "../../components/SuperCard";
import { StatusBarPositionEditor } from "../../components/StatusBarPositionEditor";
import type { StatusBarPosition } from "../../lib/status-bar-position";

export function WidgetPage() {
  const [pasteFallbackText, setPasteFallbackText] = useState<string | null>(
    null,
  );

  const [superResult, setSuperResult] = useState<{ kind: "answer" | "open"; text: string; sources?: { title: string; url: string }[] } | null>(null);
  const copyText = api.recording.copyText.useMutation();
  const openSource = api.recording.openSource.useMutation();

  const { data: activePreset } = api.settings.getActivePreset.useQuery();

  // ステータスバーの出し方（常時表示・位置・位置の編集モード）。設定画面で変えると、すぐここに届く
  const [statusBar, setStatusBar] = useState<{
    showStatusBar: boolean;
    position: StatusBarPosition | null;
    editing: boolean;
  }>({ showStatusBar: true, position: null, editing: false });
  const editingRef = useRef(false);
  editingRef.current = statusBar.editing;
  api.widget.statusBarState.useSubscription(undefined, {
    onData: setStatusBar,
  });
  const finishPositionEdit = api.widget.finishPositionEdit.useMutation();

  // Dedicated subscription for paste fallback
  api.recording.pasteFallback.useSubscription(undefined, {
    onData: (transcription) => {
      setPasteFallbackText(transcription);
    },
  });

  // スーパーモードの答え（質問への回答、開いたページの説明）
  api.recording.superResult.useSubscription(undefined, {
    onData: (result) => {
      setPasteFallbackText(null);
      setSuperResult(result);
    },
  });

  // Close panel when recording starts
  api.recording.stateUpdates.useSubscription(undefined, {
    onData: (update) => {
      if (update.state === "starting" || update.state === "recording") {
        // スーパーモードのカードは、次の録音を始めても閉じない（× か、次のスーパーモードの答えで入れ替わる）
        setPasteFallbackText(null);
        // 位置の編集中に録音が始まったら、編集は取り消す（録音の表示と操作を優先する）
        if (editingRef.current) finishPositionEdit.mutate({});
      }
    },
  });

  useWidgetNotifications();
  usePresetNotifications();

  return (
    <div className="flex flex-col items-center justify-end h-full">
      {superResult && (
        <SuperCard
          key={superResult.text}
          text={superResult.text}
          sources={superResult.sources}
          onCopy={(text) => copyText.mutateAsync({ text })}
          onOpenLink={(url) => openSource.mutate({ url })}
          onClose={() => setSuperResult(null)}
        />
      )}
      {pasteFallbackText && (
        <PasteFallbackPanel
          text={pasteFallbackText}
          presetName={activePreset?.name}
          onCopy={(text) => copyText.mutateAsync({ text })}
          onClose={() => setPasteFallbackText(null)}
        />
      )}
      <FloatingButton
        position={statusBar.position}
        alwaysVisible={statusBar.showStatusBar}
        editingPosition={statusBar.editing}
      />
      {statusBar.editing && (
        <StatusBarPositionEditor
          position={statusBar.position}
          onFinish={(position) => finishPositionEdit.mutate({ position })}
        />
      )}
    </div>
  );
}
