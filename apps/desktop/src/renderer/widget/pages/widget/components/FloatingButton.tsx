import React, { useState, useRef, useEffect, useCallback } from "react";
import { Square, X, Sparkles, Play, MicOff } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Waveform } from "@/components/Waveform";
import { useRecording } from "@/hooks/useRecording";
import { api } from "@/trpc/react";
import { PresetMenu } from "../../../components/PresetMenu";
import { PRESET_COLORS, type PresetColorId } from "@/types/formatter";
import { useMouseEventCapture } from "../../../contexts/MouseEventContext";
import { type StatusBarPosition, statusBarPositionStyle } from "../../../lib/status-bar-position";

function getPresetColorClass(colorId: PresetColorId | undefined): string {
  const color = PRESET_COLORS.find((c) => c.id === colorId);
  return color?.class ?? "text-yellow-500";
}

function getPresetBgColorClass(colorId: PresetColorId | undefined): string {
  const colorMap: Record<string, string> = {
    yellow: "bg-yellow-500",
    blue: "bg-blue-500",
    green: "bg-green-500",
    red: "bg-red-500",
    purple: "bg-purple-500",
    orange: "bg-orange-500",
  };
  return colorMap[colorId ?? ""] ?? "bg-white";
}

// 録音中の停止ボタンをプリセットの色に合わせる（Tailwind が拾えるよう完全なクラス名で持つ）
const STOP_BUTTON_COLORS: Record<string, { button: string; icon: string }> = {
  yellow: { button: "bg-yellow-500/20 hover:bg-yellow-500/40 active:bg-yellow-500/60", icon: "text-yellow-500 fill-yellow-500" },
  blue: { button: "bg-blue-500/20 hover:bg-blue-500/40 active:bg-blue-500/60", icon: "text-blue-500 fill-blue-500" },
  green: { button: "bg-green-500/20 hover:bg-green-500/40 active:bg-green-500/60", icon: "text-green-500 fill-green-500" },
  red: { button: "bg-red-500/20 hover:bg-red-500/40 active:bg-red-500/60", icon: "text-red-500 fill-red-500" },
  purple: { button: "bg-purple-500/20 hover:bg-purple-500/40 active:bg-purple-500/60", icon: "text-purple-500 fill-purple-500" },
  orange: { button: "bg-orange-500/20 hover:bg-orange-500/40 active:bg-orange-500/60", icon: "text-orange-500 fill-orange-500" },
};
const DEFAULT_STOP_BUTTON_COLOR = { button: "bg-white/20 hover:bg-white/40 active:bg-white/60", icon: "text-white fill-white" };

// スーパーモード中: 黒地に、下から紫がにじむグラデーション
const EDITING_BACKGROUND =
  "radial-gradient(90% 160% at 50% 135%, rgba(168,85,247,0.75) 0%, rgba(124,58,237,0.38) 38%, rgba(76,29,149,0.12) 62%, rgba(0,0,0,0) 80%), linear-gradient(90deg, rgba(10,6,20,0.94) 0%, rgba(24,12,48,0.94) 50%, rgba(10,6,20,0.94) 100%)";
// 編集中の波形は、中央が明るい紫のグラデーションにする
const EDITING_BAR_COLORS = [
  "bg-violet-500", "bg-violet-400", "bg-purple-400", "bg-fuchsia-400", "bg-fuchsia-300", "bg-pink-300",
  "bg-pink-300", "bg-fuchsia-300", "bg-fuchsia-400", "bg-purple-400", "bg-violet-400", "bg-violet-500",
];

const NUM_WAVEFORM_BARS = 12;
const HOVER_DEBOUNCE_MS = 100;

const StopButton: React.FC<{
  onClick: (e: React.MouseEvent) => void;
  colorId?: PresetColorId;
}> = ({ onClick, colorId }) => {
  const color = STOP_BUTTON_COLORS[colorId ?? ""] ?? DEFAULT_STOP_BUTTON_COLOR;
  return (
    <button
      onClick={onClick}
      className={`flex items-center justify-center w-[28px] h-[18px] rounded ${color.button} transition-colors cursor-pointer`}
      aria-label="Stop recording"
    >
      <Square className={`w-[10px] h-[10px] ${color.icon}`} />
    </button>
  );
};

