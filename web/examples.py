"""Shared selection of the three approved development examples."""

from src.data.pipeline import PreprocessingPipeline


def development_examples(pipeline: PreprocessingPipeline):
    development = pipeline.dataset("development")
    # Fixed illustration choices in manifest order, among masks covering >= 0.7%.
    choices = {"meningioma": 9, "glioma": 7, "pituitary tumor": 9}
    selected = {}
    for index, record in enumerate(development.records):
        label = record.tumor_class
        if label in selected:
            continue
        sample = development.load_raw(index, include_mask=True)
        if sample.mask is None or sample.mask.mean() < 0.007:
            continue
        choices[label] -= 1
        if choices[label] == 0:
            selected[label] = (index, sample)
        if len(selected) == len(choices):
            break
    if selected.keys() != choices.keys():
        raise ValueError("Missing development example")
    return {label: selected[label] for label in choices}
