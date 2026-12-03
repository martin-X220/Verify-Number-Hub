-- Admin-only user outreach data derived from existing profiles, orders, attempts and wallet records.
CREATE OR REPLACE FUNCTION public.admin_outreach_users(
  p_filter text DEFAULT 'all',
  p_search text DEFAULT '',
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  user_id uuid,
  name text,
  email text,
  last_purchase_at timestamptz,
  total_spent numeric,
  has_active_number boolean,
  has_failed_purchase boolean,
  has_refund boolean,
  status text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.full_name,
    p.email,
    stats.last_purchase_at,
    stats.total_spent,
    stats.has_active_number,
    stats.has_failed_purchase,
    stats.has_refund,
    CASE WHEN stats.has_active_number THEN 'active' ELSE 'inactive' END::text
  FROM public.profiles AS p
  CROSS JOIN LATERAL (
    SELECT
      max(o.created_at) FILTER (WHERE o.status IN ('active', 'completed')) AS last_purchase_at,
      coalesce(sum(o.amount_paid) FILTER (WHERE o.status IN ('active', 'completed')), 0)::numeric AS total_spent,
      coalesce(bool_or(o.status = 'active'), false) AS has_active_number,
      (
        EXISTS (
          SELECT 1 FROM public.purchase_attempts AS a
          WHERE a.user_id = p.id AND lower(a.status) = 'failed'
            AND a.created_at >= now() - interval '7 days'
        ) OR EXISTS (
          SELECT 1 FROM public.orders AS failed_order
          WHERE failed_order.user_id = p.id AND lower(failed_order.status) = 'failed'
            AND failed_order.created_at >= now() - interval '7 days'
        )
      ) AS has_failed_purchase,
      (
        EXISTS (
          SELECT 1 FROM public.orders AS refunded_order
          WHERE refunded_order.user_id = p.id AND refunded_order.status = 'refunded'
        ) OR EXISTS (
          SELECT 1 FROM public.wallet_transactions AS wt
          WHERE wt.user_id = p.id AND wt.type = 'refund'
        )
      ) AS has_refund
    FROM public.orders AS o
    WHERE o.user_id = p.id
  ) AS stats
  WHERE (
    coalesce(p.full_name, '') ILIKE '%' || left(coalesce(p_search, ''), 100) || '%'
    OR coalesce(p.email, '') ILIKE '%' || left(coalesce(p_search, ''), 100) || '%'
  )
  AND CASE coalesce(p_filter, 'all')
    WHEN 'bought_today' THEN EXISTS (
      SELECT 1 FROM public.orders AS o
      WHERE o.user_id = p.id AND o.status IN ('active', 'completed')
        AND o.created_at >= date_trunc('day', now())
    )
    WHEN 'failed_purchase' THEN stats.has_failed_purchase
    WHEN 'no_purchase_7d' THEN NOT EXISTS (
      SELECT 1 FROM public.orders AS o
      WHERE o.user_id = p.id AND o.status IN ('active', 'completed')
        AND o.created_at >= now() - interval '7 days'
    )
    WHEN 'has_active_number' THEN stats.has_active_number
    WHEN 'has_refund' THEN stats.has_refund
    WHEN 'all' THEN true
    ELSE false
  END
  ORDER BY p.created_at DESC
  LIMIT 50 OFFSET greatest(coalesce(p_offset, 0), 0);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_outreach_users(text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_outreach_users(text, text, integer) TO authenticated;
