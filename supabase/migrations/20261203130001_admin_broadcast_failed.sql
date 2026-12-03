-- Send private Support Inbox messages to individual users with a failed purchase in the last day.
CREATE OR REPLACE FUNCTION public.admin_broadcast_failed(p_message text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  sent integer;
  message_text text := btrim(coalesce(p_message, ''));
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF message_text = '' OR length(message_text) > 2000 THEN
    RAISE EXCEPTION 'Message must be between 1 and 2000 characters';
  END IF;

  INSERT INTO public.support_chats (user_id, sender, sender_name, message)
  SELECT recipients.user_id, 'admin', 'Admin', message_text
  FROM (
    SELECT DISTINCT failed.user_id
    FROM (
      SELECT a.user_id
      FROM public.purchase_attempts AS a
      WHERE lower(a.status) = 'failed' AND a.created_at >= now() - interval '24 hours'
      UNION
      SELECT o.user_id
      FROM public.orders AS o
      WHERE lower(o.status) = 'failed' AND o.created_at >= now() - interval '24 hours'
    ) AS failed
  ) AS recipients;

  GET DIAGNOSTICS sent = ROW_COUNT;
  RETURN coalesce(sent, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_broadcast_failed(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_broadcast_failed(text) TO authenticated;
