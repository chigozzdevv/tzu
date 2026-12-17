import { ink, layout, type Plot } from '@/reports/series'
export function Chart({ plot }: { plot: Plot }) {
  const points = layout(plot)
  const hue = ink[plot.role]
  const label =
    (plot.kind === 'cumulative' ? 'Cumulative completions' : 'Completed per period') +
    ' · ' +
    plot.role +
    ' target ' +
    plot.target
  return (
    <figure className="delivery-plot">
      <figcaption>
        {plot.kind === 'cumulative' ? 'Cumulative completions' : 'Completed per period'}
        <span style={{ color: hue }}>
          {plot.role === 'proposal' ? 'Proposal' : 'Counteroffer'} · {plot.target} per period
        </span>
      </figcaption>
      <div className="plot-scroll">
        <div className="plot-canvas" style={{ minWidth: points.length * 54 }}>
          <svg viewBox="0 0 600 120" preserveAspectRatio="none" role="img" aria-label={label}>
            <title>{points.map((p) => p.label + ' · ' + p.value).join(', ')}</title>
            {plot.kind === 'bars' ? (
              points.map((p) => (
                <rect
                  key={p.label}
                  x={600 * p.x - 115 / points.length}
                  y={120 * p.y}
                  height={120 * (1 - p.y)}
                  width={230 / points.length}
                  fill={ink.current}
                  opacity=".68"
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
              <b style={{ bottom: 100 * (1 - p.y) + '%' }}>{p.value}</b>
              <time>{p.label}</time>
            </div>
          ))}
        </div>
      </div>
    </figure>
  )
}
