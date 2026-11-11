// Groups recorded price points into one series per retailer, oldest first.
// Points in a currency other than `currency` are left out, so different currencies never share an axis.
// Only recorded points are returned: nothing is interpolated or projected.
export function buildSeries(points, currency) {
  const byRetailer = new Map();
  for (const p of points) {
    if (p.currency && p.currency !== currency) continue;
    const t = new Date(p.recordedAt).getTime();
    if (!Number.isFinite(t)) continue;
    if (!byRetailer.has(p.retailer)) byRetailer.set(p.retailer, []);
    byRetailer.get(p.retailer).push({ t, price: p.priceCents });
  }
  return [...byRetailer.entries()].map(([retailer, pts]) => ({ retailer, points: pts.sort((a, b) => a.t - b.t) }));
}
