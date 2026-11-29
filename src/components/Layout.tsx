import { Link, NavLink, useNavigate } from "./LocalizedLink";
import { useLocation } from "react-router-dom";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  Search,
  Heart,
  ShoppingBag,
  Menu,
  X,
  ArrowRight,
  ChevronDown,
} from "lucide-react";
import { useStore } from "../state/Store";
import { money } from "../data/products";
import MenuIcon from "./MenuIcon";
import { linkCount, linkLabel, useSiteMenu } from "../state/siteMenu";
import type { MenuLink } from "../domain/menu";
import { useCatalog } from "../state/Catalog";
import { ProductImage } from "./ProductCard";
import { useLocale } from "../i18n/Locale";
export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="Boys and Girlz home">
      <img className="brand-logo-image" src="/assets/boys-girlz-logo.webp" alt="Boys & Girlz" width="720" height="241" />
    </Link>
  );
}
export function Modal({
  open,
  onClose,
  title,
  children,
  drawer = false,
  className = "",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  drawer?: boolean;
  className?: string;
}) {
  const { language } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const backdropDown = useRef(false);
  useEffect(() => {
    const d = ref.current;
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (open && d && !d.open) d.showModal();
    if (!open && d?.open) d.close();
    if (open) {
      const old = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        if (d?.open) d.close();
        document.body.style.overflow = old;
        if (returnFocus?.isConnected) returnFocus.focus();
      };
    }
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`modal ${drawer ? "drawer" : ""} ${className}`}
      aria-label={title}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onPointerDown={(event) => {
        const box = event.currentTarget.getBoundingClientRect();
        backdropDown.current = event.target === event.currentTarget && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom);
      }}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        const outside = e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom;
        if (backdropDown.current && e.target === ref.current && outside) onClose();
        backdropDown.current = false;
      }}
    >
      {/* A plain title, not an h2: every page renders these dialogs, and their titles shouldn't
          sit in the page's heading outline ahead of its H1. The dialog is labelled by aria-label. */}
      <div className="modal-heading">
        <p className="modal-title">{title}</p>
        <button
          className="icon-button"
          onClick={onClose}
          aria-label={language === "ar" ? `إغلاق ${title}` : `Close ${title}`}
        >
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
// Wraps every match of the search in a highlight.
function highlightMatch(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.split(new RegExp(`(${escaped})`, "gi")).map((part, i) => i % 2 ? <mark key={i}>{part}</mark> : part);
}

// One entry of the website menu (set by the owner in the admin): a link to a page of the site, or a
// link to another website, which opens in a new tab.
function MenuAnchor({ link, className, style, onClick, children }: { link: MenuLink; className?: string; style?: CSSProperties; onClick?: () => void; children: ReactNode }) {
  if (link.external) return <a href={link.href} className={className} style={style} onClick={onClick} target="_blank" rel="noopener noreferrer">{children}</a>;
  if (link.href.includes("?")) return <Link to={link.href} className={className} style={style} onClick={onClick}>{children}</Link>;
  return <NavLink to={link.href} end={link.href === "/" || link.href === "/shop"} className={className} style={style} onClick={onClick}>{children}</NavLink>;
}

