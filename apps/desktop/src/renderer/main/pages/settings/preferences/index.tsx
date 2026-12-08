import { useState } from "react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ThemeToggle } from "@/components/theme-toggle";
import { api } from "@/trpc/react";
import { toast } from "sonner";
import { FolderOpen, CheckCircle, XCircle, ExternalLink, RefreshCw, RotateCcw, Loader2, Sparkles, Move } from "lucide-react";

export default function PreferencesSettingsPage() {
  const [isResetting, setIsResetting] = useState(false);
  const [isResettingPresets, setIsResettingPresets] = useState(false);
  const [showResetPresetsConfirm, setShowResetPresetsConfirm] = useState(false);
  const utils = api.useUtils();
  const isMac = window.electronAPI.platform === "darwin";

  // Permission status query - refetch on window focus (no polling to avoid OS freeze)
  const permissionsQuery = api.onboarding.checkAllRequirements.useQuery(
    undefined,
    { refetchOnWindowFocus: true },
  );

  // Open accessibility settings mutation
  const openAccessibilitySettingsMutation =
    api.onboarding.openAccessibilitySettings.useMutation({
      onError: () => {
        toast.error("設定を開けませんでした");
      },
    });

  // Request microphone permission mutation
  const requestMicrophoneMutation =
    api.onboarding.requestMicrophonePermission.useMutation({
      onSuccess: (granted) => {
        if (granted) {
          toast.success("マイクのアクセスが許可されました");
        } else {
          toast.info("マイクのアクセスを許可してください");
        }
        utils.onboarding.checkAllRequirements.invalidate();
      },
      onError: () => {
        toast.error("マイクの権限リクエストに失敗しました");
      },
    });

  // Preferences queries and mutations
  const preferencesQuery = api.settings.getPreferences.useQuery();
  const updatePreferencesMutation = api.settings.updatePreferences.useMutation({
    onSuccess: () => {
      toast.success("設定を更新しました");
      utils.settings.getPreferences.invalidate();
    },
    onError: (error) => {
      console.error("Failed to update preferences:", error);
      toast.error("設定の更新に失敗しました。もう一度お試しください。");
    },
  });

  // ステータスバー（常時表示・位置・位置の編集モード）。編集はウィジェット側で終わるので、状態を購読する
  const [statusBar, setStatusBar] = useState<{
    position: { x: number; y: number } | null;
    editing: boolean;
  }>({ position: null, editing: false });
  api.widget.statusBarState.useSubscription(undefined, {
    onData: (state) => {
      setStatusBar({ position: state.position, editing: state.editing });
      utils.settings.getPreferences.invalidate();
    },
  });
  const startPositionEditMutation = api.widget.startPositionEdit.useMutation({
    onSuccess: (started) => {
      if (!started)
        toast.error("いまは位置を変更できません。ステータスバーを表示できる状態（APIキーの設定済み・権限の許可済み・録音していない）で、もう一度お試しください。");
    },
    onError: () => toast.error("位置の変更を始められませんでした"),
  });
  const finishPositionEditMutation = api.widget.finishPositionEdit.useMutation({
    onError: () => toast.error("位置の変更に失敗しました"),
  });

  // Advanced settings queries
  const dataPathQuery = api.settings.getDataPath.useQuery();
  const logFilePathQuery = api.settings.getLogFilePath.useQuery();

  const resetAppMutation = api.settings.resetApp.useMutation({
    onMutate: () => {
      setIsResetting(true);
      toast.info("アプリをリセット中...");
    },
    onSuccess: () => {
      toast.success("アプリをリセットしました。再起動します...");
    },
    onError: (error) => {
      setIsResetting(false);
      console.error("Failed to reset app:", error);
      toast.error("アプリのリセットに失敗しました");
    },
  });

  const downloadLogFileMutation = api.settings.downloadLogFile.useMutation({
    onSuccess: (data) => {
      if (data.success) {
        toast.success("ログファイルを保存しました");
      }
    },
    onError: () => {
      toast.error("ログファイルの保存に失敗しました");
    },
  });

  const openFolderMutation = api.settings.openFolder.useMutation({
    onSuccess: (data) => {
      if (!data.success && data.error) {
        toast.error(`フォルダを開けませんでした: ${data.error}`);
      }
    },
    onError: (error) => {
      toast.error(`フォルダを開けませんでした: ${error.message}`);
    },
  });

  const showFileInFolderMutation = api.settings.showFileInFolder.useMutation({
    onError: (error) => {
      toast.error(`ファイルの場所を開けませんでした: ${error.message}`);
    },
  });

  const resetAllPresetsMutation = api.settings.resetAllPresetsToDefault.useMutation({
    onMutate: () => {
      setIsResettingPresets(true);
    },
    onSuccess: () => {
      toast.success("プリセットをデフォルトにリセットしました");
      utils.settings.getPresetConfig.invalidate();
      setIsResettingPresets(false);
      setShowResetPresetsConfirm(false);
    },
    onError: (error) => {
      setIsResettingPresets(false);
      console.error("Failed to reset presets:", error);
      toast.error("プリセットのリセットに失敗しました");
    },
  });

  // Preference handlers
  const handleLaunchAtLoginChange = (checked: boolean) => {
    updatePreferencesMutation.mutate({
      launchAtLogin: checked,
    });
  };

  const handleSoundEnabledChange = (checked: boolean) => {
    updatePreferencesMutation.mutate({
      soundEnabled: checked,
    });
  };

  const handleMuteWhileRecordingChange = (checked: boolean) => {
    updatePreferencesMutation.mutate({
      muteWhileRecording: checked,
    });
  };

  const handleAutoPasteEnabledChange = (checked: boolean) => {
    updatePreferencesMutation.mutate({
      autoPasteEnabled: checked,
    });
  };

  const handleShowStatusBarChange = (checked: boolean) => {
    updatePreferencesMutation.mutate({
      showStatusBar: checked,
    });
  };

  const handleOpenDataFolder = () => {
    if (dataPathQuery.data) {
      openFolderMutation.mutate({ path: dataPathQuery.data });
    }
  };

  const handleShowLogFile = () => {
    if (logFilePathQuery.data) {
      showFileInFolderMutation.mutate({ path: logFilePathQuery.data });
    }
  };

  const launchAtLogin = preferencesQuery.data?.launchAtLogin ?? true;
  const soundEnabled = preferencesQuery.data?.soundEnabled ?? true;
  const muteWhileRecording = preferencesQuery.data?.muteWhileRecording ?? true;
  const autoPasteEnabled = preferencesQuery.data?.autoPasteEnabled ?? true;
  const showStatusBar = preferencesQuery.data?.showStatusBar ?? true;

  // Permission status
  const microphoneGranted = permissionsQuery.data?.microphone ?? false;
  const accessibilityGranted = permissionsQuery.data?.accessibility ?? false;

  return (
    <div className="container mx-auto p-6 max-w-5xl">
      {/* Header Section */}
      <div className="mb-8">
        <h1 className="text-xl font-bold">環境設定</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          アプリケーションの動作と外観をカスタマイズします
        </p>
      </div>

      <div className="space-y-6">
        {/* Permissions Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>システム権限</CardTitle>
                <CardDescription>
                  surasuraが正常に動作するために必要な権限です
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  await permissionsQuery.refetch();
                  toast.success("権限の状態を更新しました");
                }}
                disabled={permissionsQuery.isFetching}
              >
                <RefreshCw
                  className={`h-4 w-4 mr-1.5 ${permissionsQuery.isFetching ? "animate-spin" : ""}`}
                />
                状態を更新
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Microphone Permission */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {microphoneGranted ? (
                  <CheckCircle className="h-5 w-5 text-green-500" />
                ) : (
                  <XCircle className="h-5 w-5 text-destructive" />
                )}
                <div className="space-y-1">
                  <Label className="text-base font-medium text-foreground">
                    マイクへのアクセス
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    音声入力に必要です
                  </p>
                </div>
              </div>
              {microphoneGranted ? (
                <span className="text-sm text-green-600">許可済み</span>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => requestMicrophoneMutation.mutate()}
                  disabled={requestMicrophoneMutation.isPending}
                >
                  許可する
                </Button>
              )}
            </div>

            {/* Accessibility Permission (macOS only) */}
            {isMac && (
              <>
                <Separator />
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {accessibilityGranted ? (
                      <CheckCircle className="h-5 w-5 text-green-500" />
                    ) : (
                      <XCircle className="h-5 w-5 text-destructive" />
                    )}
                    <div className="space-y-1">
                      <Label className="text-base font-medium text-foreground">
                        アクセシビリティ
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        自動ペースト機能に必要です
                      </p>
                    </div>
                  </div>
                  {accessibilityGranted ? (
                    <span className="text-sm text-green-600">許可済み</span>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openAccessibilitySettingsMutation.mutate()}
                      disabled={openAccessibilitySettingsMutation.isPending}
                    >
                      <ExternalLink className="h-4 w-4 mr-1" />
                      設定を開く
                    </Button>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* General Settings Card */}
        <Card>
          <CardContent className="space-y-4">
            {/* Launch at Login Section */}
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label className="text-base font-medium text-foreground">
                  ログイン時に起動
                </Label>
                <p className="text-xs text-muted-foreground">
                  ログイン時にアプリケーションを自動的に起動します
                </p>
              </div>
              <Switch
                checked={launchAtLogin}
                onCheckedChange={handleLaunchAtLoginChange}
                disabled={updatePreferencesMutation.isPending}
              />
            </div>

            <Separator />

            {/* Sound Enabled Section */}
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label className="text-base font-medium text-foreground">
                  効果音
                </Label>
                <p className="text-xs text-muted-foreground">
                  録音開始・停止・ペースト時に効果音を再生します
                </p>
              </div>
              <Switch
                checked={soundEnabled}
                onCheckedChange={handleSoundEnabledChange}
                disabled={updatePreferencesMutation.isPending}
              />
            </div>

            <Separator />

            {/* 録音中にほかの音を消す */}
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label className="text-base font-medium text-foreground">
                  録音中はほかの音を消す
                </Label>
                <p className="text-xs text-muted-foreground">
                  話している間、音楽・動画・ミーティングの相手の声など、ほかのアプリの音を一時的に消します。オフにすると音は消えませんが、スピーカーから出た音がマイクに入り、文字起こしに混ざることがあります
                </p>
              </div>
              <Switch
                checked={muteWhileRecording}
                onCheckedChange={handleMuteWhileRecordingChange}
                disabled={updatePreferencesMutation.isPending}
              />
            </div>

            <Separator />

            {/* Auto Paste Section */}
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label className="text-base font-medium text-foreground">
                  自動ペースト
                </Label>
                <p className="text-xs text-muted-foreground">
                  テキスト入力欄にカーソルがある場合、文字起こし結果を自動的にペーストします。オフの場合は常にポップアップで結果を表示します
                </p>
              </div>
              <Switch
                checked={autoPasteEnabled}
                onCheckedChange={handleAutoPasteEnabledChange}
                disabled={updatePreferencesMutation.isPending}
              />
            </div>

            <Separator />

            {/* Theme Section */}
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label className="text-base font-medium text-foreground">
                  テーマ
                </Label>
                <p className="text-xs text-muted-foreground">
                  お好みのカラースキームを選択してください
                </p>
              </div>
              <ThemeToggle />
            </div>
          </CardContent>
        </Card>

        {/* ステータスバー */}
        <Card>
          <CardHeader>
            <CardTitle>ステータスバー</CardTitle>
            <CardDescription>
              画面に出ている小さなバー（録音の状態を示し、クリックで録音を始められます）
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label className="text-base font-medium text-foreground">
                  常に表示する
                </Label>
                <p className="text-xs text-muted-foreground">
                  オフにすると、録音中と処理中だけ表示します。ショートカットだけで使う場合に向いています
                </p>
              </div>
              <Switch
                checked={showStatusBar}
                onCheckedChange={handleShowStatusBarChange}
                disabled={updatePreferencesMutation.isPending}
              />
            </div>

            <Separator />

            <div className="flex items-center justify-between gap-4">
              <div className="space-y-1">
                <Label className="text-base font-medium text-foreground">
                  位置
                </Label>
                <p className="text-xs text-muted-foreground">
                  {statusBar.editing
                    ? "編集中です。画面上の青い枠のバーを動かして、「完了」を押してください"
                    : statusBar.position
                      ? "移動済みです。「位置を変更」を押すと、バーをつかんで動かせるようになります"
                      : "既定の位置（画面下の中央）です。「位置を変更」を押すと、バーをつかんで動かせるようになります"}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                {statusBar.editing ? (
                  <Button variant="outline" size="sm" disabled>
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                    編集中
                  </Button>
                ) : (
                  <>
                    {statusBar.position && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => finishPositionEditMutation.mutate({ position: null })}
                        disabled={finishPositionEditMutation.isPending}
                      >
                        <RotateCcw className="h-4 w-4 mr-1.5" />
                        既定に戻す
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => startPositionEditMutation.mutate()}
                      disabled={startPositionEditMutation.isPending}
                    >
                      <Move className="h-4 w-4 mr-1.5" />
                      位置を変更
                    </Button>
                  </>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Advanced Settings Card */}
        <Card>
          <CardHeader>
            <CardTitle>詳細設定</CardTitle>
            <CardDescription>高度な設定オプション</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="data-location">データの保存場所</Label>
              <div className="flex gap-2">
                <Input
                  id="data-location"
                  value={dataPathQuery.data || "読み込み中..."}
                  disabled
                  className="cursor-default flex-1"
                />
                <Button
                  variant="outline"
                  size="icon"
                  onClick={handleOpenDataFolder}
                  disabled={!dataPathQuery.data}
                  title="フォルダを開く"
                >
                  <FolderOpen className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="log-location">ログファイルの場所</Label>
              <div className="flex gap-2">
                <Input
                  id="log-location"
                  value={logFilePathQuery.data || "読み込み中..."}
                  disabled
                  className="cursor-default flex-1"
                />
                <Button
                  variant="outline"
                  size="icon"
                  onClick={handleShowLogFile}
                  disabled={!logFilePathQuery.data}
                  title="Finderで表示"
                >
                  <FolderOpen className="h-4 w-4" />
                </Button>
                <Button
                  variant="outline"
                  onClick={() => downloadLogFileMutation.mutate()}
                  disabled={downloadLogFileMutation.isPending}
                >
                  ダウンロード
                </Button>
              </div>
            </div>

            <Separator />

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Sparkles className="h-5 w-5 text-muted-foreground" />
                <div className="space-y-1">
                  <Label className="text-base font-medium text-foreground">
                    プリセットをリセット
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    すべてのプリセットをデフォルトに戻します
                  </p>
                </div>
              </div>
              <AlertDialog open={showResetPresetsConfirm} onOpenChange={setShowResetPresetsConfirm}>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={isResettingPresets}
                  >
                    {isResettingPresets ? (
                      <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                    ) : (
                      <RotateCcw className="h-4 w-4 mr-1.5" />
                    )}
                    リセット
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>すべてのプリセットをリセット</AlertDialogTitle>
                    <AlertDialogDescription>
                      すべてのプリセットをデフォルトに戻します。
                      <br /><br />
                      現在のプリセット設定はすべて失われ、デフォルトの4つのプリセット（標準、カジュアル、即時回答、翻訳）に置き換わります。
                      <br /><br />
                      この操作は取り消せません。よろしいですか？
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>キャンセル</AlertDialogCancel>
                    <AlertDialogAction onClick={() => resetAllPresetsMutation.mutate()}>
                      リセットする
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </CardContent>
        </Card>

        {/* Danger Zone Card */}
        <Card className="border-destructive/50">
          <CardHeader>
            <CardTitle className="text-destructive">危険な操作</CardTitle>
            <CardDescription>
              この操作は元に戻せません。すべてのデータが削除されます
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <Label htmlFor="reset-app">アプリをリセット</Label>
                  <p className="text-sm text-muted-foreground">
                    すべてのデータを削除して初期状態に戻します
                  </p>
                </div>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      variant="destructive"
                      disabled={isResetting}
                      id="reset-app"
                    >
                      リセット
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>本当にリセットしますか？</AlertDialogTitle>
                      <AlertDialogDescription>
                        この操作は元に戻せません。以下のデータがすべて削除されます：
                        <ul className="list-disc list-inside mt-2">
                          <li>すべての文字起こし履歴</li>
                          <li>辞書データ</li>
                          <li>すべての設定</li>
                          <li>ログファイル</li>
                        </ul>
                        <br />
                        アプリは初期状態で再起動されます。
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>キャンセル</AlertDialogCancel>
                      <Button
                        variant="destructive"
                        onClick={() => resetAppMutation.mutate()}
                      >
                        すべて削除する
                      </Button>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
