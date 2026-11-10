ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS has_accepted_rules boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS accepted_rules_version integer;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS rules_accepted_at timestamptz;
CREATE OR REPLACE FUNCTION public.accept_rules(_version integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if auth.uid() is null then raise exception 'NOT_AUTHENTICATED'; end if;
  update public.profiles set has_accepted_rules=true, accepted_rules_version=_version, rules_accepted_at=now() where id=auth.uid();
end $$;
REVOKE EXECUTE ON FUNCTION public.accept_rules(integer) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.accept_rules(integer) TO authenticated;