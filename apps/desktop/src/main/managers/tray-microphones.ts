import type { MenuItemConstructorOptions } from "electron";

// メニューバー（トレイ）のマイク選択。
// マイクの一覧はレンダラー（録音バー）でしか取れないので、録音バーから報告を受けて組み立てる。

export type TrayMicrophones = {
  /** 接続中のマイクの名前（「システムの既定」の行は含めない） */
  devices: string[];
  /** システムの既定になっているマイクの名前（分からなければ空） */
  defaultName: string;
};

export function microphoneMenuItems(
  microphones: TrayMicrophones | null,
  /** 設定で選ばれているマイク。未設定 = システムの既定に従う */
  preferred: string | undefined,
  onSelect: (deviceName: string | null) => void,
): MenuItemConstructorOptions[] {
  if (!microphones) return [{ label: "マイクを確認中…", enabled: false }];
  const { devices, defaultName } = microphones;
  const connected = preferred !== undefined && devices.includes(preferred);
  const items: MenuItemConstructorOptions[] = [
    {
      label: defaultName ? `システムの既定（${defaultName}）` : "システムの既定",
      type: "radio",
      // 選んだマイクが外れているあいだは、録音はシステムの既定で行われる。選択そのものは残す
      checked: preferred === undefined,
      click: () => onSelect(null),
    },
    ...devices.map(
      (name): MenuItemConstructorOptions => ({
        label: name,
        type: "radio",
        checked: preferred === name,
        click: () => onSelect(name),
      }),
    ),
  ];
  if (preferred !== undefined && !connected)
    items.push({
      label: `${preferred}（未接続。つなぐまでシステムの既定を使います）`,
      type: "radio",
      checked: true,
      enabled: false,
    });
  if (devices.length === 0)
    items.push({ type: "separator" }, { label: "マイクが見つかりません", enabled: false });
  return items;
}
