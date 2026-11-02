CREATE OR REPLACE FUNCTION public.cancel_order(_order_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare o public.orders;
begin
  select * into o from public.orders where id=_order_id;
  if o.id is null or o.user_id <> auth.uid() then raise exception 'NOT_FOUND'; end if;
  if o.otp_code is not null then raise exception 'OTP_ALREADY_RECEIVED'; end if;
  if o.created_at > now() - interval '20 seconds' then raise exception 'TOO_EARLY'; end if;
  perform public._refund_order(o.id);
end $function$;