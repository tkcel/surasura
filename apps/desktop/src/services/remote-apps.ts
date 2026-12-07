import type { GetAccessibilityContextResult } from "@surasura/types";

// 遠隔操作アプリ・仮想マシン。これらのウィンドウは「相手の画面を映した絵」で、
// 相手側の入力欄にカーソルがあっても、こちらの OS からは入力欄として見えない。
// そのため「入力欄にフォーカスがあるか」の確認を飛ばして貼り付ける。

const BUNDLE_IDS = [
  "com.p5sys.jump.", // Jump Desktop
  "com.microsoft.rdc.", // Microsoft Remote Desktop / Windows App
  "com.apple.screensharing", // 画面共有
  "com.apple.remotedesktop", // Apple Remote Desktop
  "com.teamviewer.",
  "com.philandro.anydesk",
  "com.carriez.rustdesk",
  "com.splashtop.",
  "com.realvnc.",
  "com.nomachine.",
  "com.citrix.",
  "com.amazon.workspaces",
  "com.omnissa.horizon", // Omnissa (旧 VMware) Horizon
  "com.vmware.horizon",
  "com.lemonmojo.royaltsx",
  "tv.parsec.",
  "com.moonlight-stream.",
  "com.parallels.", // Parallels Desktop
  "com.vmware.fusion",
  "com.utmapp.",
  "org.virtualbox.",
];

// バンドル ID が取れないとき（Windows など）はアプリ名で見る
const NAMES =
  /jump desktop|remote desktop|リモート デスクトップ|リモートデスクトップ|windows app|screen sharing|画面共有|teamviewer|anydesk|rustdesk|splashtop|vnc viewer|nomachine|citrix|workspaces|horizon client|royal tsx?|parsec|moonlight|parallels|vmware|virtualbox|\butm\b|mstsc/i;

// ブラウザで開く遠隔操作
const SITES = ["remotedesktop.google.com", "remotedesktop.corp.google.com"];

export function isRemoteDesktopApp(context: GetAccessibilityContextResult["context"] | undefined) {
  const app = context?.application;
  const bundleId = app?.bundleIdentifier?.toLowerCase() ?? "";
  if (bundleId && BUNDLE_IDS.some((prefix) => bundleId.startsWith(prefix))) return true;
  if (app?.name && NAMES.test(app.name)) return true;
  try {
    return SITES.includes(new URL(context?.windowInfo?.url ?? "").hostname);
  } catch {
    return false;
  }
}
