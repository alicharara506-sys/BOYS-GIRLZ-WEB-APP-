import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import {
  adminHeaders,
  loginAdmin,
  logoutAdmin,
  ownerMe,
  refreshAdmin,
} from "../server/admin-auth.server";
import { readFormBody, readJsonBody } from "../server/request-body.server";

const methods = new Map([
  ["me", "GET"],
  ["login", "POST"],
  ["refresh", "POST"],
  ["logout", "POST"],
]);
function checkOperation(operation: string | undefined, method: string) {
  const allowed = methods.get(operation || "");
  if (!allowed)
    return Response.json(
      { error: "Unknown endpoint." },
      { status: 404, headers: adminHeaders },
    );
  if (method !== allowed)
    return Response.json(
      { error: "Method not allowed." },
      { status: 405, headers: { ...adminHeaders, Allow: allowed } },
    );
}
export async function loader({ request, params }: LoaderFunctionArgs) {
  return checkOperation(params.operation, request.method) || ownerMe(request);
}
export async function action({ request, params }: ActionFunctionArgs) {
  const error = checkOperation(params.operation, request.method);
  if (error) return error;
  let form: FormData;
  if (
    request.headers.get("Content-Type")?.split(";")[0].trim() ===
    "application/json"
  ) {
    const input = await readJsonBody(request, 16 * 1024);
    if (!input || typeof input !== "object" || Array.isArray(input))
      return Response.json(
        { error: "Expected an object." },
        { status: 400, headers: adminHeaders },
      );
    form = new FormData();
    for (const key of ["email", "password", "csrfToken"] as const) {
      const value = (input as Record<string, unknown>)[key];
      if (typeof value === "string") form.set(key, value);
    }
  } else {
    form = await readFormBody(request, 16 * 1024);
  }
  if (params.operation === "login") return loginAdmin(request, form, true);
  if (params.operation === "logout") return logoutAdmin(request, form, true);
  return refreshAdmin(request, form);
}
