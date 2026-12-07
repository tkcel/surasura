import type { Metadata } from "next";
import "./globals.css";

const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://sura2.net";

export const metadata: Metadata = {
  metadataBase: new URL(baseUrl),
  title: "surasura - AI音声入力アプリ",
  description:
    "surasura は、話した言葉を AI が整えて、どのアプリにもそのまま入力する音声入力アプリ。文章を選んで話すだけで書き換えや調べものができるスーパーモードも搭載。macOS / Windows 対応、月額料金なし。",
  keywords:
    "音声入力,AI,文字起こし,ディクテーション,GPT,OpenAI,スーパーモード,macOS,Windows,月額無料",
  openGraph: {
    title: "surasura - AI音声入力アプリ",
    description:
      "話すだけで、整った文章に。話した言葉を AI が整えて、どのアプリにもそのまま入力します。月額料金なし。",
    type: "website",
    url: baseUrl,
    siteName: "surasura",
    images: [
      {
        url: `${baseUrl}/ogp.png`,
        width: 1200,
        height: 630,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "surasura - AI音声入力アプリ",
    description:
      "話すだけで、整った文章に。話した言葉を AI が整えて、どのアプリにもそのまま入力します。月額料金なし。",
    images: [`${baseUrl}/ogp.png`],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ja">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <link rel="icon" type="image/svg+xml" href="/logo.svg" />
      </head>
      <body>{children}</body>
    </html>
  );
}
