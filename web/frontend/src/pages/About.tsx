import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router'
import { report, repository } from '../navigation'
import '../styles/about.css'

export default function About() {
  return <article className="about-study">
    <div className="about-intro">
      <img src="/brain.webp" alt="" width="1536" height="1024" />
      <div className="eyebrow">ENSA Tétouan</div>
      <h1>Can AI be right without looking at the <em>tumor?</em></h1>
      <p>A classifier can name a tumor correctly and still leave us wondering what it recognized. Was it the tumor’s texture, its location, or a pattern specific to this dataset?</p>
      <div className="about-links">
        <a className="text-link" href={report}>Read the report (PDF) <ArrowUpRight size={18} /></a>
        <a className="text-link" href={repository}>View on GitHub <ArrowUpRight size={18} /></a>
      </div>
    </div>
    <section className="about-team">
      <div><h2>Research team</h2><p>ENSA Tétouan</p></div>
      <ul>
        <li>Oussama Touate</li>
        <li>Mehdi El Alami</li>
        <li>Soulama Doubie Judicail Noe</li>
        <li>Zakaria Ammar</li>
      </ul>
      <div><p>Supervised by</p><strong>Anas Belcaid</strong></div>
    </section>
    <section>
      <h2>Research objectives</h2>
      <div>
        <p>We compare four convolutional classifiers to test how the field of view and spatial pooling affect predictions. Two models see a whole MRI slice. Two see an expert-guided crop around the tumor.</p>
        <p>We then compare Grad-CAM maps with expert annotations and measure what changes when we hide the tumor or an equally sized region elsewhere.</p>
        <Link className="text-link" to="/results">Explore the results <ArrowRight size={18} /></Link>
      </div>
    </section>
    <section>
      <h2>Dataset</h2>
      <p>Jun Cheng’s <a href="https://figshare.com/articles/dataset/brain_tumor_dataset/1512427">Brain Tumor Dataset</a> contains 3,064 contrast-enhanced T1 MRI slices from 233 patients with meningioma, glioma or pituitary tumor. We use the images and expert masks under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. The viewer adjusts contrast, displays contours and crops regions for comparison.</p>
    </section>
    <section>
      <h2>Technology</h2>
      <p>We trained the classifiers in PyTorch. The public experiments run on your device with ONNX Runtime Web. The local research workspace uses FastAPI and PyTorch. The interface uses React, TypeScript and Recharts, with Three.js for interactive anatomy and GSAP for motion.</p>
    </section>
    <section>
      <h2>Study limitations</h2>
      <div>
        <p>Every image contains a known tumor. The models cannot screen for tumor presence. The crop models also require expert annotations. The 47 held-out patients came from the same dataset, so performance at other sites remains unknown.</p>
        <p>The explanation analyses use patients the models saw during training. Heatmaps and masking can suggest which features matter, but they cannot establish that a model took a shortcut. Anatomical context may be informative.</p>
      </div>
    </section>
  </article>
}
