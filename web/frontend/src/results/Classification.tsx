import { useState } from 'react'
import { ArrowDown, ArrowRight } from 'lucide-react'
import data from './aggregates.json'
import { Choices, Differences, Interpretation, ModelName, Point } from './Charts'
import { classes, metrics, models, percent, type Model } from './metrics'

function ConfusionMatrix({ id, counts }: { id: Model, counts: number[][] }) {
  const [mode, setMode] = useState<'Counts' | 'Row %'>('Counts')
  const { perClass, total, correct } = metrics(counts)
  return <section className="matrix-panel">
    <div className="result-heading">
      <h2>Confusion matrix <em>{id}</em></h2>
      <Choices label="Matrix units" items={['Counts', 'Row %']} active={mode} onSelect={setMode} />
    </div>
    <p aria-live="polite">{correct.toLocaleString('en-US')} of {total.toLocaleString('en-US')} correct · {total - correct} misclassified</p>
    <table aria-label={id + ' confusion matrix'} className="result-matrix">
      <thead>
        <tr><th rowSpan={2}>Actual <ArrowDown size={14} /></th><th colSpan={3}>Predicted <ArrowRight size={14} /></th></tr>
        <tr>{classes.map(name => <th scope="col" key={name}>{name.split(' ')[0]}</th>)}</tr>
      </thead>
      <tbody>{counts.map((row, r) => <tr key={r}>
        <th scope="row">{classes[r].split(' ')[0]}</th>
        {row.map((count, c) => {
          const support = perClass[r].actual
          const ratio = count / support
          const description = classes[r] + ' → ' + classes[c] + ' · ' + count + ' of ' + support + ' (' + percent(100 * ratio) + ')'
          return <td key={c} tabIndex={0} aria-label={description}
            style={{ backgroundColor: ratio > 0.5 ? 'rgb(32 231 255 / ' + ratio * .87 + ')' :
              'rgb(36 139 255 / ' + (.07 + .8 * Math.sqrt(ratio)) + ')',
              color: ratio > 0.5 ? 'var(--night)' : count ? 'var(--text)' : 'var(--muted)' }}>
            {mode === 'Counts' ? count : (100 * ratio).toFixed(1) + '%'}
            <span className="result-tip" aria-hidden="true">{description}</span>
          </td>
        })}
      </tr>)}</tbody>
    </table>
    <p>Brighter cells represent a larger share of the actual class.</p>
  </section>
}

export default function Classification() {
  const [cohort, setCohort] = useState<'Independent test' | 'Cross-validation'>('Independent test')
  const [level, setLevel] = useState<'Patients' | 'Slices'>('Patients')
  const [model, setModel] = useState<Model>('B1')
  const [metric, setMetric] = useState<keyof ReturnType<typeof metrics>['scores']>('Macro F1')
  const test = cohort === 'Independent test'
  const unit = level === 'Patients' ? 'patient' : 'slice'
  const { models: results, contrasts } = test ? data.test : data.development
  const selected = results[model][unit]
  const detail = metrics(selected)
  const intervals = unit === 'patient' && metric === 'Macro F1'
  return <>
    <div className="result-filters">
      <Choices label="Evaluation" items={['Independent test', 'Cross-validation']} active={cohort} onSelect={setCohort} />
      <Choices label="Prediction unit" items={['Patients', 'Slices']} active={level} onSelect={setLevel} />
      <p role="status">{test ? '47 held-out patients · 619 slices' : '186 development patients · 2,445 slices · 5 folds'}</p>
    </div>
    <div className="result-panel">
      <section className="comparison">
        <div className="result-heading">
          <h2>Model comparison</h2>
          <select aria-label="Performance metric" value={metric} onChange={event => setMetric(event.target.value as typeof metric)}>
            {Object.keys(detail.scores).map(key => <option key={key}>{key}</option>)}
          </select>
        </div>
        <p>{intervals ? 'Points show patient Macro F1 with 95% bootstrap intervals.' :
          level + ' · ' + metric + ' from the confusion matrices.'} Select a model to inspect its errors.</p>
        <div className="model-plot" role="group" aria-label={level + ' · ' + metric}>
          {models.map(id => {
            const score = metrics(results[id][unit]).scores[metric]
            const bounds = intervals ? results[id].interval : undefined
            const tip = metric + ' ' + percent(score) + (bounds ? ' · 95% CI ' + bounds.map(percent).join(' – ') : '')
            return <button key={id} aria-pressed={model === id} className="model-row" onClick={() => setModel(id)}>
              <ModelName id={id} />
              <Point min={80} max={100} value={score} bounds={bounds} />
              <b>{percent(score)}</b>
              <span className="result-tip">{tip}</span>
            </button>
          })}
          <div className="model-row plot-axis" aria-hidden="true"><span />
            <span>{[80, 85, 90, 95, 100].map(t => <span key={t}>{t}%</span>)}</span>
          </div>
        </div>
      </section>
      <ConfusionMatrix counts={selected} id={model} />
    </div>
    <div className="result-columns">
      <section>
        <h2>Class performance <em>{model}</em></h2>
        <table className="score-table">
          <thead><tr><th>Class</th><th>{level}</th><th>Precision</th><th>Recall</th><th>F1</th></tr></thead>
          <tbody>{detail.perClass.map((row, i) => <tr key={i}>
            <th scope="row">{classes[i]}</th><td>{row.actual}</td>
            <td>{percent(row.precision)}</td><td>{percent(row.recall)}</td><td>{percent(row.f1)}</td>
          </tr>)}</tbody>
        </table>
        <p>Macro scores weight each class equally. {unit === 'patient'
          ? 'Each patient receives one prediction from the mean class probabilities across their slices.'
          : 'Each slice contributes one prediction. Slices from the same patient are related.'}</p>
      </section>
      {test ? <section>
        <h2>Independent testing</h2>
        <p>The four final models were trained on 186 development patients. All 47 test patients came from the same dataset and stayed separate from training and model selection.</p>
        <Interpretation>{unit === 'patient'
          ? 'B1 classified one more patient correctly than A1. Both crop comparisons have intervals spanning zero, so a benefit on new patients remains uncertain.'
          : 'A2 led on slice Macro F1. B1 correctly classified 153 of 188 pituitary tumor slices but all 12 patients in that class. Aggregating slices can change the model ranking.'}</Interpretation>
      </section> : <section>
        <h2>{unit === 'patient' ? 'Patient' : 'Slice'} Macro F1 by fold</h2>
        <table className="score-table">
          <thead><tr><th>Fold</th>{models.map(id => <th key={id}>{id}</th>)}</tr></thead>
          <tbody>{[0, 1, 2, 3, 4].map(i => <tr key={i}>
            <th scope="row">{i + 1}</th>{models.map(id => <td key={id}>{percent(data.folds[id][unit][i])}</td>)}
          </tr>)}</tbody>
        </table>
        <p>Each patient appeared in one validation fold. The chart pools all out-of-fold predictions before computing scores.</p>
      </section>}
    </div>
    {unit === 'patient' && <section className="paired-results">
      <h2>Paired differences in patient Macro F1</h2>
      <p>The first two pairs compare a tumor crop with a whole slice. The last two compare spatial pyramid pooling with global averaging.</p>
      <Differences rows={contrasts} extent={12} />
      {!test && <Interpretation>Both crop models scored higher than their whole-slice counterparts in development. Both independent test intervals included zero, leaving the benefit uncertain.</Interpretation>}
    </section>}
  </>
}
