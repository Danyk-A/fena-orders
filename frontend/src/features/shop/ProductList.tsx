import type { Currency, Product } from '../../api/types';
import type { Basket } from '../../hooks/useBasket';
import { ProductRow } from './ProductRow';

export function ProductList({ products, currency, basket }: { products: Product[]; currency: Currency; basket: Basket }) {
  return (
    <ul className="product-list">
      {products.map((p) => (
        <ProductRow
          key={p.id}
          product={p}
          currency={currency}
          quantity={basket.quantityOf(p.id)}
          onQuantityChange={(q) => basket.setQuantity(p, q)}
        />
      ))}
    </ul>
  );
}
