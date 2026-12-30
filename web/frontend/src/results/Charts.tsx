import type { ReactNode } from 'react'
import type { Model } from './metrics'

export function Choices<T extends string>({ label, items, active, onSelect }: {
  label: string, items: readonly T[], active: T, onSelect: (item: T) => void,
}) {
  return <div role="group" aria-label={label} className="result-choices">
    {items.map(item => <button key={item} aria-pressed={active === item} onClick={() => onSelect(item)}>
      {item}
    </button>)}
  </div>
}

export function ModelName({ id }: { id: Model }) {
  return <span className="model-name"><strong>{id}</strong>
    <span>{id[0] === 'A' ? 'Whole slice' : 'Tumor ROI'}
      <small>{id[1] === '1' ? 'Global average' : 'Spatial pyramid'}</small>
    </span>
  </span>
}

export function Point({ value, bounds, min, max }: {
  value: number, bounds?: number[], min: number, max: number,
}) {
  const x = (n: number) => 100 * (n - min) / (max - min) + '%'
  return <span className="result-track" aria-hidden="true">
    {bounds && <span className="whisker" style={{ left: x(bounds[0]), width: (bounds[1] - bounds[0]) * 100 / (max - min) + '%' }} />}
    <span className="estimate" style={{ left: x(value) }} />
  </span>
}

export function Interpretation({ children }: { children: ReactNode }) {
  return <div className="reading"><strong>Interpretation</strong><p>{children}</p></div>
}

export function Differences({ rows, extent, digits = 2 }: {
  rows: Record<string, number[]>, extent: number, digits?: number,
}) {
  const format = (v: number) => (v > 0 ? '+' : '') + v.toFixed(digits).replace('-', '−')
  return <>
    <div className="effect-chart">
      {Object.entries(rows).map(([label, [estimate, low, high]]) =>
        <div key={label} className="effect-row">
          <span>{label.replace(' - ', ' − ')}</span>
          <Point value={estimate} bounds={[low, high]} min={-extent} max={extent} />
          <span><b>{format(estimate)} pp</b> <small>[{format(low)}, {format(high)}]</small></span>
        </div>)}
      <div className="effect-row effect-axis" aria-hidden="true">
        <span /><span><span>−{extent}</span><span>0</span><span>+{extent}</span></span>
      </div>
    </div>
    <p>Differences in percentage points (pp) with paired 95% confidence intervals. The center line marks no change. Each interval uses 5,000 bootstrap samples of patients, stratified by class, with no adjustment for multiple comparisons.</p>
  </>
}
