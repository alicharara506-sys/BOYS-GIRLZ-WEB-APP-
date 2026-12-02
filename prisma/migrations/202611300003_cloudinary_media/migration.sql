BEGIN;

CREATE TABLE public.media_assets (
  id uuid PRIMARY KEY,
  public_id text NOT NULL UNIQUE,
  secure_url text UNIQUE,
  format text,
  width integer CHECK (width > 0),
  height integer CHECK (height > 0),
  state text NOT NULL DEFAULT 'uploading' CHECK (state IN ('uploading', 'ready', 'deleting')),
  source_url text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (public_id = 'boys-girlz/products/' || id::text),
  CHECK (state <> 'ready' OR (secure_url IS NOT NULL AND format = 'webp' AND format IS NOT NULL
         AND width IS NOT NULL AND height IS NOT NULL))
);
CREATE INDEX media_assets_state_created_at_idx ON public.media_assets(state, created_at);
CREATE INDEX media_product_cover ON public.products(image_url) WHERE image_url <> '';
CREATE INDEX media_campaign_cover ON public.campaigns(image_url) WHERE image_url <> '';

-- These are the canonical references already read by the application, including imported data.
-- The same URL can be used as a cover and in several color galleries. Ordinality starts at one.
CREATE VIEW public.media_references AS
SELECT image_url AS url, id AS product_id, NULL::text AS color_id, NULL::text AS campaign_id, 0::int AS position
FROM public.products WHERE image_url <> ''
UNION ALL
SELECT photo.value->>'url', c.product_id, c.id, NULL::text, (photo.ordinality - 1)::int
FROM public.product_colors c CROSS JOIN LATERAL jsonb_array_elements(c.images) WITH ORDINALITY AS photo(value, ordinality)
WHERE photo.value->>'url' IS NOT NULL
UNION ALL
SELECT image_url, NULL::text, NULL::text, id, 0::int FROM public.campaigns WHERE image_url <> '';

COMMIT;
