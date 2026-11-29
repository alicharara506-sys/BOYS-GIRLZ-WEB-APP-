import {
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { atomic, priceSale, sell, saleFingerprint } from "./sales.server";
import { CommerceError, saleSchema, type SaleInput } from "./rules";
import type { Tx } from "./ledger.server";
import { whatsappPhone } from "../../domain/phone";

export type StorefrontOrder = {
  fullName: string;
  mobile: string;
  email: string;
  governorate: string;
  cityArea: string;
  streetBuilding: string;
  landmark: string;
  deliveryNotes: string;
  promoCode: string;
  paymentMethod?: string;
  requestKey?: string;
  quoteToken?: string;
  items: {
    productSlug: string;
    size: string | null;
    color: string | null;
    quantity: number;
  }[];
};
export type SaleQuote = {
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
  token: string;
};
export type CheckoutQuote = SaleQuote & {
  recoveryProof: string;
  items: {
    productSlug: string;
    name: string;
    size: string;
    color: string;
    quantity: number;
    unitPriceCents: number;
    netCents: number;
  }[];
};
export type OwnerSaleQuote = SaleQuote & {
  items: { variantId: string | null; name: string; quantity: number; unitPriceCents: number; netCents: number }[];
};
export interface StorefrontAdapter {
  name: string;
  quoteOrder(
    input: StorefrontOrder,
  ): Promise<{ quote: CheckoutQuote } | ReturnType<typeof orderReply>>;
  recoverOrder(input: {
    requestKey: string;
    recoveryProof: string;
  }): Promise<ReturnType<typeof orderReply> | { recovered: false }>;
  placeOrder(
    input: StorefrontOrder,
  ): Promise<{ orderNumber: string; totals: { totalCents: number } }>;
}

// Restarting requires a new review of outstanding quotes. Completed-order retries are durable.
// Quote signing follows the documented single-instance deployment boundary.
const quoteSecret = randomBytes(32);
function signQuote(fingerprint: string, amounts: unknown) {
  return createHmac("sha256", quoteSecret)
    .update(JSON.stringify({ fingerprint, amounts }))
    .digest("hex");
}
function matchesQuote(token: string | undefined, expected: string) {
  return Boolean(token && /^[a-f0-9]{64}$/.test(token) &&
    timingSafeEqual(Buffer.from(token), Buffer.from(expected)));
}
function normalizedOrder(input: StorefrontOrder) {
  return {
    fullName: input.fullName.trim(),
    phone: whatsappPhone(input.mobile),
    email: input.email.trim(),
    address: [
      input.governorate,
      input.cityArea,
      input.streetBuilding,
      input.landmark,
    ]
      .map((v) => v.trim())
      .filter(Boolean)
      .join(", "),
    deliveryNotes: input.deliveryNotes.trim(),
    promoCode: input.promoCode.trim().toUpperCase(),
    paymentMethod:
      input.paymentMethod === "whish" ? "whish" : "cash_on_delivery",
    items: input.items
      .map((item) => ({
        productSlug: item.productSlug,
        size: item.size || "One size",
        color: item.color || "Default",
        quantity: item.quantity,
      }))
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
  };
}
export function checkoutFingerprint(input: StorefrontOrder) {
  return createHash("sha256")
    .update(JSON.stringify(normalizedOrder(input)))
    .digest("hex");
}

async function saleSelection(
  tx: Tx,
  input: StorefrontOrder,
): Promise<SaleInput> {
  const normalized = normalizedOrder(input);
  const items = [];
  for (const item of normalized.items) {
    const variant = await tx.variant.findFirst({
      where: {
        product: { slug: item.productSlug },
        size: item.size,
        color: item.color,
      },
    });
    if (!variant)
      throw new CommerceError(
        "An item is no longer available in the selected size and color.",
      );
    items.push({ variantId: variant.id, quantity: item.quantity });
  }
  return {
    requestKey: input.requestKey || randomUUID(),
    channel: "online",
    items,
    promoCode: normalized.promoCode,
    paymentMethod: normalized.paymentMethod as "whish" | "cash_on_delivery",
    customerName: normalized.fullName,
    phone: normalized.phone,
    address: normalized.address,
    note: `${normalized.paymentMethod === "whish" ? "Whish requested — awaiting manual verification. No online payment collected. " : "Cash on delivery. "}${normalized.deliveryNotes}`,
  };
}
function quotation(
  input: StorefrontOrder,
  priced: Awaited<ReturnType<typeof priceSale>>,
): CheckoutQuote {
  const normalized = normalizedOrder(input);
  const amounts = {
    subtotalCents: priced.subtotal,
    discountCents: priced.subtotal - priced.net,
    shippingCents: priced.shipping,
    totalCents: priced.total,
    items: priced.lines.map((line, index) => ({
      productSlug: normalized.items[index].productSlug,
      name: line.name,
      size: line.size,
      color: line.color,
      quantity: line.quantity,
      unitPriceCents: line.unitPrice,
      netCents: line.net,
    })),
  };
  const token = signQuote(checkoutFingerprint(input), amounts);
  return { ...amounts, token, recoveryProof: checkoutFingerprint(input) };
}
export class QuoteChangedError<T extends SaleQuote = CheckoutQuote> extends CommerceError {
  constructor(public quote: T) {
    super("Please review the updated order total and confirm it again.", 409);
  }
}
function orderReply(order: { number: number; total: number; paymentMethod?: string }) {
  return {
    orderNumber: `BG-${String(order.number).padStart(6, "0")}`,
    totals: { totalCents: order.total },
    paymentMethod: order.paymentMethod === "whish" ? "whish" : "cash_on_delivery",
  };
}

export async function quoteStorefrontOrder(tx: Tx, input: StorefrontOrder) {
  const existing = await existingStorefrontOrder(
    tx,
    input.requestKey,
    checkoutFingerprint(input),
  );
  if (existing) return orderReply(existing);
  return {
    quote: quotation(
      input,
      await priceSale(tx, await saleSelection(tx, input)),
    ),
  };
}
async function existingStorefrontOrder(
  tx: Tx,
  requestKey: string | undefined,
  fingerprint: string,
) {
  if (!requestKey) return null;
  const existing = await tx.order.findUnique({
    where: { requestKey },
    select: { channel: true, requestFingerprint: true, number: true, total: true, paymentMethod: true },
  });
  if (
    existing &&
    (existing.channel !== "online" ||
      existing.requestFingerprint !== fingerprint)
  )
    throw new CommerceError(
      "This request key was already used for a different order.",
      409,
    );
  return existing;
}
export async function recoverStorefrontOrder(
  tx: Tx,
  input: { requestKey: string; recoveryProof: string },
) {
  const existing = await existingStorefrontOrder(
    tx,
    input.requestKey,
    input.recoveryProof,
  );
  return existing ? orderReply(existing) : { recovered: false as const };
}
export async function placeStorefrontOrder(tx: Tx, input: StorefrontOrder) {
  const fingerprint = checkoutFingerprint(input);
  const existing = await existingStorefrontOrder(
    tx,
    input.requestKey,
    fingerprint,
  );
  if (existing) return orderReply(existing);
  const selection = await saleSelection(tx, input);
  const confirm = (current: Awaited<ReturnType<typeof priceSale>>) => {
    const quote = quotation(input, current);
    if (!matchesQuote(input.quoteToken, quote.token))
      throw new QuoteChangedError(quote);
  };
  const normalized = normalizedOrder(input);
  const order = await sell(tx, selection, {
    fingerprint,
    confirm,
    // sell confirms the quote before this callback creates even a customer record.
    resolveCustomer: () =>
      tx.customer.upsert({
        where: { phone: normalized.phone },
        update: {},
        create: {
          name: normalized.fullName,
          phone: normalized.phone,
          email: normalized.email,
          address: normalized.address,
          demo: false,
          consentWhatsapp: false,
        },
      }),
  });
  return orderReply(order);
}

function ownerQuotation(raw: SaleInput, priced: Awaited<ReturnType<typeof priceSale>>): OwnerSaleQuote {
  const input = saleSchema.parse(raw);
  if (input.channel !== "online") throw new CommerceError("Only online orders use this review.");
  // Payment is selected after reviewing the goods; it cannot change the quoted prices.
  const fingerprint = saleFingerprint({ ...input, payments: [], cashTendered: 0, note: "" });
  const amounts = {
    subtotalCents: priced.subtotal, discountCents: priced.subtotal - priced.net,
    shippingCents: priced.shipping, totalCents: priced.total,
    items: priced.lines.map((line) => ({ variantId: line.variantId, name: line.name,
      quantity: line.quantity, unitPriceCents: line.unitPrice, netCents: line.net })),
  };
  return { ...amounts, token: signQuote(fingerprint, amounts) };
}
export async function quoteOwnerSale(tx: Tx, raw: SaleInput) {
  return ownerQuotation(raw, await priceSale(tx, raw));
}
export async function placeOwnerSale(tx: Tx, raw: SaleInput, token?: string) {
  if (saleSchema.parse(raw).channel !== "online") throw new CommerceError("Only online orders use this review.");
  return sell(tx, raw, {
    fingerprint: saleFingerprint(raw),
    confirm: (priced) => {
      const quote = ownerQuotation(raw, priced);
      if (!matchesQuote(token, quote.token)) throw new QuoteChangedError(quote);
    },
  });
}

// External payment settlement must be verified by the owner before recording a payment.
export const builtInStorefront: StorefrontAdapter = {
  name: "Boys & Girlz storefront",
  quoteOrder: (input) => atomic((tx) => quoteStorefrontOrder(tx, input)),
  recoverOrder: (input) => atomic((tx) => recoverStorefrontOrder(tx, input)),
  placeOrder: (input) => atomic((tx) => placeStorefrontOrder(tx, input)),
};