export function Header() {
  const { products } = useCatalog();
  // The menu the owner set in the admin (Menu & categories).
  const site = useSiteMenu();
  const counts = new Map([...site.shop, ...site.top].map((link) => [link.key, linkCount(products, link)]));
  // Categories with nothing in them right now stay out of the menus (their pages are noindex too).
  // If the catalogue hasn't loaded, every category shows.
  const live = (link: MenuLink) => !products.length || counts.get(link.key) !== 0;
  const shopLinks = site.shop.filter(live);
  const topLinks = site.top.filter(live);
  const { language, setLanguage, t } = useLocale();
  const { count, wishlist, setCartOpen } = useStore();
  const location = useLocation();
  const searchRoute = `${location.pathname}${location.search}`;
  const [searchState, setSearchState] = useState({ open: false, route: searchRoute });
  const searchOpen = searchState.open && searchState.route === searchRoute;
  const setSearchOpen = useCallback((open: boolean) => {
    // Activation can arrive after history changes but before Router commits its new page.
    // Read the address only in the event handler; this also keeps global hotkeys current.
    setSearchState({ open, route: `${window.location.pathname}${window.location.search}` });
  }, []);
  const [activeResult, setActiveResult] = useState(0);
  // ⌘K / Ctrl+K, or / outside a text field, opens search from anywhere.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
      if ((event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) || (event.key === "/" && !typing)) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setSearchOpen]);
  const [mobile, setMobile] = useState(false);
  const [query, setQuery] = useState("");
  const moreRef = useRef<HTMLDetailsElement>(null);
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const hiddenRef = useRef(false);
  const navRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const progressRef = useRef<HTMLSpanElement>(null);
  // Flush at the top of the page, a floating bar once it scrolls. It hides on the way down and
  // returns on the way up, and its bottom line fills with how far down the page the reader is.
  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const room = document.documentElement.scrollHeight - window.innerHeight;
      setScrolled(y > 12);
      let hide = hiddenRef.current;
      if (y < 120) hide = false;
      else if (y > last + 6) hide = true;
      else if (y < last - 6) hide = false;
      hiddenRef.current = hide;
      setHidden(hide);
      document.documentElement.style.setProperty("--hdr-offset", hide ? "0px" : y > 12 ? "92px" : "80px");
      last = y;
      progressRef.current?.style.setProperty("--progress", String(room > 0 ? Math.min(1, y / room) : 0));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); cancelAnimationFrame(frame); };
  }, []);
  // A white pill glides to whichever nav link is under the pointer.
  const movePill = (target: EventTarget | null) => {
    const item = target instanceof Element ? target.closest("a, summary") : null;
    const nav = navRef.current;
    const pill = pillRef.current;
    if (!item || !nav || !pill || !nav.contains(item) || item.closest(".nav-more > div")) return;
    const box = item.getBoundingClientRect();
    const navBox = nav.getBoundingClientRect();
    pill.style.setProperty("--pill-x", `${box.left - navBox.left}px`);
    pill.style.setProperty("--pill-w", `${box.width}px`);
    pill.classList.add("is-visible");
  };
  const hidePill = () => pillRef.current?.classList.remove("is-visible");
  useEffect(() => {
    setMobile(false);
    // A delayed navigation effect must not close a search opened on the new route.
    setSearchState((current) => current.route === searchRoute ? current : { open: false, route: searchRoute });
    if (moreRef.current) moreRef.current.open = false;
  }, [searchRoute]);
  useEffect(() => {
    const onOutside = (event: PointerEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) moreRef.current.open = false;
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && moreRef.current) moreRef.current.open = false;
    };
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("keydown", onEscape);
    };
  }, []);
  // The Shop menu opens on hover after a moment of intent and closes after a short grace.
  const hoverTimer = useRef(0);
  const hoverOpen = (open: boolean) => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => { if (moreRef.current) moreRef.current.open = open; }, open ? 120 : 220);
  };
  const results = products
    .filter((p) =>
      `${p.name} ${p.category} ${t(p.name)} ${t(p.category)}`.toLowerCase().includes(query.toLowerCase()),
    )
    .slice(0, 4);
  const mobileNav = (
    <>
      <NavLink to="/" end>{t("Home")}</NavLink>
      <details className="mobile-shop" open>
        <summary>{t("Shop")} <ChevronDown size={18} aria-hidden="true" /></summary>
        <div>
          {/* Entries that are also header links (such as Sale) are listed once, below. */}
          {shopLinks.filter((link) => !topLinks.some((top) => top.href === link.href)).map((link) => <MenuAnchor key={link.key} link={link}>{linkLabel(link, language, t)}</MenuAnchor>)}
          <NavLink to="/shop" end>{t("Shop all")}</NavLink>
        </div>
      </details>
      {topLinks.map((link) => <MenuAnchor key={link.key} link={link}>{linkLabel(link, language, t)}</MenuAnchor>)}
    </>
  );
  return (
    <>
      <header className={`hdr ${scrolled ? "is-scrolled" : ""} ${hidden ? "is-hidden" : ""}`} onFocusCapture={() => setHidden(false)}>
        <div className="hdr-shell">
          <span className="hdr-ring" aria-hidden="true" />
          <span className="hdr-line" aria-hidden="true">
            <span className="hdr-beam" />
            <span className="hdr-progress" ref={progressRef} />
          </span>
          <div className="nav-inner hdr-inner page-width">
            <Logo />
            <nav className="desktop-nav" aria-label={t("Main navigation")} ref={navRef} onPointerOver={(event) => movePill(event.target)} onPointerLeave={hidePill}>
              <span className="hdr-pill" ref={pillRef} aria-hidden="true" />
              <details ref={moreRef} className="nav-more nav-shop" onPointerEnter={(e) => e.pointerType === "mouse" && hoverOpen(true)} onPointerLeave={(e) => e.pointerType === "mouse" && hoverOpen(false)}>
                <summary>{t("Shop")} <ChevronDown size={15} aria-hidden="true" /></summary>
                <div className="shop-menu">
                  <div className="shop-menu-grid">
                    {shopLinks.map((link) => <MenuAnchor key={link.key} link={link} style={{ "--tint": link.color } as CSSProperties}>
                      <span className="shop-menu-icon" aria-hidden="true"><MenuIcon name={link.icon} size={17} /></span>
                      <span className="shop-menu-name">{linkLabel(link, language, t)}</span>
                      {counts.get(link.key) != null && <span className="shop-menu-count">{counts.get(link.key)}</span>}
                    </MenuAnchor>)}
                  </div>
                  <Link to="/shop" className="shop-menu-all">{t("Shop all")} <ArrowRight size={15} aria-hidden="true" /></Link>
                </div>
              </details>
              {topLinks.map((link) => <MenuAnchor key={link.key} link={link} className={link.href === "/category/sale" ? "nav-sale" : undefined}>{linkLabel(link, language, t)}</MenuAnchor>)}
            </nav>
            <div className="nav-icons">
              <button className="language-switch" type="button" onClick={() => setLanguage(language === "en" ? "ar" : "en")} lang={language === "en" ? "ar" : "en"} aria-label={language === "en" ? "Switch to Arabic" : "التبديل إلى الإنجليزية"}>
                {language === "en" ? "العربية" : "English"}
              </button>
              <button
                className="icon-button"
                onClick={() => setSearchOpen(true)}
                aria-label={t("Search products")}
              >
                <Search size={21} />
              </button>
              <Link
                to="/wishlist"
                className="icon-button"
                aria-label={language === "ar" ? `المفضّلة، ${wishlist.length} منتجات` : `Wishlist, ${wishlist.length} items`}
              >
                <Heart size={22} />
                {wishlist.length > 0 && <span className="tiny-dot" />}
              </Link>
              <button
                id="cart-icon"
                className="icon-button bag-button"
                onClick={() => setCartOpen(true)}
                aria-label={language === "ar" ? `سلّة التسوّق، ${count} منتجات` : `Shopping bag, ${count} items`}
              >
                <ShoppingBag size={21} />
                <span key={count} className="bag-count">
                  {count}
                </span>
              </button>
              <button
                className="icon-button mobile-menu-button"
                aria-label={t("Open navigation")}
                onClick={() => setMobile(true)}
              >
                <Menu size={22} />
              </button>
            </div>
          </div>
        </div>
      </header>
      <Modal
        open={mobile}
        onClose={() => setMobile(false)}
        title={t("Explore a little")}
        drawer
      >
        <nav className="mobile-nav" aria-label={t("Mobile navigation")}>
          {mobileNav}
        </nav>
      </Modal>
      <Modal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title={t("Find a little favorite")}
        className="search-palette"
      >
        <form
          className="search-form palette-field"
          onSubmit={(e) => {
            e.preventDefault();
            setSearchOpen(false);
            const chosen = query ? results[activeResult] : undefined;
            navigate(chosen ? `/product/${chosen.id}` : `/shop?q=${encodeURIComponent(query)}`);
          }}
        >
          <Search size={20} aria-hidden="true" />
          <input
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={searchOpen}
            aria-controls="search-suggestions"
            aria-label={t("Search product name or category")}
            placeholder={t("Try ‘romper’ or ‘toys’")}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActiveResult(0); }}
            onKeyDown={(e) => {
              if (!results.length) return;
              if (e.key === "ArrowDown") { e.preventDefault(); setActiveResult((i) => (i + 1) % results.length); }
              if (e.key === "ArrowUp") { e.preventDefault(); setActiveResult((i) => (i - 1 + results.length) % results.length); }
            }}
            aria-activedescendant={query && results.length ? `search-result-${activeResult}` : undefined}
            autoFocus
          />
          <button type="button" className="palette-esc" aria-label={t("Close")} onClick={() => setSearchOpen(false)}><kbd>Esc</kbd></button>
          <button type="button" className="icon-button palette-go" aria-label={t("Search all products")} onClick={() => { setSearchOpen(false); navigate(`/shop?q=${encodeURIComponent(query)}`); }}>
            <ArrowRight size={18} />
          </button>
        </form>
        {!query && <div className="palette-chips">
          {shopLinks.filter((link) => !link.external).slice(0, 6).map((link) => <Link key={link.key} to={link.href} style={{ "--tint": link.color } as CSSProperties} onClick={() => setSearchOpen(false)}>
            <span aria-hidden="true"><MenuIcon name={link.icon} size={14} /></span> {linkLabel(link, language, t)}
          </Link>)}
        </div>}
        <p className="small-muted palette-count" aria-live="polite">
          {query ? language === "ar" ? `${results.length} اقتراحات` : `${results.length} suggestions` : t("A few little favorites")}
        </p>
        {query.trim() && <Link className="glass-button" to={`/shop?q=${encodeURIComponent(query)}`} onClick={() => setSearchOpen(false)}>{t("View all matching results")} <ArrowRight size={15} /></Link>}
        <div id="search-suggestions" className="search-results palette-results" role="listbox" aria-label={t("Search products")}>
          {results.map((p, index) => (
            <Link key={`${query}-${p.id}`} id={`search-result-${index}`} role="option" aria-selected={index === activeResult} tabIndex={-1}
              className={query && index === activeResult ? "is-active" : ""} style={{ "--i": index } as CSSProperties}
              to={`/product/${p.id}`} onPointerEnter={() => setActiveResult(index)}>
              <ProductImage product={p} />
              <div>
                <strong>{highlightMatch(t(p.name), query)}</strong>
                <span><em>{t(p.category)}</em> {money(p.price)}</span>
              </div>
              <ArrowRight size={16} />
            </Link>
          ))}
          {!results.length && <div className="palette-empty">
            <span className="shop-empty-mascots" aria-hidden="true"><span className="home-mascot home-mascot-boy" /><span className="home-mascot home-mascot-girl" /></span>
            <p>{t("No little matches yet. Try another word.")}</p>
            <Link className="glass-button" to={`/shop?q=${encodeURIComponent(query)}`} onClick={() => setSearchOpen(false)}>{t("Search all products")} <ArrowRight size={15} /></Link>
          </div>}
        </div>
        <div className="palette-keys">
          <span>
            <button type="button" aria-label={language === "ar" ? "النتيجة السابقة" : "Previous result"} disabled={!query || !results.length} onClick={() => setActiveResult((i) => (i - 1 + results.length) % results.length)}><kbd>↑</kbd></button>
            <button type="button" aria-label={language === "ar" ? "النتيجة التالية" : "Next result"} disabled={!query || !results.length} onClick={() => setActiveResult((i) => (i + 1) % results.length)}><kbd>↓</kbd></button>
          </span>
          <button type="button" aria-label={language === "ar" ? "فتح النتيجة" : "Open result"} disabled={!query || !results.length} onClick={() => { setSearchOpen(false); navigate(`/product/${results[activeResult].id}`); }}><kbd>↵</kbd></button>
          <button type="button" aria-label={t("Close")} onClick={() => setSearchOpen(false)}><kbd>Esc</kbd></button>
        </div>
      </Modal>
    </>
  );
}
