export type PaystackTransaction = {
  status: string;
  domain: string;
  reference: string;
  amount: number;
  currency: string;
  metadata?: { user_id?: string };
};

export function verifiedPaystackTransaction(value: unknown, reference: string, userId?: string): PaystackTransaction | null {
  if (!value || typeof value !== "object") return null;
  const result = value as { status?: unknown; data?: Partial<PaystackTransaction> };
  const tx = result.data;
  if (result.status !== true || !tx || tx.status !== "success" || tx.domain !== "test" || tx.reference !== reference ||
    !reference.startsWith("PSK_") || tx.currency !== "NGN" || typeof tx.amount !== "number" || !Number.isSafeInteger(tx.amount) || tx.amount <= 0 ||
    !tx.metadata?.user_id || (userId !== undefined && tx.metadata.user_id !== userId)) return null;
  return tx as PaystackTransaction;
}
