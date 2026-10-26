CREATE TABLE public.deposit_intents (
 reference text PRIMARY KEY,
 user_id uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK (amount_minor > 0),
 currency text NOT NULL DEFAULT 'NGN',
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','credited')),
 created_at timestamptz NOT NULL DEFAULT now(),
 credited_at timestamptz
);
GRANT SELECT ON public.deposit_intents TO authenticated;
GRANT ALL ON public.deposit_intents TO service_role;
ALTER TABLE public.deposit_intents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read deposit intents" ON public.deposit_intents FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE OR REPLACE FUNCTION public.settle_paystack_deposit(_reference text, _user_id uuid, _amount_minor bigint, _currency text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE intent public.deposit_intents%ROWTYPE; credited boolean;
BEGIN
 SELECT * INTO intent FROM public.deposit_intents WHERE reference = _reference FOR UPDATE;
 IF NOT FOUND OR _reference NOT LIKE 'PSK_%' OR intent.user_id <> _user_id OR intent.amount_minor <> _amount_minor OR intent.currency <> _currency OR _currency <> 'NGN' THEN
  RAISE EXCEPTION 'DEPOSIT_MISMATCH';
 END IF;
 IF intent.status = 'credited' THEN RETURN false; END IF;
 credited := public.credit_deposit(intent.user_id, intent.amount_minor::numeric / 100, intent.reference);
 UPDATE public.deposit_intents SET status = 'credited', credited_at = now() WHERE reference = intent.reference;
 RETURN credited;
END;
$$;
REVOKE ALL ON FUNCTION public.settle_paystack_deposit(text, uuid, bigint, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.settle_paystack_deposit(text, uuid, bigint, text) TO service_role;