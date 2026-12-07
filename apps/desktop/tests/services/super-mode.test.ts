// @ts-nocheck -- 応答の形を最小限に組み立てて確かめる
import assert from "node:assert/strict";
import { test } from "vitest";
import { parseSuper, runSuper, safeOpenUrl, superRequest } from "../../src/services/super-mode";

const chat = (content) => ({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } });
const responses = (content, searches = 0) => ({
  status: "completed",
  output: [
    ...Array.from({ length: searches }, () => ({ type: "web_search_call" })),
    { type: "message", content: [{ type: "output_text", text: JSON.stringify(content) }] },
  ],
  usage: { input_tokens: 20, output_tokens: 8 },
});

test("選択した文章は、ウェブ検索に流さない", () => {
  const edit = superRequest({ model: "m", text: "短くして", selected: "本文", editable: true });
  assert.equal(edit.path, "chat/completions");
  assert.equal(edit.payload.tools, undefined);
  assert.deepEqual(edit.payload.response_format.json_schema.schema.properties.kind.enum, ["edit", "answer", "none"]);
  const readOnly = superRequest({ model: "m", text: "要約して", selected: "本文", editable: false });
  assert.deepEqual(readOnly.payload.response_format.json_schema.schema.properties.kind.enum, ["answer", "none"]);
  const ask = superRequest({ model: "m", text: "今日の天気は" });
  assert.equal(ask.path, "responses");
  assert.equal(ask.payload.tools[0].type, "web_search");
});

test("結果の種類を、選択の状態に合わせて決める", () => {
  assert.equal(parseSuper(chat({ kind: "edit", text: "短い本文" }), { selected: "本文", editable: true }).kind, "edit");
  assert.equal(parseSuper(chat({ kind: "answer", text: "答え" }), { selected: "本文", editable: true }).kind, "answer");
  // 書き換えられない選択は、何が返ってきても回答として扱う
  assert.equal(parseSuper(chat({ kind: "edit", text: "書き換え" }), { selected: "本文", editable: false }).kind, "answer");
  const opened = parseSuper(responses({ kind: "open", text: "開きました", url: "https://www.youtube.com/results?search_query=cat" }, 1));
  assert.deepEqual([opened.kind, opened.url, opened.searches], ["open", "https://www.youtube.com/results?search_query=cat", 1]);
  // 開けない URL のときは、ページを開かずに回答として表示する
  const unsafe = parseSuper(responses({ kind: "open", text: "開きました", url: "file:///etc/passwd" }));
  assert.deepEqual([unsafe.kind, unsafe.url], ["answer", ""]);
  assert.equal(parseSuper(responses({ kind: "answer", text: "" })), null);
  assert.equal(parseSuper({ status: "incomplete", output: [] }), null);
});

test("開いてよいのは https の URL だけ", () => {
  assert.equal(safeOpenUrl("https://www.google.com/search?q=a"), "https://www.google.com/search?q=a");
  for (const url of ["http://example.com", "javascript:alert(1)", "file:///a", "https://user:pw@example.com", "https://localhost", "", "not a url"])
    assert.equal(safeOpenUrl(url), "");
});

test("画面の前後の文章は、文章を選んでいるときだけ渡す（ウェブ検索には流さない）", () => {
  const around = { ウィンドウ名: "営業チーム", 入力欄の直前の文章: "社外秘の前文" };
  const edit = superRequest({ model: "m", text: "短くして", selected: "本文", editable: true, around });
  assert.equal(JSON.parse(edit.payload.messages[1].content)["入力欄の直前の文章"], "社外秘の前文");
  const ask = superRequest({ model: "m", text: "今日の天気は", around });
  assert.equal(JSON.stringify(ask.payload).includes("社外秘"), false);
  assert.equal(JSON.stringify(ask.payload).includes("営業チーム"), false);
});

