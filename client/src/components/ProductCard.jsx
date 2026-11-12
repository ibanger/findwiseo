import { Link } from 'react-router-dom';
import { formatPrice } from '../lib/api.js';
import PriceEstimate from './PriceEstimate.jsx';

// Shows a product from the catalogue. Price is the lowest current offer from the database.
export default function ProductCard({ product }) {
  return (
    <article className="card">
      {product.imageUrl ? (
        <img src={product.imageUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" width="320" height="240" />
      ) : null}
      <div className="row" style={{ justifyContent: 'space-between' }}>
        {product.brand ? <span className="muted" style={{ fontSize: '0.85rem' }}>{product.brand}</span> : <span />}
        {product.category ? <span className="badge">{product.category.name}</span> : null}
      </div>
      <h3><Link to={`/product/${product.slug}`}>{product.name}</Link></h3>
      <p className="price">
        {product.bestPriceCents !== null
          ? <>From {formatPrice(product.bestPriceCents, product.currency)}<PriceEstimate cents={product.bestPriceCents} currency={product.currency} /></>
          : product.offerCount > 0 ? 'Currently out of stock' : 'No offers yet'}
      </p>
      <p className="muted" style={{ fontSize: '0.85rem', margin: 0 }}>
        {product.offerCount} {product.offerCount === 1 ? 'offer' : 'offers'}
      </p>
    </article>
  );
}
