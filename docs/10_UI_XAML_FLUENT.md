# Modern Fluent-Inspired UI (web components)

Reusable web components, not XAML. Design tokens centralised (colour, type, spacing, radius, shadow, breakpoints, dark mode).

## Screens
1. Home — Report a Civic Issue
2. Capture — live camera, GPS accuracy, time; permission-denied fallback
3. Review — evidence, AI issue + confidence, location map, authority + why
4. Prepare/Handoff — copy text, share evidence, open official channel, "I've filed it"
5. Complaint detail — honest timeline, reference field, reminders
6. My Reports — history

## Components
Button, Card, Badge, Dialog, EvidenceCard, IssueCard, AuthorityCard, ComplaintTimeline, MapCard, StatusIndicator, LanguageSwitch, HandoffChecklist.

## Requirements
- English + Kannada (i18n keys from day one; no hard-coded strings).
- Mobile-first; works on low-end Android and slow networks.
- Accessibility: keyboard, screen reader labels, contrast, touch targets, reduced motion.
- Status labels use the honest states from 07/08 only.
- Changing visuals must not require changing business logic.
