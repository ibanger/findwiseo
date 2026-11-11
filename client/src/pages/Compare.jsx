import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, formatPrice } from '../lib/api.js';

export default function Compare() {
  const [params, setParams] = useSearchParams();
  const ids = (params.get('ids') || '').split(',').filter(Boolean);
  const [input, setInput] = useState('');
  const [products, setProducts] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (ids.length < 2) {
      setProducts(null);
      setError('');
      return;
    }
    let active = true;
    setError('');
    api('/api/products/compare', { query: { ids: ids.join(',') } })
      .then((d) => active && setProducts(d.products))
      .catch((e) => active && setError(e.message));
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.get('ids')]);

  const setIds = (list) => {
    setParams(list.length ? { ids: list.join(',') } : {});
  };

  const addId = (e) => {
    e.preventDefault();
    const value = input.trim();
    if (!/^\d+$/.test(value)) return setError('Enter a numeric product ID.');
    if (ids.includes(value)) return setError('That product is already in the comparison.');
    if (ids.length >= 4) return setError('You can compare up to 4 products.');
    setInput('');
    setIds([...ids, value]);
  };

  const specKeys = products
    ? [...new Set(products.flatMap((p) => Object.keys(p.specs || {})))]
    : [];

  return (
    <section className="section">
      <div className="container stack">
        <p className="eyebrow">Compare</p>
        <h1>Compare products</h1>
        <p>Add 2 to 4 product IDs. Product IDs are shown on each product page.</p>

        <form className="filters" onSubmit={addId}>
          <div className="field" style={{ flex: '1 1 220px' }}>
            <label htmlFor="pid">Product ID</label>
            <input id="pid" className="input" inputMode="numeric" value={input} onChange={(e) => setInput(e.target.value)} />
          </div>
          <button className="btn" type="submit">Add product</button>
          {ids.length ? <button className="btn btn--ghost" type="button" onClick={() => setIds([])}>Clear</button> : null}
        </form>

        {error ? <p className="error">{error}</p> : null}
        {ids.length < 2 && !error ? (
          <div className="empty"><p>Add at least two products to compare them.</p></div>
        ) : null}

        {products ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Feature</th>
                  {products.map((p) => (
                    <th key={p.id}>
                      <Link to={`/product/${p.slug}`}>{p.name}</Link>
                      <div><button className="btn btn--ghost btn--small" style={{ marginTop: '0.4rem' }} onClick={() => setIds(ids.filter((x) => x !== String(p.id)))}>Remove</button></div>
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
                  <th>Best price</th>
                  {products.map((p) => {
                    const best = p.offers[0];
                    return <td key={p.id}>{best ? formatPrice(best.priceCents, best.currency) : 'No offers yet'}</td>;
                  })}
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
