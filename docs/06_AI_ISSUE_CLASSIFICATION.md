# AI Issue Classification

## Provider
Behind an `AiProvider` interface (model swappable). Record model name/version with every result.

## Input
Image, optional clip frame(s), citizen description, location, selected language.

## Output
issue_type, confidence (0–1), severity (low/medium/high) with reason, short description (in selected language), suggested department.

## Taxonomy
SANITATION: garbage, overflowing bin, illegal dumping, construction debris
ROADS: pothole, road damage, broken footpath, obstruction
WATER: leakage, sewage overflow, blocked drain, waterlogging
LIGHTING: streetlight failure, damaged public lighting
PUBLIC_SAFETY: open manhole, dangerous public infrastructure
OTHER_UNCLEAR: not one of the above / unreadable image

## Decision rules (tune with test data)
- confidence ≥ 0.75 → pre-select, citizen confirms
- 0.4–0.75 → show top 2–3 options, citizen chooses
- < 0.4 or OTHER_UNCLEAR → citizen picks category manually; no auto-routing
- Citizen can always edit the category and description.

## Safety
- Treat citizen text and image text as untrusted (prompt-injection safe): the model output is constrained to the schema and validated.
- Do not identify people; flag images with faces/plates for blurring on shared copies.
- Severity is a recommendation only; never presented as official priority.

## Evaluation
Build a labelled test set (real Bengaluru-style images, day/night, rain). Track accuracy per class, confusion matrix, and rate of manual overrides. Set launch thresholds before release.
