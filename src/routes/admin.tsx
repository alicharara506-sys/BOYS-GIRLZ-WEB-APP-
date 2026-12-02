import {
  data,
  isRouteErrorResponse,
  Link,
  redirect,
  useActionData,
  useLoaderData,
  useRouteError,
} from "react-router";
import { ZodError } from "zod";
import { AdminLogin } from "../admin/AdminLogin";
import OwnerSession from "../admin/OwnerSession";
import { readFormBody } from "../server/request-body.server";
import CommerceApp from "../admin/commerce/CommerceApp";
import {
  adminHeaders,
  adminReturnPath,
  getLoginState,
  loginAdmin,
  logoutAdmin,
  requireAdmin,
  requireAdminMutation,
} from "../server/admin-auth.server";
import { commerceSnapshot } from "../server/commerce/queries.server";
import { runCommand } from "../server/commerce/operations.server";
import { clearSiteCache } from "../server/site.server";
import {
  readAdminForm,
  saveAdminImage,
  removeFailedUpload,
} from "../server/admin-media.server";
import { CommerceError } from "../server/commerce/rules";
import { QuoteChangedError } from "../server/commerce/adapters.server";
import { routePathname } from "../domain/routePathname.mjs";
import type { Route } from "./+types/admin";
import type { ShouldRevalidateFunctionArgs } from "react-router";
export const meta: Route.MetaFunction = () => [
  { title: "Store Admin | Boys & Girlz" },
  { name: "robots", content: "noindex,nofollow" },
];
export function shouldRevalidate({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  // Module snapshots contain only the requested working set. A path change
  // must reload that module; filter changes and mutations also revalidate.
  if (
    currentUrl.pathname !== nextUrl.pathname &&
    currentUrl.search === nextUrl.search &&
    !formMethod
  )
    return true;
  return defaultShouldRevalidate;
}
export const headers: Route.HeadersFunction = ({
  loaderHeaders,
  actionHeaders,
}) => {
  const h = new Headers(adminHeaders);
  for (const source of [loaderHeaders, actionHeaders])
    for (const cookie of source.getSetCookie()) h.append("Set-Cookie", cookie);
  return h;
};
export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const path = routePathname(url.pathname).replace(/\/+$/, "");
  if (path.toLowerCase() === "/admin/login") {
    const state = await getLoginState(request);
    const returnTo = adminReturnPath(url.searchParams.get("returnTo"));
    if (state.email) throw redirect(returnTo, { headers: state.headers });
    return data(
      {
        login: true as const,
        ...state,
        headers: undefined,
        returnTo,
      },
      { headers: state.headers },
    );
  }
  const user = await requireAdmin(request);
  return data(
    {
      login: false as const,
      snapshot: await commerceSnapshot(
        url.searchParams.get("from") || undefined,
        url.searchParams.get("to") || undefined,
        {
          section:
            path
              .slice("/admin".length)
              .split("/")
              .filter(Boolean)[0]
              ?.toLowerCase() || "",
          id: path.slice("/admin".length).split("/").filter(Boolean)[1],
          page: Number(url.searchParams.get("page") || "1"),
          query: url.searchParams.get("q") || "",
          archived: url.searchParams.get("archived") === "1",
          channel: url.searchParams.get("channel") || "all",
          status: url.searchParams.get("status") || "all",
          lowStock: url.searchParams.get("low") === "1",
        },
      ),
      csrfToken: user.csrfToken,
      expiresAt: user.expiresAt,
      email: user.email,
    },
    { headers: user.headers },
  );
}
export async function action({ request }: Route.ActionArgs) {
  const path = routePathname(new URL(request.url).pathname)
    .replace(/\/+$/, "")
    .toLowerCase();
  if (path === "/admin/logout") return logoutAdmin(request);
  if (path === "/admin/login") return loginAdmin(request, await readFormBody(request, 16 * 1024));
  const { user, form } = await requireAdminMutation(request, readAdminForm);
  let uploaded: Awaited<ReturnType<typeof saveAdminImage>> = null;
  try {
    const intent = String(form.get("intent") || "");
    const payload = JSON.parse(String(form.get("payload") || "{}"));
    if (intent === "product") {
      uploaded = await saveAdminImage(form.get("imageFile"));
      if (uploaded) payload.imageUrl = uploaded.url;
    }
    const result = await runCommand(intent, payload);
    if (intent === "sale-quote") return data({ result }, { headers: user.headers });
    // Settings, categories and the menu show on the website: refresh them right away.
    clearSiteCache();
    return data(
      { success: "Saved successfully.", result },
      { headers: user.headers },
    );
  } catch (error) {
    if (error instanceof QuoteChangedError)
      return data({ error: error.message, quote: error.quote }, { status: 409, headers: user.headers });
    if (uploaded) {
      try {
        await removeFailedUpload(uploaded.file);
      } catch {
        console.error(
          JSON.stringify({
            event: "failed_upload_cleanup",
            requestId: request.headers.get("x-request-id"),
          }),
        );
      }
    }
    return data(
      {
        error:
          error instanceof CommerceError
            ? error.message
            : error instanceof ZodError
              ? error.issues
                  .map((i) => i.message)
                  .slice(0, 3)
                  .join(". ")
              : "Could not save. Check your details and try again.",
      },
      { status: 400, headers: user.headers },
    );
  }
}
export default function AdminRoute() {
  const state = useLoaderData<typeof loader>();
  const result = useActionData<{ csrfToken?: string }>();
  return state.login ? (
    <>
      {state.renewable && <OwnerSession returnTo={state.returnTo} />}
      <AdminLogin csrfToken={result?.csrfToken || state.csrfToken} configured={state.configured} />
    </>
  ) : (
    <>
      <OwnerSession expiresAt={state.expiresAt} />
      <CommerceApp snapshot={state.snapshot} csrfToken={state.csrfToken} email={state.email} />
    </>
  );
}
export function ErrorBoundary() {
  const error = useRouteError();
  return (
    <main className="bg-admin bg-admin-error">
      <h1>
        {isRouteErrorResponse(error) && error.status === 403
          ? "Please refresh and sign in again."
          : "The admin page could not be loaded."}
      </h1>
      <p>Reload the page or sign in again to continue.</p>
      <Link to="/admin/login">Return to sign in</Link>
    </main>
  );
}
