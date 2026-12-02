// Keep one request or timer active while the storefront is visible.
export function watchCatalog(revision: string, revalidate: () => Promise<void>, setUnavailable: (value: boolean) => void) {
  let timer: ReturnType<typeof setTimeout>;
  let stopped = false;
  let checking = false;
  const controller = new AbortController();
  function schedule() {
    clearTimeout(timer);
    if (!stopped && !document.hidden) timer = setTimeout(check, 30_000);
  }
  async function check() {
    clearTimeout(timer);
    if (document.hidden || stopped || checking) return;
    checking = true;
    try {
      const response = await fetch("/api/catalog/revision", {
        headers: { "If-None-Match": `"catalog-${revision}"` }, cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]),
      });
      if (response.status !== 304) {
        if (!response.ok) throw new Error("Revision unavailable");
        if ((await response.json()).revision !== revision && !stopped) await revalidate();
      }
      if (!stopped) setUnavailable(false);
    } catch {
      if (!stopped) setUnavailable(true);
    } finally {
      checking = false;
      schedule();
    }
  }
  function visibility() {
    if (document.hidden) clearTimeout(timer);
    else void check();
  }
  schedule();
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("online", check);
  return () => {
    stopped = true;
    controller.abort();
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("online", check);
  };
}
