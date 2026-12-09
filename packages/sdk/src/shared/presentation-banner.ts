import * as z from "zod";

const text = z.string().trim().min(1);
export const PresentationBannerSchema = z.strictObject({
  eyebrow: text.optional(),
  title: text,
  subtitle: text.optional(),
  tone: z.enum(["neutral", "accent", "warning", "win"]).optional(),
  seatId: text.optional(),
});
export type PresentationBanner = z.infer<typeof PresentationBannerSchema>;
