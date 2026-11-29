import { data, type LoaderFunctionArgs } from "react-router";
import { requireAdmin } from "../server/admin-auth.server";
import { financialMetrics } from "../server/commerce/queries.server";
import { CommerceError } from "../server/commerce/rules";
export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireAdmin(request);
  const url = new URL(request.url);
  try {
    const metrics = await financialMetrics(
      url.searchParams.get("from") || undefined,
      url.searchParams.get("to") || undefined,
    );
    return data(
      { values: metrics.values, from: metrics.from, to: metrics.to },
      { headers: user.headers },
    );
  } catch (error) {
    if (!(error instanceof CommerceError))
      console.error(
        JSON.stringify({
          event: "financial_metrics_failed",
          requestId: request.headers.get("x-request-id"),
          name: error instanceof Error ? error.name : "Error",
        }),
      );
    return data(
      {
        error:
          error instanceof CommerceError
            ? error.message
            : "Financial totals could not be loaded. Please try again.",
      },
      {
        status: error instanceof CommerceError ? error.status : 503,
        headers: user.headers,
      },
    );
  }
}
