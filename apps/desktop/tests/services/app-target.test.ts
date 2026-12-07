import { describe, expect, it } from "vitest";
import type { GetAccessibilityContextResult } from "@surasura/types";
import { getAppSurroundings, getContextTerms, getAppTarget } from "../../src/services/app-target";

const context = (name: string, url?: string) =>
  ({ application: { name }, windowInfo: { title: "秘密の件名", url } }) as NonNullable<
    GetAccessibilityContextResult["context"]
  >;

describe("貼り付け先のアプリ", () => {
  it("アプリ名を返す。ブラウザではホスト名だけを返し、パスやクエリは含めない", () => {
    expect(getAppTarget(context("Slack"))).toEqual({ name: "Slack", site: undefined });
    expect(getAppTarget(context("Google Chrome", "https://chatgpt.com/c/abc-123?model=x#frag"))).toEqual({
      name: "Google Chrome",
      site: "chatgpt.com",
    });
  });
  it("http(s) 以外や読めない URLなどはサイトなしにする", () => {
    for (const url of ["file:///Users/me/secret.html", "chrome://settings", "not a url", ""])
      expect(getAppTarget(context("Safari", url)).site).toBeUndefined();
    expect(getAppTarget(undefined)).toEqual({ name: undefined, site: undefined });
  });
});

describe("入力欄の前後の文章", () => {
  type Context = NonNullable<GetAccessibilityContextResult["context"]>;
  const around = (over: Record<string, unknown> = {}, app = "Slack", secureField = false) =>
    ({
      application: { name: app, bundleIdentifier: "" },
      windowInfo: { title: " 営業チーム " },
      focusedElement: { isSecure: secureField },
      textSelection: {
        isEditable: true, isSecure: false, isPlaceholder: false,
        preSelectionText: "前".repeat(1500), postSelectionText: "後".repeat(500), ...over,
      },
    }) as unknown as Context;

  it("何も選択していなくても、入力欄の前後の文章とウィンドウ名を上限つきで返す", () => {
    const got = getAppSurroundings(around());
    expect(got.windowTitle).toBe("営業チーム");
    expect(got.textBefore).toHaveLength(1000);
    expect(got.textAfter).toHaveLength(300);
  });
  it("カーソルに近い側を残す", () => {
    const got = getAppSurroundings(around({ preSelectionText: "古い" + "x".repeat(1000) + "直前", postSelectionText: "直後" + "y".repeat(400) }));
    expect(got.textBefore?.endsWith("直前")).toBe(true);
    expect(got.textBefore?.startsWith("古い")).toBe(false);
    expect(got.textAfter?.startsWith("直後")).toBe(true);
  });
  it("パスワード欄とパスワード管理アプリでは何も返さない", () => {
    expect(getAppSurroundings(around({ isSecure: true }))).toEqual({});
    expect(getAppSurroundings(around({}, "Slack", true))).toEqual({});
    expect(getAppSurroundings(around({}, "1Password"))).toEqual({});
    expect(getAppSurroundings(undefined)).toEqual({});
  });
  it("入力欄でない場所と、入力例（プレースホルダー）の文字は文章として扱わない", () => {
    expect(getAppSurroundings(around({ isEditable: false }))).toEqual({ windowTitle: "営業チーム" });
    expect(getAppSurroundings(around({ isPlaceholder: true }))).toEqual({ windowTitle: "営業チーム" });
  });
});

describe("認識のヒントにする画面上の語", () => {
  type Context = NonNullable<GetAccessibilityContextResult["context"]>;
  const context = (before: string, title = "", app = "Slack") =>
    ({
      application: { name: app, bundleIdentifier: "" },
      windowInfo: { title },
      focusedElement: { isSecure: false },
      textSelection: { isEditable: true, isSecure: false, isPlaceholder: false, preSelectionText: before, postSelectionText: "" },
    }) as unknown as Context;

  it("英字の語、カタカナ語、「〇〇さん」の名前を、カーソルに近い順に重複なく拾う", () => {
    const terms = getContextTerms(context("根本さん、Surasura の件です。ダッシュボードは Surasura にあります。", "Kubernetes 移行"));
    expect(terms).toEqual(["Surasura", "ダッシュボード", "根本", "Kubernetes"]);
  });
  it("数と文字数に上限がある", () => {
    const many = Array.from({ length: 60 }, (_, i) => "Word" + String.fromCharCode(97 + (i % 26)) + i).join(" ");
    const terms = getContextTerms(context(many));
    expect(terms.length).toBeLessThanOrEqual(20);
    expect(terms.join(", ").length).toBeLessThanOrEqual(200);
  });
  it("読み取らない場面では何も拾わない", () => {
    expect(getContextTerms(context("Surasura", "", "1Password"))).toEqual([]);
    expect(getContextTerms(undefined)).toEqual([]);
  });
});
