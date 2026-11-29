type SaleProduct = {
  archived: boolean;
  published: boolean;
  visibility: string;
  colorDetails: { name: string; available: boolean }[];
};

export const MAX_SALE_QUANTITY = 999;

export function offersVariant(
  product: SaleProduct,
  color: string,
  online: boolean,
) {
  if (product.archived) return false;
  if (!online) return true;
  return (
    product.published &&
    product.visibility === "website_and_pos" &&
    (!product.colorDetails.length ||
      product.colorDetails.some(
        (entry) => entry.name === color && entry.available,
      ))
  );
}

export function saleQuantityLimit(stock: number, online: boolean) {
  return online ? Math.max(0, Math.min(10, stock)) : MAX_SALE_QUANTITY;
}
