-- Additive metadata. Existing products remain new until the owner sets their condition.
ALTER TABLE public.products ADD COLUMN condition text NOT NULL DEFAULT 'new';
ALTER TABLE public.products ADD CONSTRAINT product_condition CHECK (condition IN ('new','like-new'));
GRANT SELECT(condition,published) ON public.products TO anon;
