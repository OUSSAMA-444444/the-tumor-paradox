import { useRef } from 'react'
import { ArrowRight, ChevronDown } from 'lucide-react'
import { Link } from 'react-router'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { BrainStage } from '../components/BrainStage'
import { localWorkspace } from '../platform'
import { guidedExperiment } from '../navigation'
import '../styles/home.css'

const chapters = [
  {
    label: 'The question',
    path: '/mri-lab', link: 'Inspect an MRI slice',
    title: 'What did the model see?',
    detail: 'A classifier can name the right tumor for the wrong reason. It might recognize the tumor itself, or use its location and the anatomy around it.',
    note: 'A shortcut is a clue that works in this dataset but may fail on new scans.',
  },
  {
    label: 'The experiment',
    path: guidedExperiment, link: 'Try masking a tumor',
    title: 'Hide the tumor. Ask again.',
    detail: 'We cover the region outlined by an expert and run the same classifier again. How much does its score change?',
    note: 'For comparison, we also cover an equal number of foreground pixels outside the tumor.',
  },
  {
    label: 'The explanation',
    path: '/results', link: 'Compare the results',
    title: 'Where does the evidence point?',
    detail: 'Grad-CAM highlights regions associated with a class score. We compare those highlights with the expert’s outline and the effects of hiding tissue.',
    note: 'A heatmap alone cannot prove what caused a prediction.',
  },
]

const counts = [[233, 'Patients'], [3064, 'MRI slices'], [3, 'Tumor types'], [4, 'Model configurations']] as const
const categories = ['Meningioma', 'Glioma', 'Pituitary tumor']
const examples = import.meta.env.DEV
  ? import.meta.glob<string>('../examples.local/*.png', { eager: true, query: '?inline', import: 'default' }) : {}

function Dataset() {
  const section = useRef<HTMLElement>(null)
  useGSAP(() => {
    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)', () => {
      const fields = section.current!.querySelectorAll('dd span')
      const counter = { portion: 0 }
      gsap.to(counter, {
        portion: 1, duration: 1.15, ease: 'power2.out',
        scrollTrigger: { trigger: section.current, start: 'top 68%', once: true },
        onUpdate() {
          fields.forEach((field, i) => {
            field.textContent = Math.round(counts[i][0] * counter.portion).toLocaleString('en-US')
          })
        },
      })
      return () => fields.forEach((field, i) => { field.textContent = counts[i][0].toLocaleString('en-US') })
    })
    return () => media.revert()
  }, { scope: section })

  return (
    <section className="dataset" ref={section} aria-labelledby="data-title">
      <h2 id="data-title">The MRI dataset</h2>
      <dl className="metrics">
        {counts.map(([count, label]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd aria-label={count.toLocaleString('en-US')}><span aria-hidden="true">{count.toLocaleString('en-US')}</span></dd>
          </div>
        ))}
      </dl>
      <div className="classes">
        {categories.map(name => {
          const image = import.meta.env.DEV && examples['../examples.local/' + name.toLowerCase().replace(' ', '-') + '.png']
          if (!image) return <span key={name}>{name}</span>
          return <Link key={name} to="/mri-lab" state={{example: name}} aria-label={'Inspect ' + name + ' in MRI Lab'}>
            <img loading="lazy" src={image} alt={name + ' MRI slice with expert contour'} width={384} height={384} />
            {name} <ArrowRight size={20} />
          </Link>
        })}
      </div>
      <p className="credit">
        {Object.keys(examples).length > 0 && 'Development slices shown with individual contrast windows and expert contours in coral. '}
        <a href="https://figshare.com/articles/dataset/brain_tumor_dataset/1512427">Jun Cheng, Brain Tumor Dataset</a>
        {' · '}<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
      </p>
    </section>
  )
}

export default function Home() {
  return (
    <>
      <div className="story">
        <BrainStage />
        <section className="opening" aria-labelledby="project-title">
          <div className="title-block">
            <h1 id="project-title">The Tumor Paradox</h1>
            <p>Can AI be right without looking at the tumor?</p>
            <Link className="action opening-demo" to={guidedExperiment}>Try the guided demo <ArrowRight size={18} /></Link>
          </div>
          <a className="explore" href="#study">
            <span><ChevronDown size={25} strokeWidth={1.4} /></span>
            Scroll to explore
          </a>
        </section>
        {chapters.map(({ label, title, detail, note, path, link }, i) => (
          <section className="story-step" key={label} id={i === 0 ? 'study' : undefined}
            tabIndex={-1} aria-labelledby={i === 0 ? 'study-title' : 'step-' + i}>
            <div className="step-content">
              <div className="story-index">
                {chapters.map((chapter, j) => <i key={chapter.label} data-current={i === j} />)}
                {label}
              </div>
              <h2 id={i === 0 ? 'study-title' : 'step-' + i}>{title}</h2>
              <p>{detail}</p>
              <p className="qualifier">{note}</p>
              <Link className="text-link" to={path}>{link}<ArrowRight size={18} /></Link>
            </div>
          </section>
        ))}
      </div>
      <Dataset />
      <section className="invitation" aria-labelledby="invitation-title">
        <h2 id="invitation-title">Explore the research</h2>
        <div className="actions">
          <Link className="action" to="/mri-lab">Explore MRI Lab <ArrowRight /></Link>
          <Link className="text-link" to="/experiments">Run an Experiment <ArrowRight /></Link>
        </div>
        <p>{localWorkspace ? 'Inspect the expert outlines or compare predictions from four local classifiers.' : 'Try a sample MRI with an expert mask or upload your own slice. Compare predictions from five models in your browser.'}</p>
        <small>Illustrative 3D anatomy adapted from the <a href="https://github.com/StarKnightt/brain-explorer/blob/master/THIRD_PARTY_NOTICES.md">Brain Explorer atlas</a>.
          The simulated tumor and cross-sections are separate from the study scans.</small>
      </section>
    </>
  )
}
