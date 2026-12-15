import { z } from "zod";
import { isDateString, isTimeString } from "./time";

import { normalizePhone } from "./phone";
export { normalizePhone };

export const customerSchema = z.object({
  name: z.string().trim().min(2, "Please enter your name.").max(80, "Keep your name under 80 characters."),
  phone: z.string().trim().transform((v, ctx) => {
    const normal = normalizePhone(v);
    if (!normal) ctx.addIssue({ code: "custom", message: "Enter a valid Nigerian phone number, e.g. 0803 123 4567." });
    return normal ?? v;
  }),
  email: z.string().trim().toLowerCase().max(254).email("Enter a valid email address."),
});

export const createBookingSchema = z.object({
  serviceId: z.string().min(1).max(64),
  staffId: z.string().min(1).max(32),
  date: z.string().refine(isDateString, "Pick a valid date."),
  start: z.string().refine(isTimeString, "Pick a valid time."),
  customer: customerSchema,
  /** Honeypot: real visitors never see or fill this. */
  company: z.string().max(0).optional(),
});
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const serviceSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{2,40}$/, "Use lowercase letters, numbers and dashes."),
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(200),
  priceKobo: z.number().int().min(100_000).max(100_000_000),
  durationMin: z.number().int().refine((n) => n % 30 === 0 && n >= 30 && n <= 240, "Duration must be a multiple of 30 minutes (30 to 240)."),
  active: z.boolean(),
});

export const flattenErrors = (error: z.ZodError) => {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) fields[issue.path.join(".") || "form"] ??= issue.message;
  return fields;
};
