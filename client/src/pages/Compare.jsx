import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, formatPrice } from '../lib/api.js';
import { useMarket } from '../lib/MarketContext.jsx';
import { getCompareIds, setCompareIds, MAX_COMPARE } from '../lib/compareTray.js';

const parseIds = (text) => (text || '').split(',').map((v) => Number(v.trim())).filter((n) => Number.isInteger(n) && n > 0);

// Best price a shopper can act on: in stock, in the market currency. Offers arrive sorted that way from the API.
const bestOffer = (offers, currency) => offers.find((o) => o.inStock && o.currency === currency) || null;

export default function Compare() {
  const [params, setParams] = useSearchParams();
  const urlIds = parseIds(params.get('ids'));
  // A shared ?ids= link wins; otherwise use the products added with "Add to compare".
  const ids = urlIds.length ? urlIds : getCompareIds();
  const idsKey = ids.join(',');
  const [input, setInput] = useState('');
  const [products, setProducts] = useState(null);
  const [error, setError] = useState('');
  const { country, currency: MARKET_CURRENCY } = useMarket();

  useEffect(() => {
    if (urlIds.length) setCompareIds(urlIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.get('ids')]);

  useEffect(() => {
    if (ids.length < 2) {
      setProducts(null);
      return undefined;
    }
    let active = true;
    setError('');
    api('/api/products/compare', { query: { ids: idsKey, country } })
      .then((d) => active && setProducts(d.products))
      .catch((e) => active && setError(e.message));
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, country]);

  const setIds = (list) => {
    setCompareIds(list);
    setParams(list.length ? { ids: list.join(',') } : {});
  };

  const addId = (e) => {
    e.preventDefault();
    const value = Number(input.trim());
    if (!Number.isInteger(value) || value <= 0) return setError('Enter a numeric product ID.');
    if (ids.includes(value)) return setError('That product is already in the comparison.');
    if (ids.length >= MAX_COMPARE) return setError(`You can compare up to ${MAX_COMPARE} products.`);
    setError('');
    setInput('');
    return setIds([...ids, value]);
  };

  const specKeys = products ? [...new Set(products.flatMap((p) => Object.keys(p.specs || {})))] : [];

  return (
    <section className="section">
      <div className="container stack">
        <p className="eyebrow">Compare</p>
        <h1>Compare products</h1>
        <p>Use <strong>Add to compare</strong> on a product page to add up to {MAX_COMPARE} products. You can also add a product by its ID.</p>

        <form className="filters" onSubmit={addId}>
          <div className="field" style={{ flex: '1 1 220px' }}>
            <label htmlFor="pid">Product ID</label>
            <input id="pid" className="input" inputMode="numeric" value={input} onChange={(e) => setInput(e.target.value)} />
          </div>
          <button className="btn" type="submit">Add product</button>
          {ids.length ? <button className="btn btn--ghost" type="button" onClick={() => setIds([])}>Clear</button> : null}
        </form>

        {error ? <p className="error" role="alert">{error}</p> : null}
        {ids.length < 2 && !error ? (
          <div className="empty">
            <p>{ids.length === 1 ? 'Add one more product to compare.' : 'Add at least two products to compare them.'}</p>
            <Link to="/search">Find products</Link>
          </div>
        ) : null}

        {products && ids.length >= 2 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Feature</th>
                  {products.map((p) => (
                    <th key={p.id}>
                      {p.imageUrl ? <img className="compare-thumb" src={p.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" width="96" height="96" /> : null}
                      <Link to={`/product/${p.slug}`}>{p.name}</Link>
                      <div><button className="btn btn--ghost btn--small" style={{ marginTop: '0.4rem' }} onClick={() => setIds(ids.filter((x) => x !== p.id))}>Remove</button></div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th>Brand</th>
                  {products.map((p) => <td key={p.id}>{p.brand || '—'}</td>)}
                </tr>
                <tr>
                  <th>Best in-stock price ({MARKET_CURRENCY})</th>
                  {products.map((p) => {
                    const best = bestOffer(p.offers, MARKET_CURRENCY);
                    return (
                      <td key={p.id}>
                        {best ? <>{formatPrice(best.priceCents, best.currency)}<div className="muted" style={{ fontSize: '0.8rem' }}>{best.retailer.name}</div></> : 'No current offer'}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <th>Retailers with a current offer</th>
                  {products.map((p) => <td key={p.id}>{p.offers.length}</td>)}
                </tr>
                {specKeys.map((key) => (
                  <tr key={key}>
                    <th>{key}</th>
                    {products.map((p) => <td key={p.id}>{p.specs && p.specs[key] !== undefined ? String(p.specs[key]) : '—'}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </section>
  );
}
