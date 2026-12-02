// Router matches decoded segments, including percent-encoded letters. Keep escaped
// slashes within their segment so callers use the same route boundaries.
export function routePathname(pathname) {
  try {
    return pathname
      .split("/")
      .map((segment) => decodeURIComponent(segment).replaceAll("/", "%2F"))
      .join("/");
  } catch {
    return pathname;
  }
}

export function isAdminPath(pathname) {
  return /^\/admin(?:\/|\.data(?:\/|$)|$)/i.test(routePathname(pathname));
}
