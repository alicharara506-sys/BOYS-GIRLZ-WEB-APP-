import Checkout from "../pages/Checkout";
import { localizedMeta } from "../config/meta";
import { data } from "react-router";
import { z, ZodError } from "zod";
import type { Route } from "./+types/checkout";
import {
  builtInStorefront,
  QuoteChangedError,
} from "../server/commerce/adapters.server";
import { CommerceError } from "../server/commerce/rules";
import { readJsonBody } from "../server/request-body.server";

export const meta = localizedMeta(
  "Checkout",
  "Complete a Boys & Girlz order for delivery all over Lebanon.",
  "/checkout",
);

const selectionSchema = z.object({
  intent: z.enum(["quote", "place-order"]).default("place-order"),
  quoteToken: z.string().max(128).optional(),
  fullName: z.string().trim().min(2).max(150),
  mobile: z
    .string()
    .trim()
    .max(30)
    .refine(
      (v) => /^\+?\d{6,15}$/.test(v.replace(/[\s().-]/g, "")),
      "Use a valid phone number.",
    ),
  email: z.union([z.email(), z.literal("")]),
  governorate: z.string().trim().min(1).max(100),
  cityArea: z.string().trim().min(1).max(150),
  streetBuilding: z.string().trim().min(1).max(500),
  landmark: z.string().max(500),
  deliveryNotes: z.string().max(500),
  promoCode: z.string().max(30),
  paymentMethod: z.enum(["cash_on_delivery", "whish"]).optional(),
  requestKey: z.uuid(),
  items: z
    .array(
      z.object({
        productSlug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
        size: z.string().max(40).nullable(),
        color: z.string().max(40).nullable(),
        quantity: z.number().int().min(1).max(10),
      }),
    )
    .min(1)
    .max(30),
});

export async function action({ request }: Route.ActionArgs) {
  const url = new URL(request.url);
  if (request.headers.get("Origin") !== url.origin)
    return data(
      {
        errorCode: "origin",
        error: "This order request could not be verified.",
      },
      { status: 403 },
    );
  try {
    const raw = await readJsonBody(request);
    if (
      raw &&
      typeof raw === "object" &&
      "intent" in raw &&
      raw.intent === "recover"
    ) {
      const recovery = z
        .object({
          requestKey: z.uuid(),
          recoveryProof: z.string().regex(/^[a-f0-9]{64}$/),
        })
        .parse(raw);
      return data(await builtInStorefront.recoverOrder(recovery));
    }
    const payload = selectionSchema.parse(raw);
    if (payload.intent === "quote")
      return data(await builtInStorefront.quoteOrder(payload));
    return data(await builtInStorefront.placeOrder(payload), { status: 201 });
  } catch (error) {
    if (error instanceof QuoteChangedError)
      return data(
        {
          errorCode: "quote_changed",
          error: error.message,
          quote: error.quote,
        },
        { status: 409 },
      );
    if (error instanceof CommerceError)
      return data(
        { errorCode: "unavailable", error: error.message },
        { status: 409 },
      );
    if (error instanceof ZodError)
      return data(
        {
          errorCode: "details",
          error: "Please check your order and delivery details.",
        },
        { status: 400 },
      );
    if (
      error instanceof Response &&
      (error.status === 400 || error.status === 413)
    ) {
      const headers = new Headers(error.headers);
      headers.set("Content-Type", "application/json; charset=utf-8");
      return data(
        {
          errorCode: error.status === 413 ? "size" : "details",
          error: await error.text(),
        },
        { status: error.status, headers },
      );
    }
    if (error instanceof Response) return error;
    throw error;
  }
}
export default Checkout;
