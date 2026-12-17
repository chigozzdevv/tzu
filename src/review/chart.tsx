import { ink, layout, type Plot } from '@/reports/series'
export function Chart({ plot }: { plot: Plot }) {
  const points = layout(plot)
  const hue = ink[plot.role]
  const title = plot.kind === 'cumulative' ? 'Cumulative completions' : 'Completed per period'
  const label = title + ' · ' + plot.role + ' target ' + plot.target
  const bars = plot.kind === 'bars'
  return (
    <figure className="delivery-plot">
      <figcaption>
        {title}
        <span className="plot-key">
          <span className={bars ? 'bars' : 'line'}>Actual</span>
          <span className="target" style={{ color: hue }}>
            {plot.role === 'proposal' ? 'Proposal' : 'Counteroffer'} · {plot.target} per period
          </span>
        </span>
      </figcaption>
      <div className="plot-scroll">
        <div className="plot-canvas" style={{ minWidth: points.length * 62 }}>
          <svg viewBox="0 0 600 120" preserveAspectRatio="none" role="img" aria-label={label}>
            <title>{points.map((p) => p.label + ' · ' + p.value).join(', ')}</title>
            <path
              d="M0 0H600 M0 30H600 M0 60H600 M0 90H600"
              stroke="var(--line)"
              opacity=".65"
              vectorEffect="non-scaling-stroke"
            />
            {bars ? (
              points.map((p) => (
                <rect
                  key={p.label}
                  x={600 * p.x - 115 / points.length}
                  y={120 * p.y}
                  height={120 * (1 - p.y)}
                  width={230 / points.length}
                  fill={ink.current}
                  rx="2"
                />
              ))
            ) : (
              <polyline
                points={points.map((p) => 600 * p.x + ',' + 120 * p.y).join(' ')}
                fill="none"
                stroke={ink.current}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            )}
            <polyline
              points={
                plot.kind === 'cumulative'
                  ? points.map((p) => 600 * p.x + ',' + 120 * p.guide).join(' ')
                  : '0,' + 120 * (points[0]?.guide ?? 0) + ' 600,' + 120 * (points[0]?.guide ?? 0)
              }
              strokeDasharray="5 4"
              strokeWidth="1.6"
              stroke={hue}
              fill="none"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {points.map((p) => (
            <div key={p.label} style={{ left: p.x * 100 + '%' }}>
              <span className={bars ? 'bar' : 'point'} style={{ top: p.y * 100 + '%' }}>
                <b
                  className={
                    !bars && p.y < 0.83 && p.y > p.guide && p.y - p.guide < 0.22
                      ? 'below'
                      : undefined
                  }
                >
                  {p.value}
                </b>
              </span>
              <time>{p.label}</time>
            </div>
          ))}
        </div>
      </div>
    </figure>
  )
}
