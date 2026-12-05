/** Read access to products (owned by the Products module; the Orders module only reads them). */
import type { Currency, Product } from '@prisma/client';
import type { Deps } from '../deps.js';

/** Price in minor units, or null if the product is not sold in that currency. */
export function priceIn(product: Product, currency: Currency): number | null {
  return currency === 'GBP' ? product.priceGbpMinor : product.priceEurMinor;
}

export function hasStockFor(product: Product, quantity: number): boolean {
  return product.allowSellingWhenOutOfStock || product.inStock >= quantity;
}

/** Stock below zero means back-orders; customers just see "none in stock". */
export const visibleStock = (product: Product) => Math.max(product.inStock, 0);

export function listProducts(deps: Deps) {
  return deps.prisma.product.findMany({ orderBy: { name: 'asc' } });
}

export function toProductDto(product: Product, currency?: Currency) {
  const priceMinor = currency ? priceIn(product, currency) : null;
  return {
    id: product.id,
    name: product.name,
    shortDescription: product.shortDescription,
    category: product.category,
    inStock: visibleStock(product),
    allowSellingWhenOutOfStock: product.allowSellingWhenOutOfStock,
    priceList: { gbpMinor: product.priceGbpMinor, eurMinor: product.priceEurMinor },
    priceMinor,
    purchasable: (currency === undefined || priceMinor !== null) && hasStockFor(product, 1),
  };
}
