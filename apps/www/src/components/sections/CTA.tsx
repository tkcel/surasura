import Link from "next/link";
import { BookOpen } from "lucide-react";
import { DownloadButtons } from "../DownloadButtons";

export function CTA() {
  return (
    <section className="bg-nm-surface pb-24 md:pb-32">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl bg-nm-surface px-6 py-14 text-center shadow-nm-raised-lg md:px-16 md:py-20">
          <img
            src="/nyoro.svg"
            alt=""
            className="pointer-events-none absolute -right-40 -top-24 w-[520px] opacity-15"
          />
          <div className="relative">
            <h2 className="mb-4 text-3xl font-bold tracking-tight text-gray-900 md:text-4xl">
              キーボードを手放そう。
            </h2>
            <p className="mx-auto mb-9 max-w-xl text-gray-500 sm:text-lg">
              あなたは「<span className="font-brand">surasura</span>」話すだけ。インストールして API
              キーを入れたら、すぐに使えます。
            </p>
            <DownloadButtons />
            <Link
              href="/docs"
              className="group mt-7 inline-flex items-center gap-2 text-sm font-semibold text-primary-600 hover:text-primary-700"
            >
              <BookOpen size={17} className="transition-transform group-hover:scale-110" />
              使い方ガイドを見る
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
