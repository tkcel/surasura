"use client";

import { useState } from "react";
import { Apple, Check, Cpu, Loader2, Monitor, X } from "lucide-react";
import { DOWNLOAD_URLS } from "../constants/release";
import { useIsMac } from "../hooks/useIsMac";
import { useReleaseAvailability } from "../hooks/useReleaseAvailability";

function startDownload(url: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = "";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

const PRIMARY =
  "bg-primary-600 text-white hover:bg-primary-700 active:bg-primary-800 shadow-lg shadow-primary-600/25 hover:shadow-xl hover:shadow-primary-600/30";
const SECONDARY =
  "bg-nm-surface text-gray-700 shadow-nm-raised-sm hover:shadow-nm-raised-md active:shadow-nm-inset-sm";
const DISABLED = "bg-nm-surface text-gray-400 shadow-nm-inset-sm";
const BASE =
  "group inline-flex w-full sm:w-auto items-center justify-center gap-2.5 px-7 py-3.5 font-semibold rounded-2xl transition-all duration-200";

/** macOS 版・Windows 版のダウンロードボタン。見ている端末に合うほうを目立たせる */
export function DownloadButtons({ align = "center" }: { align?: "center" | "start" }) {
  const [showMacModal, setShowMacModal] = useState(false);
  const [downloadingMac, setDownloadingMac] = useState<"arm" | "intel" | null>(null);
  const isMac = useIsMac();
  const { isAvailable, isLoading } = useReleaseAvailability();

  const handleMacDownload = (type: "arm" | "intel", url: string) => {
    setDownloadingMac(type);
    startDownload(url);
    setTimeout(() => {
      setDownloadingMac(null);
      setShowMacModal(false);
    }, 3000);
  };

  const platforms = [
    { key: "mac", label: "macOS 版", icon: Apple, primary: isMac, onClick: () => setShowMacModal(true) },
    {
      key: "win",
      label: "Windows 版",
      icon: Monitor,
      primary: !isMac,
      onClick: () => startDownload(DOWNLOAD_URLS.windows),
    },
  ];
  // 見ている端末に合うほうを先に置く
  if (!isMac) platforms.reverse();

  return (
    <>
      <div
        className={`flex flex-col sm:flex-row items-stretch sm:items-center gap-3 ${
          align === "center" ? "justify-center" : "justify-center lg:justify-start"
        }`}
      >
        {platforms.map((platform) =>
          isLoading ? (
            <div key={platform.key} className={`${BASE} ${DISABLED}`}>
              <Loader2 size={20} className="animate-spin" />
              確認中...
            </div>
          ) : isAvailable ? (
            <button
              key={platform.key}
              onClick={platform.onClick}
              className={`${BASE} ${platform.primary ? PRIMARY : SECONDARY}`}
            >
              <platform.icon size={20} className="transition-transform group-hover:scale-110" />
              {platform.label}をダウンロード
            </button>
          ) : (
            <div key={platform.key} className={`${BASE} ${DISABLED} cursor-not-allowed`}>
              <platform.icon size={20} />
              {platform.label} 準備中
            </div>
          ),
        )}
      </div>

      {showMacModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          onClick={() => setShowMacModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Macの種類を選択"
            className="bg-nm-surface rounded-3xl p-8 max-w-md w-full text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-xl font-bold text-gray-900">Macの種類を選択</h3>
              <button
                onClick={() => setShowMacModal(false)}
                aria-label="閉じる"
                className="p-2 text-gray-400 hover:text-gray-600 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <p className="text-sm text-gray-500 mb-6">
              お使いのMacに合ったバージョンをダウンロードしてください。
            </p>

            <div className="space-y-3">
              {(
                [
                  { type: "arm", url: DOWNLOAD_URLS.macArm64, title: "Apple シリコン", note: "M1 / M2 / M3 / M4 搭載Mac", icon: Apple },
                  { type: "intel", url: DOWNLOAD_URLS.macX64, title: "Intel", note: "2020年以前のMac", icon: Cpu },
                ] as const
              ).map((option) => (
                <button
                  key={option.type}
                  onClick={() => handleMacDownload(option.type, option.url)}
                  disabled={downloadingMac === option.type}
                  className="w-full flex items-center gap-4 p-4 rounded-2xl bg-nm-surface shadow-nm-raised-sm hover:shadow-nm-raised-md active:shadow-nm-inset-sm transition-all duration-200 group text-left disabled:shadow-nm-inset-sm"
                >
                  <div className="w-12 h-12 bg-nm-surface shadow-nm-raised-sm rounded-xl flex items-center justify-center group-hover:shadow-nm-raised-md transition-all duration-200">
                    {downloadingMac === option.type ? (
                      <Check size={24} className="text-primary-600" />
                    ) : (
                      <option.icon size={24} className={option.type === "arm" ? "text-primary-600" : "text-gray-600"} />
                    )}
                  </div>
                  <div className="flex-1">
                    <p className="font-semibold text-gray-900">
                      {downloadingMac === option.type ? "ダウンロード開始!" : option.title}
                    </p>
                    <p className="text-sm text-gray-500">{option.note}</p>
                  </div>
                </button>
              ))}
            </div>

            <p className="mt-6 text-xs text-gray-400 text-center">
              わからない場合は「Apple シリコン」をお試しください
            </p>
          </div>
        </div>
      )}
    </>
  );
}
