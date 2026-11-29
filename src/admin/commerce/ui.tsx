import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import { createPortal } from "react-dom";
import { Link, useFetcher, useLocation, useSearchParams } from "react-router";
import { LoaderCircle, X } from "lucide-react";
import type { OwnerSaleQuote } from "../../server/commerce/adapters.server";
export const TokenContext = createContext("");
export const usd = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    n / 100,
  );
export const date = (s: string) =>
  new Date(s).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export const amount = (v: FormDataEntryValue | null) =>
  Math.round(Number(v || 0) * 100);
export const str = (f: FormData, k: string) => String(f.get(k) || "").trim();
export const num = (f: FormData, k: string) => Number(f.get(k) || 0);
export const flag = (f: FormData, k: string) => f.get(k) === "on";
export type CommandReply = {
  error?: string;
  success?: string;
  result?: { id?: string; number?: number; code?: string; quote?: OwnerSaleQuote };
  quote?: OwnerSaleQuote;
};
export function useCommand() {
  const token = useContext(TokenContext);
  const fetcher = useFetcher<CommandReply>();
  const inFlight = useRef(false);
  useEffect(() => {
    if (fetcher.state === "idle") inFlight.current = false;
  }, [fetcher.state]);
  const submit = (intent: string, payload: unknown, form?: FormData) => {
    if (inFlight.current || fetcher.state !== "idle") return false;
    inFlight.current = true;
    const fields = {
      csrfToken: token,
      intent,
      payload: JSON.stringify(payload),
    };
    if (form) {
      for (const [name, value] of Object.entries(fields)) form.set(name, value);
    }
    try {
      fetcher.submit(form || fields, {
        method: "post",
        action: "/admin",
        ...(form ? ({ encType: "multipart/form-data" } as const) : {}),
      });
    } catch (error) {
      inFlight.current = false;
      throw error;
    }
    return true;
  };
  const run = (intent: string, payload: unknown) => submit(intent, payload);
  return {
    run,
    submit,
    busy: fetcher.state !== "idle",
    data: fetcher.data,
    fetcher,
  };
}
export function Feedback({ data }: { data?: CommandReply }) {
  return (
    <>
      {data?.error && (
        <div className="co-alert error" role="alert">
          {data.error}
        </div>
      )}
      {data?.success && (
        <div className="co-alert success" role="status">
          {data.success}
          {data.result?.code && (
            <>
              {" "}
              · <strong>{data.result.code}</strong>
            </>
          )}
        </div>
      )}
    </>
  );
}
export function CommandForm({
  intent,
  build,
  children,
  label = "Save changes",
  className = "",
  onSaved,
}: {
  intent: string;
  build: (f: FormData) => unknown;
  children: ReactNode;
  label?: string;
  className?: string;
  onSaved?: (form: HTMLFormElement) => void;
}) {
  const cmd = useCommand();
  const form = useRef<HTMLFormElement>(null);
  const awaitingSave = useRef(false);
  useEffect(() => {
    if (!cmd.busy && awaitingSave.current && cmd.data) {
      awaitingSave.current = false;
      if (cmd.data.success && form.current) onSaved?.(form.current);
    }
  }, [cmd.busy, cmd.data, onSaved]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (cmd.run(intent, build(new FormData(event.currentTarget))))
      awaitingSave.current = true;
  };
  return (
    <form ref={form} className={`co-form ${className}`} onSubmit={submit}>
      <Feedback data={cmd.data} />
      {children}
      <button className="co-button primary" type="submit" disabled={cmd.busy}>
        {cmd.busy ? (
          <>
            <LoaderCircle className="animate-spin" size={16} />
            Saving…
          </>
        ) : (
          label
        )}
      </button>
    </form>
  );
}
export function Field({
  label,
  name,
  type = "text",
  value,
  required = false,
  min,
  step,
  placeholder,
  hint,
}: {
  label: string;
  name: string;
  type?: string;
  value?: string | number;
  required?: boolean;
  min?: number;
  step?: string;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <label className="co-field">
      <span>{label}</span>
      <input
        key={`${name}:${value ?? ""}`}
        name={name}
        type={type}
        defaultValue={value}
        required={required}
        min={min}
        step={step}
        placeholder={placeholder}
      />
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Select({
  label,
  name,
  options,
  value,
}: {
  label: string;
  name: string;
  options: (string | { value: string; label: string })[];
  value?: string;
}) {
  return (
    <label className="co-field">
      <span>{label}</span>
      <select key={`${name}:${value ?? ""}`} name={name} defaultValue={value}>
        {options.map((o) => (
          <option
            key={typeof o === "string" ? o : o.value}
            value={typeof o === "string" ? o : o.value}
          >
            {typeof o === "string" ? o : o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Check({
  name,
  label,
  value,
}: {
  name: string;
  label: string;
  value?: boolean;
}) {
  return (
    <label className="co-check">
      <input
        key={`${name}:${Boolean(value)}`}
        name={name}
        type="checkbox"
        defaultChecked={value}
      />
      {label}
    </label>
  );
}
export function Panel({
  title,
  subtitle,
  children,
  action,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`co-panel ${className}`}>
      {(title || action) && (
        <div className="co-panel-head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function Badge({
  children,
  tone = "",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={`co-badge ${tone}`}>{children}</span>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="co-empty">{children}</div>;
}
type ModalEntry = { panel: HTMLElement; backdrop: HTMLElement };
const modalStack: ModalEntry[] = [];
let modalOverflow = "";
function syncModals() {
  modalStack.forEach(({ panel, backdrop }, index) => {
    const top = index === modalStack.length - 1;
    backdrop.inert = !top;
    backdrop.style.zIndex = String(100 + index);
    panel.setAttribute("aria-modal", String(top));
    if (top) panel.removeAttribute("aria-hidden");
    else panel.setAttribute("aria-hidden", "true");
  });
}
export function Modal({
  title,
  children,
  onClose,
  className = "",
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
}) {
  const dialog = useRef<HTMLElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => setPortalTarget(document.body), []);
  useEffect(() => {
    if (!portalTarget || !dialog.current || !backdrop.current) return;
    const previous = document.activeElement as HTMLElement | null;
    const entry = { panel: dialog.current, backdrop: backdrop.current };
    if (!modalStack.length) modalOverflow = document.body.style.overflow;
    modalStack.push(entry);
    syncModals();
    document.body.style.overflow = "hidden";
    const focusable = () =>
      Array.from(
        dialog.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
        ) || [],
      ).filter((el) => el.getClientRects().length > 0);
    const focusFirst = () => (focusable()[0] || entry.panel).focus();
    focusFirst();
    const keyboard = (event: KeyboardEvent) => {
      if (modalStack.at(-1) !== entry) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
      }
      if (event.key === "Tab") {
        const items = focusable();
        const first = items[0];
        const last = items.at(-1);
        if (!first || !entry.panel.contains(document.activeElement)) {
          event.preventDefault();
          focusFirst();
        } else if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", keyboard);
    return () => {
      document.removeEventListener("keydown", keyboard);
      const wasTop = modalStack.at(-1) === entry;
      modalStack.splice(modalStack.indexOf(entry), 1);
      syncModals();
      if (!modalStack.length) document.body.style.overflow = modalOverflow;
      if (wasTop) {
        if (previous?.isConnected && !previous.closest("[inert]"))
          previous.focus();
        else modalStack.at(-1)?.panel.focus();
      }
    };
  }, [portalTarget]);
  if (!portalTarget) return null;
  return createPortal(
    <div
      ref={backdrop}
      className="co-app co-modal-backdrop"
      onClick={() => {
        if (modalStack.at(-1)?.panel === dialog.current) onClose();
      }}
    >
      <section
        ref={dialog}
        className={`co-modal ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="co-panel-head">
          <h2>{title}</h2>
          <button
            type="button"
            className="co-icon"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </div>,
    portalTarget,
  );
}
export function PrintButton({
  label = "Print / Save PDF",
}: {
  label?: string;
}) {
  return (
    <button className="co-button" type="button" onClick={() => window.print()}>
      {label}
    </button>
  );
}
export function Download({
  kind,
  label,
  from,
  to,
  segment,
}: {
  kind: string;
  label: string;
  from?: string;
  to?: string;
  segment?: string;
}) {
  return (
    <a
      className="co-button"
      href={`/admin/export?kind=${encodeURIComponent(kind)}&from=${from || ""}&to=${to || ""}&segment=${encodeURIComponent(segment || "all")}`}
      download
    >
      {label}
    </a>
  );
}

// Keep typed searches responsive, while the URL remains the source for paging and
// back/forward navigation. Only the settled query reaches the database loader.
export function useAdminSearch() {
  const [params, setParams] = useSearchParams();
  const urlQuery = params.get("q") || "";
  const [query, setQuery] = useState(urlQuery);
  useEffect(() => setQuery(urlQuery), [urlQuery]);
  useEffect(() => {
    if (query === urlQuery) return;
    const timer = window.setTimeout(
      () =>
        setParams(
          (current) => {
            current.set("q", query);
            current.delete("page");
            return current;
          },
          { replace: true },
        ),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [query, urlQuery, setParams]);
  return { params, setParams, query, setQuery };
}

export function HistoryPagination({
  pagination,
  label = "History pagination",
}: {
  pagination: { page: number; pageSize: number; total: number };
  label?: string;
}) {
  const location = useLocation();
  if (pagination.total <= pagination.pageSize && pagination.page <= 1)
    return null;
  const pageUrl = (page: number) => {
    const search = new URLSearchParams(location.search);
    search.set("page", String(page));
    return `${location.pathname}?${search}`;
  };
  return (
    <nav className="co-toolbar" aria-label={label}>
      <span>
        Page {pagination.page} of{" "}
        {Math.max(1, Math.ceil(pagination.total / pagination.pageSize))} ·{" "}
        {pagination.total} records
      </span>
      {pagination.page > 1 && (
        <Link className="co-button" to={pageUrl(pagination.page - 1)}>
          Previous
        </Link>
      )}
      {pagination.page * pagination.pageSize < pagination.total && (
        <Link className="co-button" to={pageUrl(pagination.page + 1)}>
          Next
        </Link>
      )}
    </nav>
  );
}
