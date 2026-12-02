import { type RouteConfig, index, layout, route } from "@react-router/dev/routes";

export default [
  route("api/catalog/revision", "routes/catalog-revision.ts"),
  route("api/auth/:operation", "routes/auth.ts"),
  route("admin/export", "routes/admin-export.tsx"),
  route("admin/media", "routes/admin-media.tsx"),
  route("admin/financial-metrics", "routes/admin-financial-metrics.tsx"),
  route("admin/*", "routes/admin.tsx"),
  index("routes/home.tsx"),
  // The shop and every category are one page: the layout keeps it on screen while the category changes.
  layout("routes/shop-layout.tsx", [
    route("shop", "routes/shop.tsx"),
    route("category/:category", "routes/category.tsx"),
  ]),
  route("product/:id", "routes/product.tsx"),
  route("cart", "routes/cart.tsx"),
  route("checkout", "routes/checkout.tsx"),
  route("wishlist", "routes/wishlist.tsx"),
  route("about", "routes/about.tsx"),
  route("brands", "routes/brands.tsx"),
  route("contact", "routes/contact.tsx"),
  route("faq", "routes/faq.tsx"),
  route("help/:topic", "routes/help.tsx"),
  // Built live from the catalogue (see the routes), not static files.
  route("sitemap.xml", "routes/sitemap.tsx"),
  route("llms.txt", "routes/llms.tsx"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
