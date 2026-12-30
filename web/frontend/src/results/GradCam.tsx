import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, LabelList, ReferenceLine, Tooltip, XAxis, YAxis } from 'recharts'
import { Choices, Interpretation } from './Charts'
import { models, percent } from './metrics'
import data from './aggregates.json'

type Group = keyof typeof data.attribution.A1
const enrichment = (value: number) => value.toFixed(3) + '×'

export default function GradCam() {
  const [group, setGroup] = useState<Group>('overall')
  const [metric, setMetric] = useState<'Inside tumor' | 'Enrichment'>('Inside tumor')
  const share = metric === 'Inside tumor'
  const format = share ? percent : enrichment
  const rows = models.map(id => ({ id, ...data.attribution[id][group] }))
  return <>
    <div className="result-filters">
      <select aria-label="Tumor class" value={group} onChange={e => setGroup(e.target.value as Group)}>
        {Object.keys(data.attribution.A1).map(key =>
          <option key={key} value={key}>{key === 'overall' ? 'All classes' : key[0].toUpperCase() + key.slice(1)}</option>)}
      </select>
      <Choices label="Attribution measure" items={['Inside tumor', 'Enrichment']} active={metric} onSelect={setMetric} />
      <p role="status">{rows[0].patients} patients · {rows[0].slices.toLocaleString('en-US')} slices</p>
    </div>
    <div className="result-panel">
      <section>
        <h2>{share ? 'Attribution inside the tumor' : 'Attribution enrichment'}</h2>
        <p>{share ? 'Share of positive Grad-CAM signal inside the expert mask.' :
          'Inside share divided by the tumor’s share of the visible area. The dashed line marks uniform attribution.'}</p>
        <BarChart responsive width="100%" height={288} data={rows} layout="vertical"
          margin={{ top: 12, right: 50, bottom: 0, left: 0 }} aria-label={metric + ' by model'}>
          <CartesianGrid horizontal={false} stroke="var(--line)" />
          <XAxis type="number" domain={[0, share ? 100 : 2.5]} ticks={share ? [0, 25, 50, 75, 100] : [0, .5, 1, 1.5, 2, 2.5]}
            tickFormatter={n => n + (share ? '%' : '×')} stroke="var(--muted)" axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="id" width={32} stroke="var(--text)" axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: '#90d8ff0c' }} isAnimationActive={false} content={({ active, payload }) => {
            const row = payload?.[0]?.payload
            return active && row ? <div className="cam-tip">{row.id} · {percent(row.share)} inside · {enrichment(row.enrichment)}</div> : null
          }} />
          <Bar dataKey={share ? 'share' : 'enrichment'} fill="var(--cyan)" barSize={18} isAnimationActive={false}>
            <LabelList position="right" fill="var(--text)" formatter={v => format(Number(v))} offset={8} />
          </Bar>
          {!share && <ReferenceLine zIndex={-1} x={1} stroke="var(--text)" strokeDasharray="4 4" />}
        </BarChart>
      </section>
      <section>
        <h2>True-class Grad-CAM</h2>
        <table className="score-table">
          <thead><tr><th>Model</th><th>Inside</th><th>Outside</th><th>Enrichment</th></tr></thead>
          <tbody>{rows.map(row => <tr key={row.id}>
            <th scope="row">{row.id} · {row.id[0] === 'A' ? 'Whole' : 'ROI'}</th>
            <td>{percent(row.share)}</td><td>{percent(100 - row.share)}</td><td>{enrichment(row.enrichment)}</td>
          </tr>)}</tbody>
        </table>
        <p>Each map targets the known class. We averaged slice measurements within patients, then weighted each patient equally.</p>
      </section>
    </div>
    <Interpretation>Cropping changes how much of the image the tumor occupies. Across all classes, the tumor covered 1.42% of the whole slice on average and 35.64% of the crop. A larger share of attribution inside the mask alone cannot establish causal reliance.</Interpretation>
  </>
}
