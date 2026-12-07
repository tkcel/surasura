import { Label } from "@/components/ui/label";
import { Combobox } from "@/components/ui/combobox";
import { api } from "@/trpc/react";
import { toast } from "sonner";
import {
  LANGUAGE_MODEL_COSTS,
  formatLanguageCost,
} from "../../../../../constants/model-costs";

// スーパーモードで選べるモデル（src/services/super-mode.ts の SUPER_MODE_MODELS と同じ）
const MODEL_IDS = ["gpt-6-luna", "gpt-6.1-terra"] as const;
type ModelId = (typeof MODEL_IDS)[number];

const OPTIONS = MODEL_IDS.map((id) => {
  const cost = LANGUAGE_MODEL_COSTS.find((m) => m.id === id);
  return {
    value: id as string,
    label: cost?.name ?? id,
    description: cost ? `${cost.description} · ${formatLanguageCost(cost)}` : undefined,
  };
});

export function SuperModeModelSetting() {
  const utils = api.useUtils();
  const { data: model, isLoading } = api.settings.getSuperModeModel.useQuery();
  const setModel = api.settings.setSuperModeModel.useMutation({
    onSuccess: () => toast.success("スーパーモードのモデルを変更しました"),
    onError: () => toast.error("モデルを変更できませんでした。もう一度お試しください。"),
    onSettled: () => utils.settings.getSuperModeModel.invalidate(),
  });

  return (
    <div className="flex flex-col md:flex-row md:justify-between gap-4 mt-6">
      <div>
        <Label className="text-sm font-medium text-foreground">
          スーパーモードのモデル
        </Label>
        <p className="text-xs text-muted-foreground mt-1 max-w-md">
          書き換えや回答に使うモデルです。APIキーでこのモデルが使えないときは、自動で GPT-5 Mini に切り替わります
        </p>
      </div>
      <div className="flex flex-col items-end min-w-[200px]">
        <Combobox
          options={OPTIONS}
          value={setModel.variables?.modelId ?? model ?? ""}
          onChange={(value) => {
            if (value && value !== model) setModel.mutate({ modelId: value as ModelId });
          }}
          placeholder="モデルを選択..."
          disabled={isLoading || setModel.isPending}
        />
      </div>
    </div>
  );
}
