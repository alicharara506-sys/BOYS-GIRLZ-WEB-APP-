import { useEffect, useState } from "react";
import { useRevalidator, useRouteLoaderData } from "react-router";
import { useLocale } from "../i18n/Locale";

import { watchCatalog } from "../state/watchCatalog";

export default function CatalogRefresh() {
  const revision = useRouteLoaderData<{ catalogRevision?: string }>("root")?.catalogRevision;
  const { revalidate } = useRevalidator();
  const { language } = useLocale();
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    if (!revision) return;
    return watchCatalog(revision, revalidate, setUnavailable);
  }, [revision, revalidate]);
  return revision && unavailable ? <div className="toast visible" role="status">
    {language === "ar" ? "تعذّر تحديث المخزون. سنحاول مجدداً." : "Stock updates are unavailable. Retrying shortly."}
  </div> : null;
}
