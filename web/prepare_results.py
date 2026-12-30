"""Build the web-only aggregate snapshot from reviewed results, without running models."""

import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "web/frontend/src/results/aggregates.json"
MODELS = ("A1", "A2", "B1", "B2")
CLASSES = ("meningioma", "glioma", "pituitary tumor")
DIGESTS = {
    "classification": "b8bba1343836828d92668ab679c28729091ebc2e046afff3f1b04cef57799054",
    "attribution": "83ef238558aec7440ccf8c7413ee85cac5a113e71f527988bd72318a3db8f25e",
    "occlusion": "235ab75de7998c0af6b549e5d632a6c69e90a6197653a853215a6d5b206b6f7c",
}


def reviewed(path, kind):
    content = path.read_bytes()
    if hashlib.sha256(content).hexdigest() != DIGESTS[kind]:
        raise ValueError(f"Changed {kind} source. Review the evidence before updating the snapshot.")
    return content.decode("utf-8")


def classification():
    report = reviewed(ROOT / "docs/analytics/phase_6/report.md", "classification")
    rows = [[cell.strip() for cell in line.strip("|").replace("**", "").replace("−", "-").split("|")]
            for line in report.splitlines() if line.startswith("| ")]
    cohorts = {}
    for key, tag in (("development", "CV"), ("test", "Test")):
        data = {}
        for name in MODELS:
            summary, = [r for r in rows if r[0] == name and len(r) == (6 if tag == "CV" else 9)
                        and "–" in r[3 if tag == "CV" else 4]]
            bounds = summary[3 if tag == "CV" else 4].replace("%", "").split("–")
            model = {"interval": list(map(float, bounds))}
            for unit in ("patient", "slice"):
                row, = [r for r in rows if r[:3] == [tag, name, unit.title()] and len(r) == 7]
                counts = json.loads(row[3].strip("`"))
                model[unit] = counts
                total = sum(map(sum, counts))
                expected = {"CV": (186, 2445), "Test": (47, 619)}[tag][int(unit == "slice")]
                accuracy = 100 * sum(counts[i][i] for i in range(3)) / total
                f1 = sum(200 * counts[i][i] / (sum(counts[i]) + sum(col))
                         for i, col in enumerate(zip(*counts))) / 3
                start = {"CV": (1, 4), "Test": (2, 6)}[tag][int(unit == "slice")]
                if total != expected or summary[start:start+2] != [f"{accuracy:.2f}%", f"{f1:.2f}%"]:
                    raise ValueError(f"Inconsistent published values for {key} {name} {unit}")
            data[name] = model
        contrasts = {}
        for pair in ("B1 - A1", "B2 - A2", "A2 - A1", "B2 - B1"):
            row, = [r for r in rows if r[0].endswith(", " + pair)]
            start = 1 if tag == "CV" else 3
            contrasts[pair] = [float(row[start]), *json.loads(row[start+1].replace("+", ""))]
        cohorts[key] = {"models": data, "contrasts": contrasts}
    folds = {}
    for name in MODELS:
        rows_for_model = [r for r in rows if len(r) == 10 and r[0].isdigit() and r[1] == name]
        if [r[0] for r in rows_for_model] != list("12345"):
            raise ValueError("Expected five ordered development folds")
        folds[name] = {unit: [float(r[index].strip("%")) for r in rows_for_model]
                       for unit, index in (("patient", 7), ("slice", 9))}
    return {**cohorts, "folds": folds}


def development_models(directory, kind):
    doc = json.loads(reviewed(directory / f"{kind}-development/phase7-results.json", kind))
    if (doc["subset"], doc["expected_patients"], doc["expected_slices"]) != ("development", 186, 2445):
        raise ValueError("Expected the reviewed development cohort")
    return doc["results"]["models"]


def attribution(directory):
    output = {}
    for name, model in development_models(directory, "attribution").items():
        overall = model["overall"]["all"]
        if overall["valid_slices"] != 2445 or overall["valid_patients"] != 186:
            raise ValueError("Unexpected Grad-CAM coverage")
        output[name] = {}
        for group in ("overall", *CLASSES):
            row = overall if group == "overall" else model["by_class"][group]["all"]
            output[name][group] = {"share": 100 * row["mean_tar"], "enrichment": row["mean_ae"],
                                   "patients": row["valid_patients"], "slices": row["valid_slices"]}
    return output


def occlusion(directory):
    output = {}
    for name, model in development_models(directory, "occlusion").items():
        scores = {}
        for key in ("original", "tumor_occluded", "matched_control"):
            row = model["conditions"][key]
            scores[key] = {"probability": 100 * row["mean_true_class_probability"],
                           "patientF1": 100 * row["patient"]["macro_f1"],
                           "sliceF1": 100 * row["slice"]["macro_f1"]}
        differences = {}
        for pair, values in model["paired_patient_intervals"].items():
            estimate = values["mean_true_class_probability"]
            changes = model["changes"][pair]
            differences[pair] = {"interval": [100 * estimate[k] for k in ("observed", "lower", "upper")],
                                 "patients": changes["patient_label_changes"], "slices": changes["slice_label_changes"]}
        output[name] = {"scores": scores, "differences": differences}
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, default=Path.home() / "tumor-paradox-phase7")
    parser.add_argument("--check", action="store_true", help="Verify the web snapshot without writing")
    args = parser.parse_args()
    snapshot = {**classification(), "attribution": attribution(args.directory), "occlusion": occlusion(args.directory)}
    text = json.dumps(snapshot, indent=2, allow_nan=False) + "\n"
    if args.check:
        if OUTPUT.read_text(encoding="utf-8") != text:
            raise ValueError("Web snapshot differs from the verified aggregates")
        print("Verified 16 matrices, 20 folds and both development analyses.")
    else:
        OUTPUT.write_text(text, encoding="utf-8")
