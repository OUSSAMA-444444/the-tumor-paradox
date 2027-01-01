# The Tumor Paradox

**Can a brain MRI classifier still predict the correct tumor type when the tumor is hidden?**

[Open the research platform](https://the-tumor-paradox.vercel.app/) · [Try the guided experiment](https://the-tumor-paradox.vercel.app/experiments?demo=1) · [Explore the results](https://the-tumor-paradox.vercel.app/results) · [Read the final report (PDF)](https://the-tumor-paradox.vercel.app/report.pdf)

We trained classifiers to distinguish meningioma, glioma and pituitary tumor on contrast-enhanced T1 MRI. We then asked two different questions. Does showing the model a crop around the tumor improve classification? And when a model sees the whole slice, what happens if we hide the tumor?

**On the 186 development patients, hiding the tumor changed neither whole-slice model’s patient-level predictions.** Some individual slice predictions did change. The models had seen these patients during training, and the mask still revealed the tumor’s location and shape. [The masking experiment](#attribution-and-occlusion) explains why the result leaves room for several interpretations.

![Three contrast-enhanced MRI slices showing meningioma, glioma and pituitary tumor from left to right.](assets/mri-examples.png)

*From left to right, meningioma, glioma and pituitary tumor. Each slice uses its own contrast window. [Explore the dataset](notebooks/01_dataset_exploration.ipynb).*

## Try the experiment

The [guided demo](https://the-tumor-paradox.vercel.app/experiments?demo=1) starts with an annotated meningioma slice. All five models run in your browser using ONNX Runtime Web. Images and masks stay on your device.

1. Run the prediction and note the score for meningioma.
2. Choose **Hide tumor** and see how that same score changes.
3. Choose **Control** to see what happens when the same mask covers tissue elsewhere.

In the [full workspace](https://the-tumor-paradox.vercel.app/experiments), compare models or select a class to inspect its Grad-CAM heatmap. A1 and A2 accept a slice alone. The three crop models and the masking experiment require an aligned expert mask.

> **Research use only.** The models classify three known tumor types. They cannot determine whether a tumor is present. Scores are uncalibrated, and the three demo examples come from training data. Use only de-identified images.

## Study design

The [Cheng dataset](https://figshare.com/articles/dataset/brain_tumor_dataset/1512427) contains **3,064 slices from 233 patients**. The [main study split](notebooks/03_dataset_splitting.ipynb) keeps each patient’s slices together, with 186 patients for five-fold development cross-validation and 47 for independent testing.

Four independently trained models share a [four-block convolutional architecture](src/models.py). Comparing A1 with B1, or A2 with B2, changes the input while keeping pooling fixed.

- **Input.** A1 and A2 see the whole slice. B1 and B2 see a rectangular region of interest (ROI) around the expert annotation, including nearby tissue.
- **Pooling.** Global average pooling reduces each feature map to one value. Spatial pyramid pooling adds averages from a 2 × 2 grid to preserve coarse spatial information.

## Classification results

The table reports **patient-level macro F1**. We average class probabilities across each patient’s slices before assigning one label. Macro F1 gives equal weight to all three classes.

| Model | Input | Pooling | Development (186 patients) | Test (47 patients) |
| :--- | :--- | :--- | ---: | ---: |
| A1 | Whole slice | Global average | 90.57% | 96.19% |
| A2 | Whole slice | Spatial pyramid | 89.53% | 96.19% |
| B1 | Tumor ROI | Global average | **96.64%** | **97.66%** |
| B2 | Tumor ROI | Spatial pyramid | 94.98% | 95.68% |

**Both crop models improved on their whole-slice counterparts during development. The benefit was inconclusive on held-out patients.** B1 classified 46 of 47 patients correctly, one more than A1. Its 1.47 percentage point advantage in macro F1 had a [paired 95% bootstrap interval](src/evaluation/statistics.py) from −5.02 to +9.09 points. All patients came from the same dataset, so performance at other sites remains unknown.

### MobileNetV3-Small

A [separate transfer learning experiment](fine_tuning/README.md) fine-tuned an ImageNet model on expert-guided crops. It classified **34 of 35 patients correctly** on a previously explored internal test set ([96.91% macro F1](fine_tuning/artifacts/progressive_results.json)). Its 163 training, 35 validation and 35 test patients follow a different split. Ranking it against A1–B2 would mix model differences with cohort differences.

## Attribution and occlusion

[Grad-CAM](https://the-tumor-paradox.vercel.app/results) shows where image features are associated with a class score. Overlap with an expert mask measures spatial alignment. A heatmap alone cannot establish causal reliance.

The [occlusion notebook](notebooks/phase_7_attribution_occlusion.ipynb) compares the original slice with two edits. One replaces the tumor pixels with the foreground mean. The control moves the same mask to a nearby region outside the tumor and applies the same replacement.

![A glioma slice with its expert mask, contour, overlay, isolated tumor, tumor-centered crop and tumor-hidden view.](assets/glioma-annotations.png)

*The hidden view preserves the outline of the annotated region. Both figures use [Jun Cheng’s brain tumor dataset](https://figshare.com/articles/dataset/brain_tumor_dataset/1512427) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).*

Across [2,445 development slices](web/frontend/src/results/aggregates.json), hiding the tumor changed **12 slice labels for A2 and none for A1**. After averaging scores by patient, both models retained all 186 original labels, including their mistakes. Nearby anatomy and the mask boundary remained visible. These observations cannot establish that the models ignored the tumor or that the same pattern would hold for new patients.

## Run the platform locally

Use Node.js 22 and npm from the repository root. This builds the browser version with the bundled models and examples. It requires no Python service or raw MRI dataset.

```sh
cd web/frontend
npm ci
npm run build:showcase
npm run preview -- --mode showcase --host 127.0.0.1 --port 5183 --strictPort
```

Open [the local preview](http://127.0.0.1:5183/). See the [platform guide](web/README.md) for the local API workflow and [deployment guide](web/DEPLOYMENT.md) for Vercel settings.

## Repository guide

| Task | Start here |
| :--- | :--- |
| Inspect the data | [Notebooks](notebooks/) · [Annotation validation](notebooks/02_dataset_validation.ipynb) · [Integrity checks](dataset_integrity.py) |
| Trace the main experiment | [Preprocessing](src/data/) · [Configurations](configs/) · [Training](src/training/) · [Kaggle notebook](notebooks/phase_6_training_kaggle.ipynb) |
| Review evaluation | [Metrics and statistics](src/evaluation/) · [Independent test script](scripts/evaluate_independent_test.py) · [Attribution and occlusion](notebooks/phase_7_attribution_occlusion.ipynb) |
| Replay MobileNetV3-Small | [Protocol and checkpoint](fine_tuning/README.md) · [Training record](fine_tuning/artifacts/progressive_results.json) |
| Explore the application | [Frontend](web/frontend/) · [Browser inference](web/frontend/src/experiments/) · [Local backend](web/backend/) · [Final report](web/frontend/public/report.pdf) |

**Reproducing the main study** requires the original MRI files, accepted split manifests and integrity baseline. These are excluded from Git. Verify them with [the integrity checker](dataset_integrity.py) before preprocessing, reuse the same patient assignments across comparisons and keep the independent test cohort separate from model selection.
