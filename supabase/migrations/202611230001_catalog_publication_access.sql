-- Public API visibility must match the storefront publication boundary.
-- Owner policies, column grants, existing records and history are unchanged.
ALTER POLICY storefront_products ON public.products
 USING (published AND visibility='website_and_pos' AND NOT archived);

ALTER POLICY storefront_variants ON public.product_variants
 USING (active AND EXISTS (
  SELECT 1 FROM public.products p
  WHERE p.id=product_id AND p.published
    AND p.visibility='website_and_pos' AND NOT p.archived
 ));

ALTER POLICY storefront_colors ON public.product_colors
 USING (EXISTS (
  SELECT 1 FROM public.products p
  WHERE p.id=product_id AND p.published
    AND p.visibility='website_and_pos' AND NOT p.archived
 ));
