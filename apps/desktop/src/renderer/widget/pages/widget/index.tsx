import { useState } from "react";
import { FloatingButton } from "./components/FloatingButton";
import { useWidgetNotifications } from "../../hooks/useWidgetNotifications";
import { usePresetNotifications } from "@/hooks/usePresetNotifications";
import { api } from "@/trpc/react";
import { PasteFallbackPanel } from "../../components/PasteFallbackPanel";
import { SuperCard } from "../../components/SuperCard";

export function WidgetPage() {
  const [pasteFallbackText, setPasteFallbackText] = useState<string | null>(
    null,
  );

  const [superResult, setSuperResult] = useState<{ kind: "answer" | "open"; text: string; sources?: { title: string; url: string }[] } | null>(null);
  const copyText = api.recording.copyText.useMutation();
  const openSource = api.recording.openSource.useMutation();

  const { data: activePreset } = api.settings.getActivePreset.useQuery();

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
          onClose={() => setPasteFallbackText(null)}
        />
      )}
      <FloatingButton />
    </div>
  );
}
