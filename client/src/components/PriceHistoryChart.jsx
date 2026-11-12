import { formatPrice } from '../lib/api.js';
import { buildSeries } from '../lib/priceSeries.js';

// Line chart of recorded prices, one line per retailer. Pure SVG, no chart library.
// Draws only recorded points: no smoothing, no interpolation between imports, no projection.
// Points in a currency other than `currency` are left out, so different currencies never share an axis.
const WIDTH = 480;
const HEIGHT = 220;
const PAD = { top: 18, right: 14, bottom: 30, left: 96 };
const LABEL = 14; // font size in drawing units; still about 9.5 px on a 320 px wide phone
// Cocoa and slate tones, told apart by dash pattern as well as colour; each is at least 3:1 on white.
// Burnt Orange is kept for offers and discounts only.
const STROKES = ['#49352c', '#64717d', '#8c7b6e', '#2f3b45', '#5b6670'];
const GRID = '#ddd3c4';
const AXIS_TEXT = '#5b6670';
const DASHES = ['', '6 4', '2 3', '10 3 2 3', '1 5'];

export default function PriceHistoryChart({ points, currency }) {
  const series = buildSeries(points, currency);
  const all = series.flatMap((s) => s.points);
  if (all.length < 2) return null; // a single point is shown in the table; a chart would suggest a trend that is not there

  const tMin = Math.min(...all.map((p) => p.t));
  const tMax = Math.max(...all.map((p) => p.t));
  const pMin = Math.min(...all.map((p) => p.price));
  const pMax = Math.max(...all.map((p) => p.price));
  const pPad = pMax === pMin ? Math.max(1, Math.round(pMax * 0.05)) : 0;
  const lo = pMin - pPad;
  const hi = pMax + pPad;
  const x = (t) => PAD.left + (tMax === tMin ? 0.5 : (t - tMin) / (tMax - tMin)) * (WIDTH - PAD.left - PAD.right);
  const y = (v) => PAD.top + (1 - (v - lo) / (hi - lo)) * (HEIGHT - PAD.top - PAD.bottom);
  const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

  const summary = series
    .map((s) => `${s.retailer}: ${s.points.length} recorded price${s.points.length === 1 ? '' : 's'}, latest ${formatPrice(s.points[s.points.length - 1].price, currency)}`)
    .join('. ');

  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} width="100%" role="img" aria-label={`Recorded prices over time. ${summary}`} style={{ maxWidth: WIDTH, display: 'block' }}>
        <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(lo)} y2={y(lo)} stroke={GRID} />
        <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(hi)} y2={y(hi)} stroke={GRID} />
        <text x={PAD.left - 8} y={y(hi) + 4} textAnchor="end" fontSize={LABEL} fill={AXIS_TEXT}>{formatPrice(pMax, currency)}</text>
        <text x={PAD.left - 8} y={y(lo) + 4} textAnchor="end" fontSize={LABEL} fill={AXIS_TEXT}>{formatPrice(pMin, currency)}</text>
        <text x={PAD.left} y={HEIGHT - 8} fontSize={LABEL} fill={AXIS_TEXT}>{fmtDate(tMin)}</text>
        <text x={WIDTH - PAD.right} y={HEIGHT - 8} textAnchor="end" fontSize={LABEL} fill={AXIS_TEXT}>{fmtDate(tMax)}</text>
        {series.map((s, i) => (
          <g key={s.retailer}>
            {s.points.length > 1 ? (
              <polyline
                fill="none"
                stroke={STROKES[i % STROKES.length]}
                strokeDasharray={DASHES[i % DASHES.length]}
                strokeWidth="2"
                points={s.points.map((p) => `${x(p.t)},${y(p.price)}`).join(' ')}
              />
            ) : null}
            {s.points.map((p) => <circle key={p.t} cx={x(p.t)} cy={y(p.price)} r="3" fill={STROKES[i % STROKES.length]} />)}
          </g>
        ))}
      </svg>
      <figcaption className="row muted" style={{ fontSize: '0.85rem', gap: '1rem' }}>
        {series.map((s, i) => (
          <span key={s.retailer} className="row" style={{ gap: '0.35rem' }}>
            <svg width="22" height="8" aria-hidden="true">
              <line x1="0" x2="22" y1="4" y2="4" stroke={STROKES[i % STROKES.length]} strokeDasharray={DASHES[i % DASHES.length]} strokeWidth="2" />
            </svg>
            {s.retailer}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