const CancelButton: React.FC<{ onClick: (e: React.MouseEvent) => void }> = ({
  onClick,
}) => (
  <button
    onClick={onClick}
    className="flex items-center justify-center w-[20px] h-[20px] rounded transition-colors hover:bg-white/10 cursor-pointer"
    aria-label="Cancel recording"
  >
    <X className="w-[12px] h-[12px] text-gray-400" />
  </button>
);

const ProcessingIndicator: React.FC<{ colorId?: PresetColorId; barColors?: string[] }> = ({ colorId, barColors }) => {
  const bgColor = getPresetBgColorClass(colorId);
  return (
    <div className="flex gap-[1px] items-center justify-center flex-1 h-full">
      {Array.from({ length: NUM_WAVEFORM_BARS }).map((_, index) => (
        <motion.div
          key={index}
          className={`w-[2px] ${barColors?.[index % barColors.length] ?? bgColor} rounded-full`}
          style={{ height: "20%" }}
          animate={{
            height: ["20%", "60%", "20%"],
          }}
          transition={{
            duration: 0.4,
            ease: "easeInOut",
            repeat: Infinity,
            repeatDelay: 0.6,
            delay: index * 0.08,
          }}
        />
      ))}
    </div>
  );
};

const WaveformVisualization: React.FC<{
  isRecording: boolean;
  voiceDetected: boolean;
  /** 全バー共通の色、またはバーごとの色 */
  colorClass?: string | string[];
}> = ({ isRecording, voiceDetected, colorClass }) => (
  <>
    {Array.from({ length: NUM_WAVEFORM_BARS }).map((_, index) => (
      <Waveform
        key={index}
        index={index}
        isRecording={isRecording}
        voiceDetected={voiceDetected}
        baseHeight={60}
        silentHeight={20}
        colorClass={Array.isArray(colorClass) ? colorClass[index % colorClass.length] : colorClass}
      />
    ))}
  </>
);

interface FloatingButtonProps {
  /** 置く位置。null は既定（画面下の中央） */
  position?: StatusBarPosition | null;
  /** 常に出すか。false のときは、録音中と処理中だけ出す */
  alwaysVisible?: boolean;
  /** 位置の編集モード中。バーの代わりに編集用の見本を出すので、バーは隠す */
  editingPosition?: boolean;
}