test("参照元は、検索で実際に出てきた https のページだけを最大3つ返す", () => {
  const searched = (content, urls, opened) => ({
    status: "completed",
    output: [
      { type: "web_search_call", action: { type: "search", sources: [{ type: "api", name: "oai-weather" }, ...urls.map((url) => ({ type: "url", url }))] } },
      ...(opened ? [{ type: "web_search_call", action: { type: "open_page", url: opened } }] : []),
      { type: "message", content: [{ type: "output_text", text: JSON.stringify(content) }] },
    ],
    usage: { input_tokens: 20, output_tokens: 8 },
  });
  const urls = ["https://www.boj.or.jp/fx/list.pdf#page=1", "https://example.com/usd", "http://insecure.example/x", "https://a.example/1", "https://b.example/2"];
  // モデルが挙げたページ: 検索に出てきたものだけ残る。作られた URL は捨て、同じサイトなら検索に出てきた URL を使う
  const picked = parseSuper(searched({ kind: "answer", text: "約160円です", url: "", sources: [
    { title: "日本銀行  外国為替市況", url: "https://www.boj.or.jp/fx/list.pdf" },
    { title: "作り話", url: "https://made-up.example/rate" },
    { title: "", url: "https://example.com/other-page" },
  ] }, urls)).sources;
  assert.deepEqual(picked, [
    { title: "日本銀行 外国為替市況", url: "https://www.boj.or.jp/fx/list.pdf#page=1" },
    { title: "example.com", url: "https://example.com/usd" },
  ]);
  // モデルが挙げなかったとき: 検索に出てきたページ（開いたページを含む）から補う。http は出さない
  const filled = parseSuper(searched({ kind: "answer", text: "答え", url: "", sources: [] }, urls, "https://opened.example/page")).sources;
  assert.equal(filled.length, 3);
  assert.equal(filled.every((s) => s.url.startsWith("https://")), true);
  // ページがなく内蔵データだけのとき（天気など）は、名前だけを返す
  assert.deepEqual(parseSuper(searched({ kind: "answer", text: "晴れです", url: "", sources: [] }, [])).sources,
    [{ title: "天気データ（OpenAI の検索機能に内蔵）", url: "" }]);
  // 検索していない答え、ページを開く結果、文章を選んだときには付けない
  assert.deepEqual(parseSuper(responses({ kind: "answer", text: "10000", url: "", sources: [{ title: "x", url: "https://x.example/" }] })).sources, []);
  assert.deepEqual(parseSuper(searched({ kind: "open", text: "開きました", url: "https://www.youtube.com/", sources: [] }, urls)).sources, []);
  assert.deepEqual(parseSuper(chat({ kind: "answer", text: "答え" }), { selected: "本文" }).sources, []);
});

test("選んだ文章と関係のない発話は、選択なしの質問としてやり直す（選んだ文章は検索に流さない）", async () => {
  const calls = [];
  const call = async (path, payload) => {
    calls.push({ path, body: JSON.stringify(payload) });
    return path === "chat/completions"
      ? chat({ kind: "none", text: "" })
      : responses({ kind: "answer", text: "晴れです", url: "", sources: [] }, 1);
  };
  const result = await runSuper(call, { model: "m", text: "今日の天気は", selected: "社外秘の本文", editable: true, around: { 入力欄の直前の文章: "社外秘の前文" } });
  assert.equal(result.kind, "answer");
  assert.equal(result.text, "晴れです");
  assert.equal(result.rerouted, true);
  assert.deepEqual(calls.map((c) => c.path), ["chat/completions", "responses"]);
  assert.equal(calls[1].body.includes("社外秘"), false);
  // 関係のある発話は、やり直さない
  const once = await runSuper(async () => chat({ kind: "edit", text: "短い本文" }), { model: "m", text: "短くして", selected: "本文", editable: true });
  assert.equal(once.kind, "edit");
  assert.equal(once.rerouted, undefined);
});

test("選んだモデルで呼び、そのキーで使えないときだけ以前のモデルに切り替える", async () => {
  const { runSuperWithFallback } = await import("../../src/services/super-mode");
  const models: string[] = [];
  const call = async (_path: string, payload: unknown) => {
    const model = (payload as { model: string }).model;
    models.push(model);
    if (model === "gpt-6.1-terra") throw new Error("403 model_not_found");
    return { choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ kind: "answer", text: "ok" }) } }] };
  };
  const args = { text: "これは何", selected: "文章", editable: false };

  await runSuperWithFallback(call, "key-a", { ...args, model: "gpt-6-luna" });
  assert.deepEqual(models, ["gpt-6-luna"]);

  models.length = 0;
  await runSuperWithFallback(call, "key-a", { ...args, model: "gpt-6.1-terra" });
  assert.deepEqual(models, ["gpt-6.1-terra", "gpt-5-mini"]);

  // 同じキーとモデルの間は、使えないモデルをもう一度試さない
  models.length = 0;
  await runSuperWithFallback(call, "key-a", { ...args, model: "gpt-6.1-terra" });
  assert.deepEqual(models, ["gpt-5-mini"]);

  // モデルを選び直したら、そのモデルで呼ぶ
  models.length = 0;
  await runSuperWithFallback(call, "key-a", { ...args, model: "gpt-6-luna" });
  assert.deepEqual(models, ["gpt-6-luna"]);
});
