# VOXBLOOM

Local-first, tablet-first communication support app implementing the VOXBLOOM Product Requirements and Software Specification v1.0.

**Product principle:** help communication partners understand the child without taking control of the child's communication away from them. A vocal pattern match is **not** proof of intent.

## Run

```bash
npm install
npm run dev      # development
npm run build    # typecheck + production bundle (offline PWA)
npm run preview  # production preview
npm test         # unit tests
npm run lint
```

No backend, account, cloud service, or internet connection needed for core communication. Install as a PWA on tablets for offline use. Serve over HTTPS or `localhost` (browser WebCrypto, IndexedDB and microphone APIs require a secure context).

Speech output always comes from the same canonical `CommunicationMessage` shown on screen. Child card selections speak immediately when speech is enabled; uncertain vocal suggestions require an explicit "Say it" press to avoid surprise audio.

## What is implemented

| Spec area | Implementation |
|---|---|
| Child profiles & settings | Multi-profile local storage; themes (calm/bright/warm/high-contrast), grid size, touch target, spacing, text labels, speech, sensory/access preferences |
| Visual communication board | Large configurable cards, categories, personal photos/symbols/emojis, pinned cards, immediate visual selection feedback, mute |
| Essential autonomy cards | `NO`, `STOP`, `HELP`, `BREAK`, `SOMETHING ELSE` always visible, cannot be deleted or hidden |
| Partner → child | Typed text matched to reviewed cards; First/Then visual sequence with partner review before presenting; optional flagged speech-to-text |
| Audio capture | Mic permission on use only, visible listening indicator, immediate stop control, VAD segmentation, quality checks (too short / low level / clipped / silence) |
| Vocal sample management | Caregiver manual recording, playback, deletion, signature assignment, unassigned samples |
| Vocal Signature Library | Status `unreviewed/provisional/supported/ambiguous/archived`, 0..n provisional card associations, versioned matcher config |
| Personalized recognition | Child-specific log-mel (32-band) features + cosine/DTW nearest-prototype matching; conservative `known / possible / unknown / unusable` outcomes; explicit reason codes; feature extractor and matcher isolated behind stable interfaces |
| Unknown vocalization | Neutral "I heard you", small optional familiar choices, no forced selection, no repeated prompts, full board remains available |
| Correction & feedback | Child `NO / NOT THAT` (no speech/typing/precision needed), recorded as `child_rejected`; caregiver accept/reject/uncertain/corrected-card workflow; caregiver observation and child rejection stored separately |
| History & diagnostics | Full local event log with candidates, scores, margins, matcher/model versions, context notes (only when explicitly enabled), feedback |
| Privacy & retention | Guardian consent gate, optional caregiver PIN, AES-GCM encrypted local audio/images in IndexedDB, features-only default (no raw audio stored), configurable retention, purge raw audio, JSON export, cascading profile deletion, no trackers/ads/cloud |
| Offline | Service worker caches app shell; core board works with no mic permission and no AI |

## Architecture

```
src/
  domain/        types.ts (spec §8), resolver.ts (canonical CommunicationMessage)
  audio/         capture.ts (mic/VAD/WAV), features.ts (log-mel + quality)
  recognition/   matcher.ts (child-specific prototype matching, replaceable)
  services/      pipeline.ts (capture → features → match → event → message, feedback)
  storage/       db.ts (IndexedDB + AES-GCM), repository.ts (CRUD, retention, export/delete)
  ui/            ChildBoard, VocalEventScreen, PartnerView, CaregiverConsole, ConsentGate
public/          manifest.webmanifest, sw.js (offline shell)
```

Internal contracts from spec §9.4 (`AudioCaptureResult`, `AudioFeatureResult`, `RecognitionResult`, `CommunicationMessage`) are defined in `src/domain/types.ts`. The UI renders only the canonical `CommunicationMessage`; display and speech never diverge.

## Recognition boundary

Acoustic similarity and semantic meaning are separate. Thresholds are conservative (default known ≥ 0.82, possible ≥ 0.68, margin ≥ 0.05) and configurable in Caregiver → Profile. Unknown/ambiguous sounds never produce a fabricated translation. Evaluate with held-out recordings from the same child before pilot use; recognition accuracy is not the product's success measure.

## Safety and legal

Communication support only — not an emergency, diagnostic, medical, emotion-recognition, or behavioural prediction tool. Never use a displayed interpretation as the sole basis for medical, safety or safeguarding decisions. Complete jurisdiction-appropriate legal review before pilot deployment, including Indonesia's Personal Data Protection Law (Law No. 27 of 2022) if deployed in Indonesia. This is not legal advice.
