import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type PointerEvent,
} from "react";
import { Link } from "../components/LocalizedLink";
import { useFetcher, useRouteLoaderData } from "react-router";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  LoaderCircle,
  Package,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { useStore } from "../state/Store";
import { money } from "../data/products";
import { useCatalog } from "../state/Catalog";
import { ProductImage } from "../components/ProductCard";
import { colorImages } from "../domain/productColors";
import { itemKey } from "../state/storeCore";
import { WhatsAppOrderOption } from "../components/WhatsAppLink";
import { useLocale } from "../i18n/Locale";
import { SplitTitle } from "../components/HeroSection";
import { CountingMoney } from "./Cart";
import type { CheckoutQuote } from "../server/commerce/adapters.server";

const hearts = Array.from({ length: 14 }, (_, i) => ({
  angle: i * (360 / 14),
  distance: 80 + (i % 3) * 28,
  delay: (i % 4) * 0.04,
}));
function spotlight(event: PointerEvent<HTMLElement>) {
  const box = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty(
    "--mx",
    `${event.clientX - box.left}px`,
  );
  event.currentTarget.style.setProperty("--my", `${event.clientY - box.top}px`);
}

type OrderReply = {
  error?: string;
  errorCode?: string;
  quote?: CheckoutQuote;
  orderNumber?: string;
  totals?: { totalCents: number };
  paymentMethod?: string;
  recovered?: false;
};
type Shipping = {
  fullName: string;
  mobile: string;
  email: string;
  governorate: string;
  cityArea: string;
  streetBuilding: string;
  landmark: string;
  deliveryNotes: string;
  promoCode: string;
};
const initialShipping: Shipping = {
  fullName: "",
  mobile: "",
  email: "",
  governorate: "",
  cityArea: "",
  streetBuilding: "",
  landmark: "",
  deliveryNotes: "",
  promoCode: "",
};
const governorates = [
  "Beirut",
  "Mount Lebanon",
  "North Lebanon",
  "Akkar",
  "Bekaa",
  "Baalbek-Hermel",
  "South Lebanon",
  "Nabatieh",
];
const fields: {
  key: keyof Shipping;
  label: string;
  required?: boolean;
  type?: string;
  autoComplete?: string;
  full?: boolean;
}[] = [
  {
    key: "fullName",
    label: "Full name",
    required: true,
    autoComplete: "name",
    full: true,
  },
  {
    key: "mobile",
    label: "Lebanese mobile number",
    required: true,
    type: "tel",
    autoComplete: "tel",
  },
  {
    key: "email",
    label: "Email (optional)",
    type: "email",
    autoComplete: "email",
  },
  {
    key: "cityArea",
    label: "City or area",
    required: true,
    autoComplete: "address-level2",
  },
  {
    key: "streetBuilding",
    label: "Street and building",
    required: true,
    autoComplete: "street-address",
    full: true,
  },
  { key: "landmark", label: "Landmark (optional)" },
  { key: "promoCode", label: "Promo code (optional)" },
];
export default function Checkout() {
  const { productById } = useCatalog();
  const { language, t } = useLocale();
  const { cart, totals, dispatch } = useStore();
  const fetcher = useFetcher<OrderReply>();
  const commerceMode = useRouteLoaderData<{ commerceMode?: boolean }>(
    "root",
  )?.commerceMode;
  const [paymentMethod, setPaymentMethod] = useState("cash_on_delivery");
  const [requestKey, setRequestKey] = useState<string | null>(null);
  const [recovering, setRecovering] = useState(true);
  const [recoveryFailed, setRecoveryFailed] = useState(false);
  const recoveryInFlight = useRef(false);
  const initialized = useRef(false);
  const submitRequest = fetcher.submit;
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    let key = crypto.randomUUID();
    try {
      const stored = sessionStorage.getItem("boys-girlz:checkout-request");
      const validStoredKey = Boolean(
        stored &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          stored,
        ),
      );
      if (validStoredKey) key = stored as typeof key;
      sessionStorage.setItem("boys-girlz:checkout-request", key);
      const proof = sessionStorage.getItem("boys-girlz:checkout-proof");
      if (validStoredKey && proof && /^[a-f0-9]{64}$/.test(proof)) {
        recoveryInFlight.current = true;
        submitRequest(
          { intent: "recover", requestKey: key, recoveryProof: proof },
          { method: "post", encType: "application/json" },
        );
      } else {
        sessionStorage.removeItem("boys-girlz:checkout-proof");
      }
    } catch {
      /* A retry remains available in this tab when storage is disabled. */
    }
    setRequestKey(key);
    if (!recoveryInFlight.current) setRecovering(false);
  }, [submitRequest]);
  const [shipping, setShipping] = useState<Shipping>(initialShipping);
  const [review, setReview] = useState(false);
  const [quoted, setQuoted] = useState<{
    quote: CheckoutQuote;
    input: string;
  } | null>(null);
  const [error, setError] = useState("");
  const submittedInput = useRef("");
  const submitting = useRef(false);
  const handledReply = useRef<OrderReply | undefined>(undefined);
  const items = cart.map((item) => ({
    productSlug: item.productId,
    size: item.size || null,
    color: item.color || null,
    quantity: item.quantity,
  }));
  const input = JSON.stringify({ ...shipping, paymentMethod, items });
  const quote = quoted?.input === input ? quoted.quote : null;
  const order = fetcher.data?.orderNumber;
  const confirmedPaymentMethod = fetcher.data?.paymentMethod || paymentMethod;
  useEffect(() => {
    if (!order) return;
    dispatch({ type: "CLEAR_CART" });
    try {
      sessionStorage.removeItem("boys-girlz:checkout-request");
      sessionStorage.removeItem("boys-girlz:checkout-proof");
    } catch {
      /* Storage is optional. */
    }
  }, [order, dispatch]);
  useEffect(() => {
    if (fetcher.state !== "idle") return;
    submitting.current = false;
    if (!fetcher.data || handledReply.current === fetcher.data) return;
    handledReply.current = fetcher.data;
    if (recoveryInFlight.current) {
      recoveryInFlight.current = false;
      setRecovering(false);
      setRecoveryFailed(Boolean(fetcher.data.error));
      if (fetcher.data.recovered === false) {
        try { sessionStorage.removeItem("boys-girlz:checkout-proof"); } catch { /* Storage is optional. */ }
      }
    }
    if (fetcher.data?.quote && submittedInput.current === input) {
      setQuoted({ quote: fetcher.data.quote, input });
      setReview(true);
      try {
        sessionStorage.setItem(
          "boys-girlz:checkout-proof",
          fetcher.data.quote.recoveryProof,
        );
      } catch {
        /* Storage is optional. */
      }
    }
    setError(
      fetcher.data?.errorCode === "quote_changed"
        ? "Your order total changed. Please review the updated quote and confirm again."
        : fetcher.data?.error || "",
    );
  }, [fetcher.data, fetcher.state, input]);
  const update = (key: keyof Shipping, value: string) => {
    setShipping((current) => ({ ...current, [key]: value }));
    setReview(false);
    setError("");
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      !requestKey ||
      recovering ||
      submitting.current ||
      fetcher.state !== "idle"
    )
      return;
    submitting.current = true;
    submittedInput.current = input;
    setError("");
    fetcher.submit(
      {
        ...shipping,
        paymentMethod,
        requestKey,
        intent: review && quote ? "place-order" : "quote",
        ...(review && quote ? { quoteToken: quote.token } : {}),
        items,
      },
      { method: "post", encType: "application/json" },
    );
  };
  const translatedError =
    error && language === "ar" && t(error) === error
      ? t("We couldn't complete your request. Please try again or contact the shop.")
      : t(error);
  if (order)
    return (
      <div className="page-width success-page checkout-done" role="status">
        <span className="contact-sent-burst" aria-hidden="true">
          {hearts.map((heart, i) => (
            <i
              key={i}
              style={
                {
                  "--angle": `${heart.angle}deg`,
                  "--distance": `${heart.distance}px`,
                  "--delay": `${heart.delay}s`,
                } as CSSProperties
              }
            >
              ♥
            </i>
          ))}
        </span>
        <span className="contact-sent-check" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path d="M5 12.5l4.2 4.2L19 7" />
          </svg>
        </span>
        <h1 className="contact-title">
          <SplitTitle
            text={t("Your order has been received.")}
            byWord={language === "ar"}
          />
        </h1>
        <p>
        {confirmedPaymentMethod === "whish" ? (
            <>
              {t("Order")} <strong>{order}</strong>{" "}
              {t(
                "is awaiting Whish payment verification. The shop will confirm the transfer.",
              )}
            </>
          ) : language === "ar" ? (
            <>
              الطلب <strong>{order}</strong> بانتظار التأكيد. يُرجى تجهيز المبلغ
              نقداً عند التوصيل.
            </>
          ) : (
            <>
              Order <strong>{order}</strong> is awaiting confirmation. Please
              have cash ready when it is delivered.
            </>
          )}
        </p>
        <p className="checkout-done-total">
          {language === "ar" ? "المجموع:" : "Total:"}{" "}
          {money((fetcher.data?.totals?.totalCents ?? 0) / 100)}
        </p>
        <Link to="/shop" className="bh-cta" onPointerMove={spotlight}>
          <span className="bh-cta-shine" aria-hidden="true" />
          <span className="bh-cta-label">{t("Continue shopping")}</span>
          <span className="bh-cta-arrow" aria-hidden="true">
            <ArrowRight size={16} />
          </span>
        </Link>
      </div>
    );
  if (recovering)
    return (
      <div className="page-width empty-state" role="status">
        {t("Checking your previous order…")}
      </div>
    );
  if (!cart.length)
    return (
      <div className="page-width empty-state bag-empty">
        <span className="bag-empty-art" aria-hidden="true">
          <span className="home-mascot home-mascot-boy" />
          <span className="bag-empty-icon">
            <Package size={42} strokeWidth={1.4} />
          </span>
          <span className="home-mascot home-mascot-girl" />
        </span>
        <h1>{t("Your bag is empty.")}</h1>
        <p>{t("Add an item before checking out.")}</p>
        {error && <p className="form-error" role="alert">{translatedError}</p>}
        {recoveryFailed && <button type="button" className="glass-button" onClick={() => window.location.reload()}>{t("Retry previous order")}</button>}
        <Link to="/shop" className="bh-cta" onPointerMove={spotlight}>
          <span className="bh-cta-shine" aria-hidden="true" />
          <span className="bh-cta-label">{t("Explore the shop")}</span>
          <span className="bh-cta-arrow" aria-hidden="true">
            <ArrowRight size={16} />
          </span>
        </Link>
      </div>
    );
  const sending = fetcher.state !== "idle";
  const reviewing = review && Boolean(quote);
  const quotedTotals = quote
    ? {
        subtotal: quote.subtotalCents / 100,
        discount: quote.discountCents / 100,
        shipping: quote.shippingCents / 100,
        total: quote.totalCents / 100,
      }
    : totals;
  const field = (key: keyof Shipping) => {
    const spec = fields.find((f) => f.key === key)!;
    return (
      <div className={`float-field ${spec.full ? "full" : ""}`} key={key}>
        <input
          id={`co-${key}`}
          required={spec.required}
          disabled={sending}
          type={spec.type || "text"}
          autoComplete={spec.autoComplete}
          placeholder=" "
          value={shipping[key]}
          onChange={(e) => update(key, e.target.value)}
        />
        <label htmlFor={`co-${key}`}>{t(spec.label)}</label>
        <Check className="float-ok" size={16} aria-hidden="true" />
      </div>
    );
  };
  const filled = (Object.keys(initialShipping) as (keyof Shipping)[]).filter(
    (key) => shipping[key],
  );
  const labelFor = (key: keyof Shipping) =>
    key === "governorate"
      ? "Governorate"
      : key === "deliveryNotes"
        ? "Delivery notes (optional)"
        : fields.find((f) => f.key === key)!.label;
  return (
    <div className="checkout-page checkout-v2">
      <section className="contact-hero page-width">
        <div className="about-fields" aria-hidden="true">
          <span className="about-field about-field-pink" />
          <span className="about-field about-field-blue" />
        </div>
        <span className="bh-kicker">
          <span className="bh-pulse" aria-hidden="true">
            <Truck size={13} />
          </span>
          {t("Delivery all over Lebanon")}
        </span>
        <h1 className="contact-title">
          <SplitTitle text={t("Checkout")} byWord={language === "ar"} />
        </h1>
        <p className="contact-lead">
          {t(
            "Review your confirmed total before placing a Cash on Delivery or Whish order.",
          )}
        </p>
      </section>
      <div className="page-width">
        <ol
          className={`checkout-steps checkout-progress ${reviewing ? "is-review" : ""}`}
        >
          <li
            className={reviewing ? "complete" : "current"}
            aria-current={!reviewing ? "step" : undefined}
          >
            <span>{reviewing ? <Check size={15} /> : 1}</span>{" "}
            {t("Delivery details")}
          </li>
          <li
            className={reviewing ? "current" : ""}
            aria-current={reviewing ? "step" : undefined}
          >
            <span>2</span> {t("Review and order")}
          </li>
        </ol>
        <div className="checkout-layout">
          <section className="checkout-panel checkout-glass">
            <form onSubmit={submit} aria-busy={sending}>
              <h2>
                <span className="checkout-panel-icon" aria-hidden="true">
                  <Truck size={20} />
                </span>{" "}
                {t(
                  reviewing
                    ? "Review your details"
                    : "Where should we deliver?",
                )}
              </h2>
              {reviewing ? (
                <dl className="review-list">
                  {filled.map((key) => (
                    <div key={key}>
                      <dt>{t(labelFor(key))}</dt>
                      <dd>
                        {key === "governorate"
                          ? t(shipping[key])
                          : shipping[key]}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <div className="form-grid checkout-fields">
                  {field("fullName")}
                  {field("mobile")}
                  {field("email")}
                  <div className="float-field float-select">
                    <select
                      id="co-governorate"
                      required
                      disabled={sending}
                      value={shipping.governorate}
                      onChange={(e) => update("governorate", e.target.value)}
                    >
                      <option value="">{t("Choose a governorate")}</option>
                      {governorates.map((name) => (
                        <option key={name} value={name}>
                          {t(name)}
                        </option>
                      ))}
                    </select>
                    <label htmlFor="co-governorate">{t("Governorate")}</label>
                    <ChevronDown
                      className="float-chevron"
                      size={17}
                      aria-hidden="true"
                    />
                  </div>
                  {field("cityArea")}
                  {field("streetBuilding")}
                  {field("landmark")}
                  {field("promoCode")}
                  <div className="float-field full">
                    <textarea
                      id="co-deliveryNotes"
                      disabled={sending}
                      rows={3}
                      placeholder=" "
                      value={shipping.deliveryNotes}
                      onChange={(e) => update("deliveryNotes", e.target.value)}
                    />
                    <label htmlFor="co-deliveryNotes">
                      {t("Delivery notes (optional)")}
                    </label>
                  </div>
                </div>
              )}
              <div className="delivery-option delivery-glass">
                <span className="delivery-glass-icon" aria-hidden="true">
                  <Truck size={22} />
                </span>
                <div>
                  <strong>{t("Delivery in Lebanon")}</strong>
                  <p>
                    {t(
                      paymentMethod === "whish"
                        ? "Whish transfer · The shop verifies payment before confirming your order"
                        : "Cash on Delivery · Delivery timing confirmed with the shop",
                    )}
                  </p>
                </div>
              </div>
              {commerceMode && (
                <div className="float-field float-select">
                  <select
                    id="co-payment"
                    aria-label={t("Payment method")}
                    value={paymentMethod}
                    disabled={sending}
                    onChange={(e) => {
                      setPaymentMethod(e.target.value);
                      setReview(false);
                      setError("");
                    }}
                  >
                    <option value="cash_on_delivery">
                      {t("Cash on Delivery")}
                    </option>
                    <option value="whish">
                      {t("Whish — awaiting verification")}
                    </option>
                  </select>
                  <label htmlFor="co-payment">{t("Payment method")}</label>
                </div>
              )}
              {reviewing && (
                <p className="demo-disclosure">
                  {t("Payment method:")}{" "}
                  <strong>
                    {paymentMethod === "whish"
                      ? t("Whish")
                      : t("Cash on Delivery")}
                  </strong>
                  .{" "}
                  {t(
                    "This quote includes your promo code and delivery. Availability is checked again when you confirm.",
                  )}
                </p>
              )}
              {error && (
                <p className="form-error" role="alert">
                  {translatedError}
                </p>
              )}
              <div className="step-buttons">
                {reviewing && (
                  <button
                    className="glass-button"
                    type="button"
                    disabled={sending}
                    onClick={() => {
                      setReview(false);
                      setError("");
                    }}
                  >
                    <ArrowLeft size={15} /> {t("Edit details")}
                  </button>
                )}
                <button
                  className={`bh-cta checkout-submit ${sending ? "is-sending" : ""}`}
                  type="submit"
                  disabled={sending || !requestKey}
                  onPointerMove={spotlight}
                >
                  <span className="bh-cta-spot" aria-hidden="true" />
                  <span className="bh-cta-shine" aria-hidden="true" />
                  <span className="bh-cta-label">
                    {t(
                      sending
                        ? "Checking your order…"
                        : reviewing
                          ? paymentMethod === "whish"
                            ? "Place Whish order"
                            : "Place Cash on Delivery order"
                          : "Review order",
                    )}
                  </span>
                  <span className="bh-cta-arrow" aria-hidden="true">
                    {sending ? (
                      <LoaderCircle size={16} className="spin" />
                    ) : (
                      <ArrowRight size={16} />
                    )}
                  </span>
                </button>
              </div>
            </form>
          </section>
          <aside
            className="order-summary bag-summary"
            aria-label={t("Order summary")}
          >
            <h2>
              <ShoppingBag size={19} aria-hidden="true" /> {t("Your bag")}
            </h2>
            <div className="checkout-items">
              {cart.map((item) => {
                const product = productById(item.productId);
                if (!product) return null;
                const line = quote?.items.find(
                  (candidate) =>
                    candidate.productSlug === item.productId &&
                    (candidate.size || "") === item.size &&
                    (candidate.color || "") === item.color,
                );
                return (
                  <div key={itemKey(item)}>
                    <span className="checkout-thumb">
                      <ProductImage
                        product={{
                          ...product,
                          imageUrl:
                            colorImages(product, item.color)[0] ||
                            product.imageUrl,
                        }}
                      />
                      <b>{item.quantity}</b>
                    </span>
                    <div>
                      <strong>{language === "ar" ? product.nameAr?.trim() || t(product.name) : line?.name || product.name}</strong>
                      <span>
                        {item.size && `${t(item.size)} · `}
                        {t(item.color)} · {language === "ar" ? "الكمية" : "Qty"}{" "}
                        {item.quantity}
                      </span>
                    </div>
                    <span>
                      {money(
                        line
                          ? (line.unitPriceCents * line.quantity) / 100
                          : product.price * item.quantity,
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="summary-line">
              <span>{t("Subtotal")}</span>
              <span>
                <CountingMoney value={quotedTotals.subtotal} />
              </span>
            </div>
            {quotedTotals.discount > 0 && (
              <div className="summary-line">
                <span>{t("Discount")}</span>
                <span>−{money(quotedTotals.discount)}</span>
              </div>
            )}
            <div className="summary-line">
              <span>{t("Delivery")}</span>
              <span>
                {quotedTotals.shipping ? (
                  <CountingMoney value={quotedTotals.shipping} />
                ) : (
                  t("FREE")
                )}
              </span>
            </div>
            <div className="summary-line summary-strong">
              <span>
                {t(
                  quote
                    ? paymentMethod === "whish"
                      ? "Total to transfer with Whish"
                      : "Total to pay on delivery"
                    : "Estimated total",
                )}
              </span>
              <span>
                <CountingMoney value={quotedTotals.total} />
              </span>
            </div>
            <p className="small-muted">
              {t(
                "Review order to confirm prices, discounts and delivery. Discounts may change delivery eligibility. No payment is collected online.",
              )}
            </p>
            <WhatsAppOrderOption cart={cart} />
          </aside>
        </div>
      </div>
    </div>
  );
}
