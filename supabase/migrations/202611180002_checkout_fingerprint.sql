-- Private, server-computed identity for safe lost-response recovery. Historical orders stay intact.
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS request_fingerprint text;
COMMENT ON COLUMN public.orders.request_fingerprint IS
  'SHA-256 of the normalized server checkout/sale input; binds request_key retries to their payload.';
