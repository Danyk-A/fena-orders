import { useMemo, useState } from 'react';
import type { Product } from '../api/types';
import { MAX_QUANTITY_PER_ITEM } from '../constants';

/** Largest quantity the customer may pick: limited by stock unless back-orders are allowed. */
export function maxQuantity(product: Product): number {
  return product.allowSellingWhenOutOfStock ? MAX_QUANTITY_PER_ITEM : Math.min(MAX_QUANTITY_PER_ITEM, product.inStock);
}

/** Basket state: product id -> quantity, clamped to what can be ordered. */
export function useBasket() {
  const [quantities, setQuantities] = useState<Record<string, number>>({});

  const items = useMemo(
    () => Object.entries(quantities).filter(([, q]) => q > 0).map(([productId, quantity]) => ({ productId, quantity })),
    [quantities],
  );

  return {
    items,
    itemCount: items.reduce((n, i) => n + i.quantity, 0),
    isEmpty: items.length === 0,
    quantityOf: (productId: string) => quantities[productId] ?? 0,
    setQuantity: (product: Product, quantity: number) =>
      setQuantities((q) => ({ ...q, [product.id]: Math.max(0, Math.min(quantity, maxQuantity(product))) })),
    clear: () => setQuantities({}),
  };
}

export type Basket = ReturnType<typeof useBasket>;
