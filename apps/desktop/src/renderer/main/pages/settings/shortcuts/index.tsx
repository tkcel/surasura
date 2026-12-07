import React, { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { ShortcutInput } from "@/components/shortcut-input";
import { Separator } from "@/components/ui/separator";
import { api } from "@/trpc/react";
import { toast } from "sonner";
import { SuperModeModelSetting } from "./SuperModeModelSetting";

type ShortcutType =
  | "pushToTalk"
  | "toggleRecording"
  | "pasteLastTranscription"
  | "selectionEdit"
  | "cancelRecording"
  | "selectPreset1"
  | "selectPreset2"
  | "selectPreset3"
  | "selectPreset4"
  | "selectPreset5";

// Display names per shortcut type (used in toast messages)
const SHORTCUT_NAMES: Record<ShortcutType, string> = {
  pushToTalk: "Push to Talk",
  toggleRecording: "録音切り替え",
  pasteLastTranscription: "履歴ペースト",
  selectionEdit: "スーパーモード",
  cancelRecording: "録音キャンセル",
  selectPreset1: "プリセット1",
  selectPreset2: "プリセット2",
  selectPreset3: "プリセット3",
  selectPreset4: "プリセット4",
  selectPreset5: "プリセット5",
};

// Helper to compare arrays
function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((val, idx) => val === b[idx]);
}

// Component to show reset link with default shortcut
function ResetToDefaultLink({
  currentValue,
  defaultValue,
  onReset,
}: {
  currentValue: string[];
  defaultValue: string[] | undefined;
  onReset: () => void;
}) {
  if (!defaultValue || defaultValue.length === 0) return null;
  if (arraysEqual(currentValue, defaultValue)) return null;

  const displayValue = defaultValue.join(" + ");
  return (
    <button
      onClick={onReset}
      className="text-xs text-muted-foreground hover:text-primary hover:underline cursor-pointer transition-colors"
    >
      デフォルトに戻す ({displayValue})
    </button>
  );
}

