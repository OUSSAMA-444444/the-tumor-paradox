# Proposal for a separate tumor-presence study

This is a design proposal. No detector has been trained, validated or enabled. The four existing classifiers receive slices from three known tumor classes. Their softmax scores cannot establish the absence of a tumor. Neither masking a tumor nor selecting a low-scoring slice creates a verified negative example.

## Define the target before collecting data

For the current single-slice interface, the proposed target is whether a tumor is visible on an eligible image. An image without a visible lesion cannot rule out a lesion elsewhere in the study. Patient-level detection would require a separate study with complete examinations and patient-level reference labels. Set eligibility criteria, ambiguous-case handling, minimum performance criteria and the reference review process before developing the model.

## Data and partitions

- Obtain authorization and compatible licenses for de-identified positive and negative images with independently reviewed slice labels. Record the evidence supporting negative labels. Include relevant non-tumor abnormalities and ambiguous findings for failure analysis.
- Match acquisition protocols, contrast, site, scanner and image preparation across classes where possible. Audit whether institutional markings, borders, resolution or source alone predict the label. Avoid collecting every negative from a different source than the positives.
- Establish a separate versioned inventory and integrity baseline. Deduplicate studies and group all examinations from a patient in one partition. Preserve the existing study's accepted manifests and leave its independent test cohort closed.
- Reserve an external site or independently collected cohort for a final frozen evaluation. Plan sample sizes around uncertainty in sensitivity and specificity and the intended population.

## Development and validation

Use whole slices so deployment requires no tumor annotation. Compare a simple baseline with a candidate detector under identical patient splits. Keep fitting, calibration and threshold selection within development data. Define an abstention rule for unsupported or ambiguous inputs. Freeze preprocessing, weights, class order, thresholds and the evaluation plan before independent testing.

Report sensitivity, specificity, precision, negative predictive value, AUROC, precision–recall curves, calibration and abstention coverage. Include prevalence, patient-clustered uncertainty intervals and subgroup results by acquisition site and lesion characteristics. Review false negatives and false positives. Evaluate any two-stage system end to end, including detection errors and tumors outside the three supported categories.

## Integration gate

Keep the API capability `tumor_presence_detection` false until a separately reviewed model and its evaluation satisfy the predeclared criteria. Introduce a versioned detector endpoint returning eligibility, a slice-level result, score and model identity. Keep detector output separate from tumor-type scores. A positive detection alone cannot establish that a lesion belongs to one of the three supported types.

The interface should explicitly represent unavailable, unsupported and indeterminate states. An eligible positive slice may proceed to classification only within the supported class scope. B1 and B2 would still require an aligned expert mask. Preserve the original three-class workflow for known cases and the research-only notice throughout.
