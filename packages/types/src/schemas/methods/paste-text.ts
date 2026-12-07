import { z } from "zod";

// Request params
export const PasteTextParamsSchema = z.object({
  transcript: z.string(),
  playSound: z.boolean().optional(),
  // 貼り付け先が遠隔操作アプリ・仮想マシン。クリップボードが相手側へ同期されるのを待ってから
  // キーを送り、元のクリップボードへ戻すのも遅らせる
  remote: z.boolean().optional(),
  // 貼り付ける前に、選択範囲を Delete キーで消す（Mac のみ）。選択範囲の上にリンクで始まる文章を貼ると、
  // 貼り付けずに選択範囲をリンクに変えるアプリがあるため
  deleteSelection: z.boolean().optional(),
  // 貼り付ける前に、右矢印キーで選択を解除してカーソルを選択範囲の末尾に置く（Mac のみ）。
  // 選択範囲の末尾に続きだけを足すときに使う。選択範囲のメンションやリンクがそのまま残る
  moveToSelectionEnd: z.boolean().optional(),
});
export type PasteTextParams = z.infer<typeof PasteTextParamsSchema>;

// Response result
export const PasteTextResultSchema = z.object({
  success: z.boolean(),
  message: z.string().optional(), // Optional message for errors or status
});
export type PasteTextResult = z.infer<typeof PasteTextResultSchema>;

// copySelection: 手前のアプリで選択されている文章を、コピー操作で読み取る。
// アクセシビリティで選択を読めない場所（ブラウザのページ本文など）のための予備の手段。
// クリップボードは読み取り後に元へ戻す。選択がなければ text は空。
export type CopySelectionParams = Record<string, never>;
export type CopySelectionResult = { text: string };

// setCursor: マウスカーソルの形を変える（Mac のみ）。スーパーモードのカードの上で、
// つかめる場所・引ける場所・押せる場所を示すために使う。カードから出たら arrow に戻す。
export type CursorName =
  | "arrow" | "pointer" | "grab" | "grabbing"
  | "ns-resize" | "ew-resize" | "nwse-resize" | "nesw-resize";
export type SetCursorParams = { cursor: CursorName };
export type SetCursorResult = { success: boolean };
