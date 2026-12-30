"""Dataset, model and evaluation helpers for the progressive MobileNet experiment."""

import csv
from collections import defaultdict

import numpy as np
import torch
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, recall_score
from torch import nn
from torch.utils.data import DataLoader, Dataset
from torchvision.models import MobileNet_V3_Small_Weights, mobilenet_v3_small

from data import CLASS_NAMES

FROZEN_MODULES = 9
WEIGHTS = MobileNet_V3_Small_Weights.IMAGENET1K_V1
WEIGHT_HASH = "047dcff4addef86ea5bc2eff13c9614dc11f47ab1160d0a71a25e7db994f4e1f"


class Slices(Dataset):
    def __init__(self, images, rows):
        indices = [int(row["index"]) for row in rows]
        self.images = torch.from_numpy(images[indices]).unsqueeze(1)
        self.labels = torch.tensor([int(row["label"]) for row in rows])
        self.patients = [row["patient_id"] for row in rows]

    def __len__(self):
        return len(self.labels)

    def __getitem__(self, index):
        return self.images[index], self.labels[index], self.patients[index]


def get_device(choice):
    if choice == "cuda" and not torch.cuda.is_available():
        raise SystemExit(
            "CUDA indisponible avec cette installation de PyTorch. Essaie --device cpu."
        )
    if choice == "auto":
        choice = "cuda" if torch.cuda.is_available() else "cpu"
    return torch.device(choice)


def read_splits(manifest):
    with manifest.open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    splits = {
        name: [row for row in rows if row["split"] == name] for name in ("train", "val", "test")
    }
    indices = sorted(int(row["index"]) for row in rows)
    if indices != list(range(len(rows))) or sum(map(len, splits.values())) != len(rows):
        raise ValueError("Indices ou partitions invalides dans le manifeste.")
    if len({int(row["slice_id"]) for row in rows}) != len(rows):
        raise ValueError("Chaque coupe doit apparaître une seule fois.")
    patient_split = {}
    for split, entries in splits.items():
        if {int(row["label"]) for row in entries} != set(range(len(CLASS_NAMES))):
            raise ValueError(f"Les trois classes sont requises dans la partition {split}.")
        for row in entries:
            patient = row["patient_id"]
            details = (split, int(row["label"]))
            if not patient.strip() or patient_split.setdefault(patient, details) != details:
                raise ValueError(f"Partition ou étiquette incohérente pour le patient {patient!r}.")
    return splits


def scores_by_patient(true, predicted):
    labels = list(range(len(CLASS_NAMES)))
    recall = recall_score(true, predicted, labels=labels, average=None, zero_division=0)
    return {
        "macro_f1": f1_score(true, predicted, labels=labels, average="macro", zero_division=0),
        "accuracy": accuracy_score(true, predicted),
        "balanced_accuracy": float(np.mean(recall)),
        "recall_by_class": dict(zip(CLASS_NAMES, recall.tolist())),
        "confusion_matrix": confusion_matrix(true, predicted, labels=labels).tolist(),
    }


class EncodedSlices(Dataset):
    def __init__(self, features, source):
        self.features = features
        self.labels = source.labels
        self.patients = source.patients

    def __len__(self):
        return len(self.labels)

    def __getitem__(self, index):
        return self.features[index], self.labels[index], self.patients[index]


def model_parts(seed, pretrained, device):
    torch.manual_seed(seed)
    model = mobilenet_v3_small(weights=None)
    if pretrained is not None:
        model.load_state_dict(pretrained)
    encoder = model.features[:FROZEN_MODULES].requires_grad_(False).eval()

    torch.manual_seed(seed)
    head = nn.Linear(model.classifier[0].in_features, len(CLASS_NAMES))
    tail = nn.Sequential(model.features[FROZEN_MODULES:], model.avgpool, nn.Flatten(1), head)
    return tuple(
        part.to(device=device, memory_format=torch.channels_last) for part in (encoder, tail)
    )


@torch.no_grad()
def encode(encoder, images, rows, batch_size, device):
    # Cache the frozen encoder outputs, including the fixed BatchNorm statistics.
    source = Slices(images, rows)
    transform = WEIGHTS.transforms()
    mean = torch.tensor(transform.mean, device=device).view(1, 3, 1, 1)
    std = torch.tensor(transform.std, device=device).view(1, 3, 1, 1)
    parts = []
    for pixels, _, _ in DataLoader(source, batch_size=batch_size):
        grayscale = pixels.to(device=device, dtype=torch.float32).div_(255)
        inputs = ((grayscale - mean) / std).contiguous(memory_format=torch.channels_last)
        parts.append(encoder(inputs).cpu())
    return EncodedSlices(torch.cat(parts), source)


def epoch(model, loader, criterion, device, optimizer=None):
    training = optimizer is not None
    model.train(training)
    total_loss = 0.0
    true_labels, by_patient = {}, defaultdict(list)
    with torch.set_grad_enabled(training):
        for features, labels, patient_ids in loader:
            features = features.to(device=device, memory_format=torch.channels_last)
            logits = model(features)
            loss = criterion(logits, labels.to(device))
            if training:
                optimizer.zero_grad(set_to_none=True)
                loss.backward()
                optimizer.step()
            else:
                probabilities = logits.softmax(dim=1).cpu().numpy()
                for patient, label, probability in zip(patient_ids, labels.tolist(), probabilities):
                    true_labels[patient] = label
                    by_patient[patient].append(probability)
            total_loss += loss.item() * len(labels)
    patients = sorted(by_patient)
    prediction = {
        "patients": patients,
        "label": [true_labels[patient] for patient in patients],
        "probability": [np.mean(by_patient[patient], axis=0) for patient in patients],
    }
    return total_loss / len(loader.dataset), prediction


def evaluate_roi(images, splits, args, device):
    encoder, tail = model_parts(args.seed, None, device)
    weights = torch.load(args.run / "roi_imagenet.pt", map_location="cpu", weights_only=True)
    encoder.load_state_dict(weights["encoder"])
    tail.load_state_dict(weights["tail"])
    test = encode(encoder, images, splits["test"], args.batch_size, device)
    loader = DataLoader(test, batch_size=args.batch_size)
    _, predictions = epoch(tail, loader, nn.CrossEntropyLoss(), device)
    labels = np.asarray(predictions["label"])
    probabilities = np.asarray(predictions["probability"])
    classes = probabilities.argmax(axis=1)
    majority_class = np.bincount(
        list({row["patient_id"]: int(row["label"]) for row in splits["train"]}.values())
    ).argmax()

    with (args.run / "patient_predictions.csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.writer(stream)
        writer.writerow(["patient_id", "label", "prediction_roi_imagenet"] +
                        [f"p_roi_imagenet_{i}" for i in range(len(CLASS_NAMES))])
        for patient, label, predicted, row in zip(
            predictions["patients"], labels, classes, probabilities, strict=True
        ):
            writer.writerow([patient, label, predicted, *row])

    return {
        "patients": len(labels),
        "slices": len(splits["test"]),
        "arms": {"roi_imagenet": scores_by_patient(labels, classes)},
        "contrasts": {},
        "train_majority_class": CLASS_NAMES[majority_class],
        "majority_baseline": scores_by_patient(labels, np.full_like(labels, majority_class)),
    }