export function ShortcutsSettingsPage() {
  const [selectionEditShortcut, setSelectionEditShortcut] = useState<string[]>(
    [],
  );
  const [toggleRecordingShortcut, setToggleRecordingShortcut] = useState<
    string[]
  >([]);
  const [pasteLastTranscriptionShortcut, setPasteLastTranscriptionShortcut] =
    useState<string[]>([]);
  const [cancelRecordingShortcut, setCancelRecordingShortcut] = useState<
    string[]
  >([]);
  const [selectPreset1Shortcut, setSelectPreset1Shortcut] = useState<string[]>(
    [],
  );
  const [selectPreset2Shortcut, setSelectPreset2Shortcut] = useState<string[]>(
    [],
  );
  const [selectPreset3Shortcut, setSelectPreset3Shortcut] = useState<string[]>(
    [],
  );
  const [selectPreset4Shortcut, setSelectPreset4Shortcut] = useState<string[]>(
    [],
  );
  const [selectPreset5Shortcut, setSelectPreset5Shortcut] = useState<string[]>(
    [],
  );
  const [recordingShortcut, setRecordingShortcut] =
    useState<ShortcutType | null>(null);
  const [disabledMap, setDisabledMap] = useState<Record<ShortcutType, boolean>>(
    {
      pushToTalk: false,
      toggleRecording: false,
      pasteLastTranscription: false,
      selectionEdit: false,
      cancelRecording: false,
      selectPreset1: false,
      selectPreset2: false,
      selectPreset3: false,
      selectPreset4: false,
      selectPreset5: false,
    },
  );

  // tRPC queries and mutations
  const shortcutsQuery = api.settings.getShortcuts.useQuery();
  const defaultShortcutsQuery = api.settings.getDefaultShortcuts.useQuery();
  const shortcutsDisabledQuery = api.settings.getShortcutsDisabled.useQuery();
  const presetConfigQuery = api.settings.getPresetConfig.useQuery();
  const utils = api.useUtils();

  const setShortcutDisabledMutation =
    api.settings.setShortcutDisabled.useMutation({
      onSuccess: (_data, variables) => {
        utils.settings.getShortcutsDisabled.invalidate();
        toast.success(
          `${SHORTCUT_NAMES[variables.type]}のショートカットを${
            variables.disabled ? "無効化" : "有効化"
          }しました`,
        );
      },
      onError: (error) => {
        // Revert optimistic update
        utils.settings.getShortcutsDisabled.invalidate();
        toast.error(error.message);
      },
    });

  const handleDisabledChange = (type: ShortcutType, disabled: boolean) => {
    // Optimistic update for instant feedback
    setDisabledMap((prev) => ({ ...prev, [type]: disabled }));
    setShortcutDisabledMutation.mutate({ type, disabled });
  };

  const setShortcutMutation = api.settings.setShortcut.useMutation({
    onSuccess: (data, variables) => {
      // Update local state on success
      const setters: Record<ShortcutType, (v: string[]) => void> = {
        pushToTalk: () => {}, // 廃止（型の互換のためだけに残す）
        toggleRecording: setToggleRecordingShortcut,
        pasteLastTranscription: setPasteLastTranscriptionShortcut,
        selectionEdit: setSelectionEditShortcut,
        cancelRecording: setCancelRecordingShortcut,
        selectPreset1: setSelectPreset1Shortcut,
        selectPreset2: setSelectPreset2Shortcut,
        selectPreset3: setSelectPreset3Shortcut,
        selectPreset4: setSelectPreset4Shortcut,
        selectPreset5: setSelectPreset5Shortcut,
      };
      setters[variables.type](variables.shortcut);
      utils.settings.getShortcuts.invalidate();

      // Show warning if there is one
      if (data.warning) {
        toast.warning(data.warning);
      } else {
        toast.success(
          `${SHORTCUT_NAMES[variables.type]}のショートカットを更新しました`,
        );
      }
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const handleResetSingleShortcut = (type: ShortcutType) => {
    if (!defaultShortcutsQuery.data) return;
    const defaultValue =
      defaultShortcutsQuery.data[
        type as keyof typeof defaultShortcutsQuery.data
      ] || [];
    setShortcutMutation.mutate({
      type,
      shortcut: defaultValue,
    });
  };

  // Load shortcuts when query data is available
  useEffect(() => {
    if (shortcutsQuery.data) {
      setSelectionEditShortcut(shortcutsQuery.data.selectionEdit);
      setToggleRecordingShortcut(shortcutsQuery.data.toggleRecording);
      setPasteLastTranscriptionShortcut(
        shortcutsQuery.data.pasteLastTranscription,
      );
      setCancelRecordingShortcut(shortcutsQuery.data.cancelRecording);
      setSelectPreset1Shortcut(shortcutsQuery.data.selectPreset1);
      setSelectPreset2Shortcut(shortcutsQuery.data.selectPreset2);
      setSelectPreset3Shortcut(shortcutsQuery.data.selectPreset3);
      setSelectPreset4Shortcut(shortcutsQuery.data.selectPreset4);
      setSelectPreset5Shortcut(shortcutsQuery.data.selectPreset5);
    }
  }, [shortcutsQuery.data]);

  // Load disabled state when query data is available
  useEffect(() => {
    if (shortcutsDisabledQuery.data) {
      setDisabledMap(shortcutsDisabledQuery.data);
    }
  }, [shortcutsDisabledQuery.data]);

  const handleToggleRecordingChange = (shortcut: string[]) => {
    setShortcutMutation.mutate({
      type: "toggleRecording",
      shortcut: shortcut,
    });
  };

  const handlePasteLastTranscriptionChange = (shortcut: string[]) => {
    setShortcutMutation.mutate({
      type: "pasteLastTranscription",
      shortcut: shortcut,
    });
  };

  const handleCancelRecordingChange = (shortcut: string[]) => {
    setShortcutMutation.mutate({
      type: "cancelRecording",
      shortcut: shortcut,
    });
  };

  const handlePresetShortcutChange = (
    presetNumber: 1 | 2 | 3 | 4 | 5,
    shortcut: string[],
  ) => {
    const types: ShortcutType[] = [
      "selectPreset1",
      "selectPreset2",
      "selectPreset3",
      "selectPreset4",
      "selectPreset5",
    ];
    setShortcutMutation.mutate({
      type: types[presetNumber - 1],
      shortcut: shortcut,
    });
  };

  const defaults = defaultShortcutsQuery.data;

  return (
    <div className="container mx-auto p-6 max-w-5xl">
      <div className="mb-8">
        <h1 className="text-xl font-bold">ショートカット</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          音声入力とハンズフリーモードのキーボードショートカットを設定します
        </p>
      </div>

      <div className="space-y-6">
        <Card>
          <CardContent className="space-y-8 pt-6">
            <div>
              <div className="flex flex-col md:flex-row md:justify-between gap-4">
                <div>
                  <Label className="text-base font-semibold text-foreground">
                    スーパーモード
                  </Label>
                  <p className="text-xs text-muted-foreground mt-1 max-w-md">
                    キーを1回押して離してから話し、もう一度押す（または音声入力のキーを押す）と終わります。文章を選んで「短くして」と頼むと書き換え、質問すると答えを表示します。何も選ばずに質問すると、ウェブを調べて答えたり、検索結果のページを開いたりします
                  </p>
                </div>
                <div className="flex flex-col items-end gap-3 min-w-[200px]">
                  <ShortcutInput
                    value={selectionEditShortcut}
                    onChange={(shortcut) =>
                      setShortcutMutation.mutate({
                        type: "selectionEdit",
                        shortcut,
                      })
                    }
                    isRecordingShortcut={recordingShortcut === "selectionEdit"}
                    onRecordingShortcutChange={(recording) =>
                      setRecordingShortcut(recording ? "selectionEdit" : null)
                    }
                    disabled={disabledMap.selectionEdit}
                    onDisabledChange={(d) =>
                      handleDisabledChange("selectionEdit", d)
                    }
                  />
                  <ResetToDefaultLink
                    currentValue={selectionEditShortcut}
                    defaultValue={defaults?.selectionEdit}
                    onReset={() => handleResetSingleShortcut("selectionEdit")}
                  />
                </div>
              </div>
              <SuperModeModelSetting />
              <Separator className="mt-8" />
            </div>

            <div>
              <div className="flex flex-col md:flex-row md:justify-between gap-4">
                <div>
                  <Label className="text-base font-semibold text-foreground">
                    ハンズフリーモード
                  </Label>
                  <p className="text-xs text-muted-foreground mt-1 max-w-md">
                    キーを1回押して離すと音声入力を開始し、もう1回押すと停止します
                  </p>
                </div>
                <div className="flex flex-col items-end gap-3 min-w-[200px]">
                  <ShortcutInput
                    value={toggleRecordingShortcut}
                    onChange={handleToggleRecordingChange}
                    isRecordingShortcut={
                      recordingShortcut === "toggleRecording"
                    }
                    onRecordingShortcutChange={(recording) =>
                      setRecordingShortcut(recording ? "toggleRecording" : null)
                    }
                    disabled={disabledMap.toggleRecording}
                    onDisabledChange={(d) =>
                      handleDisabledChange("toggleRecording", d)
                    }
                  />
                  <ResetToDefaultLink
                    currentValue={toggleRecordingShortcut}
                    defaultValue={defaults?.toggleRecording}
                    onReset={() => handleResetSingleShortcut("toggleRecording")}
                  />
                </div>
              </div>
              <Separator className="mt-8" />
            </div>

            <div>
              <div className="flex flex-col md:flex-row md:justify-between gap-4">
                <div>
                  <Label className="text-base font-semibold text-foreground">
                    履歴ペースト
                  </Label>
                  <p className="text-xs text-muted-foreground mt-1 max-w-md">
                    直前の文字起こし結果を再度ペーストします
                  </p>
                </div>
                <div className="flex flex-col items-end gap-3 min-w-[200px]">
                  <ShortcutInput
                    value={pasteLastTranscriptionShortcut}
                    onChange={handlePasteLastTranscriptionChange}
                    isRecordingShortcut={
                      recordingShortcut === "pasteLastTranscription"
                    }
                    onRecordingShortcutChange={(recording) =>
                      setRecordingShortcut(
                        recording ? "pasteLastTranscription" : null,
                      )
                    }
                    disabled={disabledMap.pasteLastTranscription}
                    onDisabledChange={(d) =>
                      handleDisabledChange("pasteLastTranscription", d)
                    }
                  />
                  <ResetToDefaultLink
                    currentValue={pasteLastTranscriptionShortcut}
                    defaultValue={[]}
                    onReset={() =>
                      handleResetSingleShortcut("pasteLastTranscription")
                    }
                  />
                </div>
              </div>
              <Separator className="mt-8" />
            </div>

            <div>
              <div className="flex flex-col md:flex-row md:justify-between gap-4">
                <div>
                  <Label className="text-base font-semibold text-foreground">
                    録音キャンセル
                  </Label>
                  <p className="text-xs text-muted-foreground mt-1 max-w-md">
                    音声入力中に押すと、録音をキャンセルします
                  </p>
                </div>
                <div className="flex flex-col items-end gap-3 min-w-[200px]">
                  <ShortcutInput
                    value={cancelRecordingShortcut}
                    onChange={handleCancelRecordingChange}
                    isRecordingShortcut={
                      recordingShortcut === "cancelRecording"
                    }
                    onRecordingShortcutChange={(recording) =>
                      setRecordingShortcut(recording ? "cancelRecording" : null)
                    }
                    disabled={disabledMap.cancelRecording}
                    onDisabledChange={(d) =>
                      handleDisabledChange("cancelRecording", d)
                    }
                  />
                  <ResetToDefaultLink
                    currentValue={cancelRecordingShortcut}
                    defaultValue={defaults?.cancelRecording}
                    onReset={() => handleResetSingleShortcut("cancelRecording")}
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">プリセット切り替え</CardTitle>
            <p className="text-xs text-muted-foreground">
              プリセットを素早く切り替えるショートカットです
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              ※ ウィジェットのウィンドウバーを右クリックしてもプリセットを変更できます
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            {([1, 2, 3, 4, 5] as const).map((num) => {
              const shortcuts = [
                selectPreset1Shortcut,
                selectPreset2Shortcut,
                selectPreset3Shortcut,
                selectPreset4Shortcut,
                selectPreset5Shortcut,
              ];
              const shortcutTypes: ShortcutType[] = [
                "selectPreset1",
                "selectPreset2",
                "selectPreset3",
                "selectPreset4",
                "selectPreset5",
              ];
              const defaultKeys = [
                defaults?.selectPreset1,
                defaults?.selectPreset2,
                defaults?.selectPreset3,
                defaults?.selectPreset4,
                defaults?.selectPreset5,
              ];
              const presetName =
                presetConfigQuery.data?.presets?.[num - 1]?.name;
              return (
                <div key={num}>
                  <div className="flex flex-col md:flex-row md:justify-between gap-4">
                    <div>
                      <Label className="text-sm font-medium text-foreground">
                        プリセット {num}
                        {presetName && (
                          <span className="ml-2 text-xs text-muted-foreground font-normal">
                            ({presetName})
                          </span>
                        )}
                      </Label>
                    </div>
                    <div className="flex flex-col items-end gap-3 min-w-[200px]">
                      <ShortcutInput
                        value={shortcuts[num - 1]}
                        onChange={(shortcut) =>
                          handlePresetShortcutChange(num, shortcut)
                        }
                        isRecordingShortcut={
                          recordingShortcut === shortcutTypes[num - 1]
                        }
                        onRecordingShortcutChange={(recording) =>
                          setRecordingShortcut(
                            recording ? shortcutTypes[num - 1] : null,
                          )
                        }
                        disabled={disabledMap[shortcutTypes[num - 1]]}
                        onDisabledChange={(d) =>
                          handleDisabledChange(shortcutTypes[num - 1], d)
                        }
                      />
                      <ResetToDefaultLink
                        currentValue={shortcuts[num - 1]}
                        defaultValue={defaultKeys[num - 1]}
                        onReset={() =>
                          handleResetSingleShortcut(shortcutTypes[num - 1])
                        }
                      />
                    </div>
                  </div>
                  {num < 5 && <Separator className="my-4" />}
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
