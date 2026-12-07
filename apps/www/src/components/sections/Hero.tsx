"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Copy } from "lucide-react";
import { RELEASE_VERSION } from "../../constants/release";
import { DownloadButtons } from "../DownloadButtons";
import { HeroDemo } from "./HeroDemo";

const BREW_COMMAND =
  "brew tap tkcel/surasura https://github.com/tkcel/surasura && brew install --cask surasura";

const points = ["月額料金なし", "macOS / Windows", "ソースコード公開"];

export function Hero() {
  const [copiedBrew, setCopiedBrew] = useState(false);

  const handleCopyBrew = () => {
    navigator.clipboard.writeText(BREW_COMMAND);
    setCopiedBrew(true);
    setTimeout(() => setCopiedBrew(false), 2000);
  };

  return (
    <section className="relative overflow-hidden bg-nm-surface pt-28 pb-20 md:pt-36 md:pb-28">
      {/* ドットパターン背景 */}
      <div
        className="absolute inset-0 opacity-40"
        style={{
          backgroundImage: "radial-gradient(circle, #94a3b8 1px, transparent 1px)",
          backgroundSize: "24px 24px",
          maskImage: "linear-gradient(to bottom, black 40%, transparent 100%)",
        }}
      />
      <img src="/nyoro.svg" alt="" className="absolute -top-10 -left-48 w-[720px] opacity-20" />
      <img
        src="/nyoro.svg"
        alt=""
        className="absolute -bottom-24 -right-48 w-[720px] scale-x-[-1] opacity-15"
      />

      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-14">
        <div className="min-w-0 text-center lg:text-left">
          <Link
            href={`/releases/v${RELEASE_VERSION}`}
            className="group mb-6 inline-flex items-center gap-2 rounded-full bg-nm-surface py-1.5 pl-1.5 pr-3.5 text-xs font-semibold text-gray-600 shadow-nm-raised-sm transition-shadow hover:shadow-nm-raised-md"
          >
            <span className="rounded-full bg-primary-600 px-2 py-0.5 text-white">v{RELEASE_VERSION}</span>
            スーパーモードを追加しました
            <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
          </Link>

          <p className="mb-3 text-sm font-semibold tracking-wide text-primary-600">
            AI 音声入力アプリ <span className="font-brand text-base">surasura</span>
          </p>

          <h1 className="mb-6 text-[2.5rem] font-bold leading-[1.2] tracking-tight text-gray-900 sm:text-5xl md:text-6xl md:leading-[1.15]">
            話すだけで、
            <br />
            <span className="bg-gradient-to-r from-primary-600 to-accent-500 bg-clip-text text-transparent">
              整った文章
            </span>
            に。
          </h1>

          <p className="mx-auto mb-8 max-w-xl text-base leading-relaxed text-gray-600 sm:text-lg lg:mx-0">
            キーを押して話すと、AI が「えーっと」を取り除き、句読点や書式を整えて、
            いま開いているアプリにそのまま入力します。メールも、Slack も、AI チャットも。
          </p>

          <div id="download" className="scroll-mt-28">
            <DownloadButtons align="start" />
          </div>

          <ul className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm text-gray-500 lg:justify-start">
            {points.map((point) => (
              <li key={point} className="inline-flex items-center gap-1.5">
                <Check size={15} className="text-accent-500" strokeWidth={3} />
                {point}
              </li>
            ))}
          </ul>

          <div className="mt-6 flex flex-col items-center gap-3 text-sm lg:items-start">
            <button
              onClick={handleCopyBrew}
              title="コマンドをコピー"
              className="group inline-flex max-w-full items-center gap-2 rounded-xl bg-gray-900 px-3.5 py-2 font-mono text-xs text-gray-300 transition-colors hover:bg-gray-800"
            >
              <span className="select-none text-gray-500">$</span>
              <span className="max-w-[14rem] truncate sm:max-w-xs">{BREW_COMMAND}</span>
              {copiedBrew ? (
                <Check size={13} className="shrink-0 text-green-400" />
              ) : (
                <Copy size={13} className="shrink-0 text-gray-500 group-hover:text-gray-300" />
              )}
              <span className="sr-only">
                {copiedBrew ? "コピーしました" : "Homebrew のインストールコマンドをコピー"}
              </span>
            </button>
            <p className="text-xs text-gray-400">
              macOS 12 以降 / Windows 10 以降 ・ 利用には OpenAI の API キーが必要です
            </p>
          </div>
        </div>

        <div className="min-w-0">
          <HeroDemo />
        </div>
      </div>
    </section>
  );
}
