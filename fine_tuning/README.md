# Progressive fine-tuning of MobileNetV3-Small

This branch contains the training code, released checkpoint and aggregate results for progressive fine-tuning on expert-cropped brain MRI slices. The model classifies each crop as meningioma, glioma or pituitary tumor.

## Training and results

The compact protocol uses 163 training patients (2,150 slices), 35 validation patients (494 slices) and 35 test patients (420 slices). A patient belongs to exactly one split. The input is a 128 × 128 expert-guided crop that includes a margin around the annotation. At evaluation, the class scores are averaged over the slices of each patient, so every patient contributes one prediction.

| Stage | Learning rate | Epoch budget | Selected epoch | Validation macro F1 |
| --- | --- | ---: | ---: | ---: |
| Train the new classifier with the ImageNet features frozen | 0.003 | 2 | 2 | 94.07% |
| Fine-tune the last feature blocks and the classifier | 0.0005 for the blocks, 0.001 for the classifier | 6 | 4 | 97.40% |

The run used seed 42 and AdamW. Each stage kept the first epoch with the highest patient-level validation macro F1. The selected checkpoint classified **34 of 35 test patients correctly** (97.14% accuracy and 96.91% macro F1). One meningioma was classified as a pituitary tumor. The earlier partial fine-tune produced the same patient labels on this previously explored internal test set. These measurements use expert annotations.

The [training record](artifacts/progressive_results.json) contains the validation history, cohort sizes, evaluation metrics and file fingerprints. The released [PyTorch checkpoint](artifacts/roi_imagenet.pt) contains the trained model weights. Prepared slices and patient-level files are local outputs.

## Replay or train

From the repository root, enter `fine_tuning/` and use a Python environment with PyTorch 2.10.0 and torchvision 0.25.0. The archived run used the CPU wheels.

```sh
cd fine_tuning
python -m pip install torch==2.10.0 torchvision==0.25.0 --index-url https://download.pytorch.org/whl/cpu
python -m pip install -r requirements.txt
```

Place the four `brainTumorDataPublic_*.zip` archives from the [Cheng dataset v8](https://doi.org/10.6084/m9.figshare.1512427.v8) in `data/raw/`. Prepare the data and replay the published checkpoint.

```sh
python data.py --raw data/raw --output data/prepared
python verify_progressive.py --prepared data/prepared
```

If the project data are already prepared, use their path with `--prepared`. For a fresh fit, download the [original ImageNet weights](https://download.pytorch.org/models/mobilenet_v3_small-047dcff4.pth), then use a new output folder.

```sh
python progressive_tuning.py --weights mobilenet_v3_small-047dcff4.pth --run runs/progressive-new
python verify_progressive.py --prepared data/prepared --run runs/progressive-new
```
