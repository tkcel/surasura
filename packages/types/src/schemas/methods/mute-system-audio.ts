import { z } from "zod";

// Request params
export const MuteSystemAudioParamsSchema = z
  .object({
    playSound: z.boolean().optional(),
    // false のときは消音せず、開始音だけ鳴らす（省略時は消音する）
    mute: z.boolean().optional(),
  })
  .optional();
export type MuteSystemAudioParams = z.infer<typeof MuteSystemAudioParamsSchema>;

// Response result
export const MuteSystemAudioResultSchema = z.object({
  success: z.boolean(),
  message: z.string().optional(),
});
export type MuteSystemAudioResult = z.infer<typeof MuteSystemAudioResultSchema>;
