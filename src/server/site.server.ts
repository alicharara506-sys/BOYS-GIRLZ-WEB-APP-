import { db } from "./commerce/db.server";
import { settings } from "./commerce/sales.server";
import { deliveryRuleFromSettings, type DeliveryRule } from "../domain/delivery";
import { parseMenu, type SiteCategory, type SiteMenu } from "../domain/menu";
import { catalogRevision } from "./commerce/queries.server";

// The menu, delivery rule and categories belong to the same revision as the public catalogue.
export type SiteConfig = { delivery: DeliveryRule; menu: SiteMenu; categories: SiteCategory[] };

let cache: { config: SiteConfig; revision: string; at: number } | null = null;
export function clearSiteCache() {
  cache = null;
}

export async function siteCategories(): Promise<SiteCategory[]> {
  return db.category.findMany({
    select: { id: true, name: true, nameAr: true, slug: true, intro: true, introAr: true },
    orderBy: { name: "asc" },
  });
}

export async function storefrontSite(snapshotRevision?: string): Promise<SiteConfig> {
  const revision = snapshotRevision ?? await catalogRevision();
  if (cache?.revision === revision && Date.now() - cache.at < 60_000) return cache.config;
  const [shop, menuRecord, categories] = await Promise.all([
    settings(),
    db.setting.findUnique({ where: { key: "menu" } }),
    siteCategories(),
  ]);
  const config: SiteConfig = {
    delivery: deliveryRuleFromSettings(shop),
    menu: parseMenu(menuRecord?.value, categories.map((c) => c.id)),
    categories,
  };
  cache = { config, revision, at: Date.now() };
  return config;
}
