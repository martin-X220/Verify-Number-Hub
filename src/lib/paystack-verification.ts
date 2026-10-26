import { z } from "zod";

export const paystackVerificationSchema = z.object({
  status: z.literal(true),
  data: z.object({
    status: z.literal("success"),
    reference: z.string().regex(/^PSK_[a-zA-Z0-9-]+$/),
    amount: z.number().int().positive().safe(),
    currency: z.literal("NGN"),
    metadata: z.object({ user_id: z.string().uuid() }),
  }),
});

export function validatePaystackPayment(payload: unknown, reference: string, userId?: string) {
  const result = paystackVerificationSchema.safeParse(payload);
  if (!result.success || result.data.data.reference !== reference ||
      (userId !== undefined && result.data.data.metadata.user_id !== userId)) {
    throw new Error("Payment could not be verified");
  }
  return result.data.data;
}