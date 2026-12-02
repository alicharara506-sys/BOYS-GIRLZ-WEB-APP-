import type { ColorMode, ProductColor } from "../domain/productColors";

export type Category =
  | "Boys"
  | "Girls"
  | "Unisex"
  | "Accessories"
  | "Maternity"
  | "Toys"
  | "Outlet"
  | "Sale";
export type ModelKind =
  "romper" | "cardigan" | "set" | "boots" | "bunny" | "dress" | "duck";
export interface Product {
  id: string;
  name: string;
  price: number;
  originalPrice?: number;
  category: Category;
  gender: "Boys" | "Girls" | "Unisex" | null;
  condition: "new" | "like-new";
  productType: string;
  image: number;
  imageUrl?: string | null;
  available?: boolean;
  sizes: string[];
  colors: string[];
  model: ModelKind;
  isNew: boolean;
  createdAt?: string;
  description: string;
  // The product's brand, from the approved list in brands.ts; not yet assigned for any product.
  brand?: string;
  // Arabic name and description entered in the admin; empty for older products, which use the
  // built-in translations instead.
  nameAr?: string;
  descriptionAr?: string;
  // Per-color swatch, photos and availability (see domain/productColors.ts). Products saved
  // before color details existed have none and keep their single photo.
  colorMode?: ColorMode;
  colorVariants?: ProductColor[];
}

export function newestFirst(a: Pick<Product, "id" | "createdAt">, b: Pick<Product, "id" | "createdAt">): number {
  return (Date.parse(b.createdAt || "") || 0) - (Date.parse(a.createdAt || "") || 0) || a.id.localeCompare(b.id);
}
export const categories: Category[] = [
  "Boys",
  "Girls",
  "Unisex",
  "Accessories",
  "Maternity",
  "Toys",
  "Outlet",
  "Sale",
];
export const colorHex: Record<string, string> = {
  Blue: "#9bbbd7",
  Pink: "#e6afb3",
  Cream: "#e9decc",
  Sage: "#b6c8b4",
  Gold: "#e7c777",
};
export const sizeOptions = [
  "New Born",
  "0–3 Months",
  "3–6 Months",
  "6–9 Months",
  "9–12 Months",
  "12–18 Months",
  "18–24 Months",
  "2–3 Years",
  "3–4 Years",
  "4–5 Years",
  "5–6 Years",
] as const;
// Approximate child height for each size, in cm (standard height-based sizing; brands vary a little).
export const sizeHeights: Record<string, string> = {
  "New Born": "up to 56", "0–3 Months": "56–62", "3–6 Months": "62–68", "6–9 Months": "68–74",
  "9–12 Months": "74–80", "12–18 Months": "80–86", "18–24 Months": "86–92", "2–3 Years": "92–98",
  "3–4 Years": "98–104", "4–5 Years": "104–110", "5–6 Years": "110–116",
};
export const money = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    n,
  );
export const matchesCategory = (product: Product, category: Category) =>
  category === "Sale" ? product.condition === "new" && Boolean(product.originalPrice)
    : category === "Outlet" ? product.condition === "like-new"
      : category === "Boys" || category === "Girls" || category === "Unisex"
        ? product.gender === category && !["Toys", "Accessories", "Maternity"].includes(product.category)
        : product.category === category;
