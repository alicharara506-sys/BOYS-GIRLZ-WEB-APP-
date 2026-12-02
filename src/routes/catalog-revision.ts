import { catalogRevision } from "../server/commerce/queries.server";
import type { LoaderFunctionArgs } from "react-router";

// Share the lightweight check across visible tabs hitting the same Render instance.
let recent: { revision: string; at: number } | undefined;
let pending: Promise<string> | undefined;
export async function loader({ request }: LoaderFunctionArgs) {
  try {
    if (!recent || Date.now() - recent.at >= 3_000) {
      pending ??= catalogRevision()
        .then((revision) => {
          recent = { revision, at: Date.now() };
          return revision;
        })
        .finally(() => { pending = undefined; });
      await pending;
    }
    const revision = recent!.revision;
    const headers = { ETag: `"catalog-${revision}"`, "Cache-Control": "no-store" };
    if (request.headers.get("If-None-Match") === headers.ETag)
      return new Response(null, { status: 304, headers });
    return Response.json({ revision }, { headers });
  } catch {
    return Response.json({ error: "Catalogue temporarily unavailable." }, {
      status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "15" },
    });
  }
}
