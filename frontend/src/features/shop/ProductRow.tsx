import type { Currency, Product } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Stepper } from '../../components/ui/Stepper';
import { LOW_STOCK_THRESHOLD } from '../../constants';
import { maxQuantity } from '../../hooks/useBasket';
import { money } from '../../lib/format';

/** What the customer needs to know about availability, in their words. */
function availabilityNote(product: Product, currency: Currency): string {
  if (product.priceMinor === null) return `Not sold in ${currency}`;
  if (product.inStock > 0) return product.inStock <= LOW_STOCK_THRESHOLD ? `Only ${product.inStock} left` : `${product.inStock} in stock`;
  return product.allowSellingWhenOutOfStock ? 'Made to order' : 'Sold out';
}

interface ProductRowProps {
  product: Product;
  currency: Currency;
  quantity: number;
  onQuantityChange: (quantity: number) => void;
}

export function ProductRow({ product, currency, quantity, onQuantityChange }: ProductRowProps) {
  const disabled = !product.purchasable;
  return (
    <li className="product" data-disabled={disabled || undefined} data-testid={`product-${product.id}`}>
      <div className="product__info">
        <h3>{product.name}</h3>
        <p className="muted">{product.shortDescription}</p>
        <p className="product__stock">
          {product.category && <span className="product__category">{product.category}</span>}
          {availabilityNote(product, currency)}
        </p>
      </div>
      <div className="product__price">{product.priceMinor !== null ? money(product.priceMinor, currency) : '—'}</div>
      <div className="product__qty">
        {quantity === 0 ? (
          <Button disabled={disabled} onClick={() => onQuantityChange(1)}>
            Add
          </Button>
        ) : (
          <Stepper value={quantity} max={maxQuantity(product)} onChange={onQuantityChange} label={`Quantity of ${product.name}`} />
        )}
      </div>
    </li>
  );
}