export const FloatingButton: React.FC<FloatingButtonProps> = ({
  position = null,
  alwaysVisible = true,
  editingPosition = false,
}) => {
  const [isHovered, setIsHovered] = useState(false);
  const [showPresetMenu, setShowPresetMenu] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ x: 0, y: 0 });
  const [menuPlacement, setMenuPlacement] = useState<"above" | "below">("above");
  const leaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const { enableCapture, disableCapture, forceDisable } = useMouseEventCapture();

  const { data: presetConfig } = api.settings.getPresetConfig.useQuery();
  const { data: activePreset } = api.settings.getActivePreset.useQuery();
  const presets = presetConfig?.presets ?? [];
  const hasPresets = presets.length > 0;

  const {
    recordingStatus,
    stopRecording,
    cancelRecording,
    voiceDetected,
    captureState,
    startRecording,
  } = useRecording();

  const isIdle = recordingStatus.state === "idle";
  const isRecording =
    recordingStatus.state === "recording" ||
    recordingStatus.state === "starting";
  const isStopping = recordingStatus.state === "stopping";
  // スーパーモード: 話している間も、考えている間も、バーを紫でそろえる
  const isSuper = recordingStatus.mode === "selection-edit" && (isRecording || isStopping);
  const isEditing = isSuper && isRecording;
  const isHandsFreeMode = recordingStatus.mode === "hands-free";

  const clearLeaveTimeout = useCallback(() => {
    if (leaveTimeoutRef.current) {
      clearTimeout(leaveTimeoutRef.current);
      leaveTimeoutRef.current = null;
    }
  }, []);

  // 待機中に隠す設定のとき、または位置の編集中は、バーを出さない
  const hidden = editingPosition || (!alwaysVisible && isIdle);
  useEffect(() => {
    if (!hidden) return;
    setIsHovered(false);
    setShowPresetMenu(false);
  }, [hidden]);

  // Capture enabled when hovering or preset menu is open
  const captureEnabled = !hidden && (showPresetMenu || isHovered);

  // Sync capture state
  useEffect(() => {
    if (captureEnabled) {
      enableCapture();
    } else {
      disableCapture();
    }
  }, [captureEnabled, enableCapture, disableCapture]);

  // Keep resetting failsafe timer while capture is enabled
  useEffect(() => {
    if (!captureEnabled) return;

    const interval = setInterval(() => {
      enableCapture();
    }, 2000);

    return () => clearInterval(interval);
  }, [captureEnabled, enableCapture]);

  // Handle recording state changes - only close preset menu
  const prevRecordingStateRef = useRef(recordingStatus.state);
  useEffect(() => {
    const prevState = prevRecordingStateRef.current;
    const currentState = recordingStatus.state;
    prevRecordingStateRef.current = currentState;

    if (prevState !== currentState) {
      console.log(`[FloatingButton] State change: ${prevState} -> ${currentState}`);
      setShowPresetMenu(false);

      // Reset hover when going to idle (recording finished)
      if (currentState === "idle") {
        setIsHovered(false);
      }
    }
  }, [recordingStatus.state]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      clearLeaveTimeout();
      forceDisable();
    };
  }, [clearLeaveTimeout, forceDisable]);

  const handleButtonClick = useCallback(
    async (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();

      if (isIdle) {
        setIsHovered(false);
        forceDisable();
        await startRecording();
      }
    },
    [isIdle, startRecording, forceDisable]
  );

  const handleStopClick = useCallback(
    async (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsHovered(false);
      forceDisable();
      await stopRecording();
    },
    [stopRecording, forceDisable]
  );

  const handleCancelClick = useCallback(
    async (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsHovered(false);
      forceDisable();
      await cancelRecording();
    },
    [cancelRecording, forceDisable]
  );

  const handleContextMenu = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();

      // Only in idle state
      if (!isIdle) return;
      if (!hasPresets || presets.length === 0) return;

      // バーが画面の上半分にあるときは、メニューを下に開く（上に開くと画面の外へ出る）
      const below = e.clientY < window.innerHeight / 2;
      setMenuPlacement(below ? "below" : "above");
      setMenuPosition({
        x: Math.min(Math.max(e.clientX, 100), Math.max(100, window.innerWidth - 100)),
        y: below ? e.clientY + 10 : e.clientY - 10,
      });
      setShowPresetMenu(true);
    },
    [isIdle, hasPresets, presets.length]
  );

  const handleClosePresetMenu = useCallback(() => {
    clearLeaveTimeout();
    setShowPresetMenu(false);
    setIsHovered(false);
    forceDisable();
  }, [clearLeaveTimeout, forceDisable]);

  const handleMouseEnter = useCallback(() => {
    clearLeaveTimeout();
    setIsHovered(true);
  }, [clearLeaveTimeout]);

  const handleMouseLeave = useCallback(() => {
    if (showPresetMenu) return;

    clearLeaveTimeout();
    leaveTimeoutRef.current = setTimeout(() => {
      setIsHovered(false);
    }, HOVER_DEBOUNCE_MS);
  }, [showPresetMenu, clearLeaveTimeout]);

  const expanded = isRecording || isStopping || isHovered;

  // Show pointer cursor when clickable
  const isClickable = expanded && (isIdle || ((isHandsFreeMode || isEditing) && isRecording));

  const getWidthStyle = (): { width: string } | undefined => {
    if (!expanded) return { width: "48px" };
    if (isEditing) return { width: captureState === "failed" ? "220px" : "148px" };
    if (captureState === "failed" && isRecording) return { width: "150px" };
    if (isRecording) return { width: isHandsFreeMode ? "120px" : "72px" };
    if (isStopping) return { width: "120px" };
    return undefined;
  };

  const contentVariants = {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
  };

  // 録音中の波形と停止ボタンは、使っているプリセットの色にする
  const recordingColorClass = getPresetBgColorClass(activePreset?.color);

  // バーには状態の文字を出さない（読み上げ用にだけ残す）。マイクの失敗だけは見える形で知らせる
  const statusText = captureState === "receiving" ? "録音中" : captureState === "failed" ? "マイク接続失敗" : "マイク準備中";
  const recordingLabel = captureState === "failed" ? (
    <span role="status" className="mx-1 flex shrink-0 items-center gap-1 text-[10px] text-amber-300">
      <MicOff aria-hidden="true" className="size-3" />
      マイク接続失敗
    </span>
  ) : (
    <span role="status" className="sr-only">{statusText}</span>
  );

  const renderWidgetContent = () => {
    if (!expanded) return null;

    if (isEditing) {
      return (
        <div key="selection-edit" className="flex h-full w-full items-center text-white">
          {/* ふつうの録音（ハンズフリー）と同じく、左に取り消し、右に停止 */}
          <div className="ml-2 flex h-full items-center">
            <CancelButton onClick={handleCancelClick} />
          </div>
          <div className="flex h-full flex-1 items-center justify-center gap-2">
            <Sparkles aria-hidden="true" className="size-3 text-fuchsia-200 drop-shadow-[0_0_4px_rgba(232,121,249,0.8)]" />
            {captureState === "failed" ? recordingLabel : (
              <span role="status" className="sr-only">{`スーパーモード ${statusText}`}</span>
            )}
            <div className="flex h-full items-center gap-px">
              <WaveformVisualization isRecording={isRecording} voiceDetected={voiceDetected} colorClass={EDITING_BAR_COLORS} />
            </div>
          </div>
          <div className="mr-2 flex h-full items-center">
            <StopButton onClick={handleStopClick} colorId="purple" />
          </div>
        </div>
      );
    }

    if (isStopping) {
      return (
        <motion.div
          key="stopping"
          variants={contentVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          transition={{ duration: 0.15 }}
          className="flex h-full w-full justify-center items-center"
        >
          <ProcessingIndicator colorId={activePreset?.color} barColors={isSuper ? EDITING_BAR_COLORS : undefined} />
        </motion.div>
      );
    }

    if (isRecording && isHandsFreeMode) {
      return (
        <motion.div
          key="recording-handsfree"
          variants={contentVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          transition={{ duration: 0.15 }}
          className="flex h-full w-full"
        >
          <div className="h-full items-center flex ml-2">
            <CancelButton onClick={handleCancelClick} />
          </div>
          <div className="justify-center items-center flex flex-1 gap-[1px]">
            {recordingLabel}
            <WaveformVisualization
              isRecording={isRecording}
              voiceDetected={voiceDetected}
              colorClass={recordingColorClass}
            />
          </div>
          <div className="h-full items-center flex mr-2">
            <StopButton onClick={handleStopClick} colorId={activePreset?.color} />
          </div>
        </motion.div>
      );
    }

    if (isRecording) {
      return (
        <motion.div
          key="recording"
          variants={contentVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          transition={{ duration: 0.15 }}
          className="justify-center items-center flex flex-1 gap-[1px] h-full"
        >
          {recordingLabel}
          <WaveformVisualization
            isRecording={isRecording}
            voiceDetected={voiceDetected}
            colorClass={recordingColorClass}
          />
        </motion.div>
      );
    }

    return (
      <motion.button
        key="idle"
        variants={contentVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        transition={{ duration: 0.15 }}
        className="items-center flex h-full px-4 gap-2.5 cursor-pointer"
        role="button"
        onClick={handleButtonClick}
      >
        {hasPresets && activePreset && (
          <div className="flex items-center gap-1 text-xs text-white/70">
            <Sparkles
              className={`w-3 h-3 ${getPresetColorClass(activePreset.color)}`}
            />
            <span className="truncate">{activePreset.name}</span>
          </div>
        )}
        <Play className="w-3 h-3 text-white fill-white" />
      </motion.button>
    );
  };

  return (
    <>
      {!hidden && (
      <div
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onContextMenu={handleContextMenu}
        className={`
          transition-all duration-200 ease-in-out
          ${expanded ? "h-[24px]" : "h-[8px]"}
          ${isSuper ? "ring-violet-400/50 shadow-[0px_0px_14px_0px_rgba(139,92,246,0.45)]" : "bg-black/70 ring-black/60 shadow-[0px_0px_15px_0px_rgba(0,0,0,0.40)]"} rounded-[24px] backdrop-blur-md ring-[1px]
          before:content-[''] before:absolute before:inset-[1px] before:rounded-[23px] before:outline before:outline-white/15 before:pointer-events-none
          ${position ? "" : "mb-2"} select-none ${isClickable ? "cursor-pointer" : "cursor-default"}
        `}
        style={{
          pointerEvents: "auto",
          ...getWidthStyle(),
          ...(isSuper && { background: EDITING_BACKGROUND }),
          ...(position && statusBarPositionStyle(position)),
        }}
      >
        {expanded && (
          <AnimatePresence mode="wait">
            {renderWidgetContent()}
          </AnimatePresence>
        )}
      </div>
      )}

      {!hidden && showPresetMenu && presets.length > 0 && (
        <PresetMenu
          presets={presets}
          activePresetId={activePreset?.id ?? null}
          onClose={handleClosePresetMenu}
          position={menuPosition}
          placement={menuPlacement}
        />
      )}
    </>
  );
};
