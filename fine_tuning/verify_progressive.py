"""Replay the progressive checkpoint and reproduce the patient-level scores."""

import argparse
import csv
import hashlib
import json
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import DataLoader

from data import CLASS_NAMES
from training import FROZEN_MODULES, WEIGHTS, Slices, model_parts, read_splits, scores_by_patient

ARTIFACTS = Path(__file__).resolve().parent / "artifacts"


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


@torch.inference_mode()
def replay(checkpoint, images, rows, seed):
    encoder, tail = model_parts(seed, None, torch.device("cpu"))
    weights = torch.load(checkpoint, map_location="cpu", weights_only=True)
    encoder.load_state_dict(weights["encoder"])
    tail.load_state_dict(weights["tail"])
    model = torch.nn.Sequential(encoder, tail).eval()
    transform = WEIGHTS.transforms()
    mean = torch.tensor(transform.mean).view(1, 3, 1, 1)
    std = torch.tensor(transform.std).view(1, 3, 1, 1)
    by_patient = {}
    for pixels, _, patients in DataLoader(Slices(images, rows), batch_size=16):
        probabilities = model((pixels.float() / 255 - mean) / std).softmax(1)
        for patient, probability in zip(patients, probabilities, strict=True):
            by_patient.setdefault(patient, []).append(probability)
    return {patient: torch.stack(values).mean(0).numpy() for patient, values in by_patient.items()}


def verify(prepared, run=None):
    manifest = prepared / "manifest.csv"
    directory = run or ARTIFACTS
    checkpoint = directory / "roi_imagenet.pt"
    record = directory / ("metrics.json" if run else "progressive_results.json")
    report = json.loads(record.read_text(encoding="utf-8"))

    if sha256(manifest) != report["manifest_sha256"]:
        raise ValueError("The prepared manifest differs from the experiment record.")
    if run and sha256(run / "manifest.csv") != sha256(manifest):
        raise ValueError("The run and prepared data use different manifests.")
    if sha256(checkpoint) != report["checkpoint_sha256"]:
        raise ValueError("The checkpoint differs from the experiment record.")
    if report["class_names"] != list(CLASS_NAMES) or report["frozen_feature_modules"] != FROZEN_MODULES:
        raise ValueError("The experiment uses a different architecture or class order.")
    for stage in report["stages"].values():
        best = max(stage["history"], key=lambda epoch: epoch["val_macro_f1"])
        if best["epoch"] != stage["best_epoch"] or best["val_macro_f1"] != stage["best_val_macro_f1"]:
            raise ValueError("Checkpoint selection disagrees with the validation history.")

    rows = read_splits(manifest)["test"]
    expected = {row["patient_id"]: int(row["label"]) for row in rows}
    if (len(rows), len(expected)) != (report["test"]["slices"], report["test"]["patients"]):
        raise ValueError("The test cohort differs from the experiment record.")

    images = np.load(prepared / "roi.npy", mmap_mode="r", allow_pickle=False)
    probabilities = replay(checkpoint, images, rows, report["seed"])
    patients = sorted(expected)
    actual = scores_by_patient(
        [expected[patient] for patient in patients],
        [int(probabilities[patient].argmax()) for patient in patients],
    )
    recorded = report["test"]["arms"]["roi_imagenet"]
    if actual != recorded:
        raise ValueError(f"Replayed and recorded patient metrics differ: {actual}")

    if run:
        with (run / "patient_predictions.csv").open(encoding="utf-8", newline="") as stream:
            stored = {row["patient_id"]: row for row in csv.DictReader(stream)}
        if stored.keys() != expected.keys():
            raise ValueError("The run's prediction file has a different set of patients.")
        for patient in patients:
            row = stored[patient]
            archived = [float(row[f"p_roi_imagenet_{i}"]) for i in range(len(CLASS_NAMES))]
            np.testing.assert_allclose(probabilities[patient], archived, atol=1e-5, rtol=1e-5)
            if int(row["label"]) != expected[patient] or int(row["prediction_roi_imagenet"]) != probabilities[patient].argmax():
                raise ValueError("A saved patient label differs from the replay.")

    correct = np.trace(actual["confusion_matrix"])
    print(f"Replayed {len(rows)} slices from {len(patients)} patients.")
    print(f"Correct: {correct}/{len(patients)} | Accuracy: {actual['accuracy']:.2%} | Macro F1: {actual['macro_f1']:.2%}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepared", type=Path, required=True)
    parser.add_argument("--run", type=Path, help="Directory from a fresh training run. Defaults to the published checkpoint.")
    args = parser.parse_args()
    torch.set_num_threads(2)
    verify(args.prepared, args.run)


if __name__ == "__main__":
    main()
