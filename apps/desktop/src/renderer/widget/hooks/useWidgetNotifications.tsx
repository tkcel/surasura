import { useEffect } from "react";
import { toast } from "sonner";
import { api } from "@/trpc/react";
import { useAudioDevices } from "@/hooks/useAudioDevices";
import {
  notificationTimeout,
  getNotificationDescription,
} from "@/types/widget-notification";
import { WidgetToast } from "../components/WidgetToast";

/**
 * Hook to display widget notifications as toasts.
 * Mouse capture is handled by ToasterWrapper (hover-based),
 * so we don't need to manage it here.
 */
export const useWidgetNotifications = () => {
  const { data: settings } = api.settings.getSettings.useQuery();
  const { devices, defaultDeviceName } = useAudioDevices();
  const utils = api.useUtils();

  // メニューバーのマイク選択用に、接続中のマイクの一覧を伝える（抜き差しのたびに更新される）
  const reportAudioDevices = api.settings.reportAudioDevices.useMutation();
  const report = reportAudioDevices.mutate;
  const deviceNames = devices.filter((d) => !d.isDefault).map((d) => d.label.slice(0, 200));
  const deviceKey = JSON.stringify([devices.length > 0, deviceNames, defaultDeviceName]);
  useEffect(() => {
    const [ready, names, defaultName] = JSON.parse(deviceKey) as [boolean, string[], string];
    if (ready) report({ devices: names.slice(0, 50), defaultName: defaultName.slice(0, 200) });
  }, [deviceKey, report]);

  // メニューバーや設定画面でマイクが変わったら、次の録音から新しいマイクを使う
  api.settings.recordingSettingsUpdates.useSubscription(undefined, {
    onData: () => void utils.settings.getSettings.invalidate(),
  });

  const getEffectiveMicName = () => {
    return settings?.recording?.preferredMicrophoneName || defaultDeviceName;
  };

  api.recording.widgetNotifications.useSubscription(undefined, {
    onData: (notification) => {
      const micName = getEffectiveMicName();
      const description = getNotificationDescription(
        notification.type,
        micName,
      );

      const toastId = `widget-notification-${Date.now()}`;

      toast.custom(
        () => (
          <WidgetToast
            title={notification.title}
            description={description}
            onDismiss={() => {
              toast.dismiss(toastId);
            }}
          />
        ),
        {
          id: toastId,
          unstyled: true,
          duration: notificationTimeout(notification.type),
        },
      );
    },
    onError: (error) => {
      console.error("Widget notification subscription error:", error);
    },
  });
};
