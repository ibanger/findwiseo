import { Link } from 'react-router-dom';
import { formatPrice } from '../lib/api.js';
import PriceEstimate from './PriceEstimate.jsx';

// Shows a product from the catalogue. Price is the lowest current offer from the database.
// The image is the one supplied by the connected data source. When there is none, a typographic panel is shown
// instead: never a stock photo, which would misrepresent the product.
export default function ProductCard({ product }) {
  const initial = (product.name || '?').trim().charAt(0).toUpperCase();
  return (
    <article className="product-card">
      <div className="product-card__media">
        {product.imageUrl ? (
          <img src={product.imageUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" width="320" height="400" />
        ) : (
          <span className="product-card__monogram" aria-hidden="true">{initial}</span>
        )}
      </div>
      <div className="product-card__body">
        <div className="product-card__meta">
          {product.brand ? <span className="product-card__brand">{product.brand}</span> : <span />}
          {product.category ? <span className="badge">{product.category.name}</span> : null}
        </div>
        <h3 className="product-card__title"><Link to={`/product/${product.slug}`}>{product.name}</Link></h3>
        <div className="product-card__foot">
          <p className="price">
            {product.bestPriceCents !== null
              ? <>From {formatPrice(product.bestPriceCents, product.currency)}<PriceEstimate cents={product.bestPriceCents} currency={product.currency} /></>
              : product.offerCount > 0 ? 'Currently out of stock' : 'No offers yet'}
          </p>
          <p className="product-card__offers">
            {product.offerCount} {product.offerCount === 1 ? 'offer' : 'offers'}
          </p>
        </div>
      </div>
    </article>
  );
}
