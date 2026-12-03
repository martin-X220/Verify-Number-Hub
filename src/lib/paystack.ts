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
  const supportedReference = /^VNH_\d+_[a-z0-9]{8}$/i.test(reference) || /^PSK_[a-f0-9-]{36}$/i.test(reference);
  if (result.status !== true || !tx || tx.status !== "success" || tx.reference !== reference || !supportedReference ||
    tx.currency !== "NGN" || typeof tx.amount !== "number" || !Number.isSafeInteger(tx.amount) || tx.amount <= 0 ||
    !tx.metadata?.user_id || (userId !== undefined && tx.metadata.user_id !== userId)) return null;
  return tx as PaystackTransaction;
}
