import type {
  AudioFeatures,
  ContextNote,
  MatchingConfiguration,
  RecognitionCandidate,
  RecognitionResult,
  SimilarityMetadata,
  VocalSignature,
} from '../domain/types';
import { MATCHER_ID, MATCHER_VERSION } from '../audio/features';

export interface SignaturePrototype {
  signature: VocalSignature;
  samples: AudioFeatures[];
}

export interface MatchThresholds {
  known: number;
  possible: number;
  margin: number;
}

export const DEFAULT_THRESHOLDS: MatchThresholds = {
  known: 0.82,
  possible: 0.68,
  margin: 0.05,
};

function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length || !a.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 0 ? dot / denom : 0;
}

export function frameSimilarity(a: number[][], b: number[][]): number {
  if (!a.length || !b.length) return 0;
  const n = a.length;
  const m = b.length;
  let prev = new Float64Array(m + 1).fill(Infinity);
  let curr = new Float64Array(m + 1).fill(Infinity);
  prev[0] = 0;
  for (let i = 1; i <= n; i++) {
    curr.fill(Infinity);
    curr[0] = Infinity;
    for (let j = 1; j <= m; j++) {
      const cost = 1 - cosine(a[i - 1], b[j - 1]);
      curr[j] = cost + Math.min(prev[j], prev[j - 1], curr[j - 1]);
    }
    [prev, curr] = [curr, prev];
  }
  const pathLength = n + m;
  const normalizedCost = prev[m] / pathLength;
  return Math.max(0, 1 - normalizedCost * 2);
}

export function similarity(features: AudioFeatures, prototype: AudioFeatures): number {
  const summaryScore = cosine(features.summary, prototype.summary);
  const dtwScore = frameSimilarity(features.frames, prototype.frames);
  return Math.max(0, Math.min(1, 0.55 * summaryScore + 0.45 * dtwScore));
}

function prototypeFor(samples: AudioFeatures[]): AudioFeatures | null {
  const withFrames = samples.filter((s) => s.frames.length > 0 && s.summary.length > 0);
  if (!withFrames.length) return null;
  const dim = withFrames[0].summary.length;
  const summary = new Array<number>(dim).fill(0);
  for (const s of withFrames) {
    for (let i = 0; i < dim; i++) summary[i] += s.summary[i];
  }
  for (let i = 0; i < dim; i++) summary[i] /= withFrames.length;
  const norm = Math.sqrt(summary.reduce((acc, v) => acc + v * v, 0)) || 1;
  for (let i = 0; i < dim; i++) summary[i] /= norm;
  // Pick median-duration frame sequence as representative to avoid averaging dissimilar time alignments
  const sorted = [...withFrames].sort((a, b) => a.frames.length - b.frames.length);
  const median = sorted[Math.floor(sorted.length / 2)];
  return {
    ...median,
    summary,
    frames: median.frames,
  };
}

export interface MatchOptions {
  thresholds?: MatchThresholds;
  context?: ContextNote | null;
  prototypeOverrides?: Record<string, MatchingConfiguration>;
}

export function matchEvent(
  eventId: string,
  features: AudioFeatures,
  prototypes: SignaturePrototype[],
  options: MatchOptions = {},
): RecognitionResult {
  const active = prototypes.filter((p) => p.signature.status !== 'archived');
  if (features.quality.quality_status !== 'ok') {
    return {
      event_id: eventId,
      outcome: 'unusable',
      candidates: [],
      matcher_id: MATCHER_ID,
      matcher_version: MATCHER_VERSION,
      reason_code: features.quality.reason_code ?? 'poor_audio',
      similarity_metadata: null,
    };
  }
  if (!active.length) {
    return {
      event_id: eventId,
      outcome: 'unknown',
      candidates: [],
      matcher_id: MATCHER_ID,
      matcher_version: MATCHER_VERSION,
      reason_code: prototypes.length ? 'no_usable_prototypes' : 'no_signatures',
      similarity_metadata: null,
    };
  }

  const contextLabel = options.context
    ? [options.context.activity, options.context.routine_label, options.context.environment_note]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
    : '';
  const contextBoosted: string[] = [];
  const scored = active
    .map((p) => {
      const proto = prototypeFor(p.samples);
      if (!proto) return null;
      let score = similarity(features, proto);
      const signatureText = `${p.signature.name} ${p.signature.description}`.toLowerCase();
      if (contextLabel && signatureText && signatureText.includes(contextLabel)) {
        score = Math.min(1, score + 0.03);
        contextBoosted.push(p.signature.id);
      }
      return {
        signature_id: p.signature.id,
        similarity_value: Number(score.toFixed(4)),
        rank: 0,
      };
    })
    .filter((x): x is RecognitionCandidate => x !== null)
    .sort((a, b) => b.similarity_value - a.similarity_value);

  if (!scored.length) {
    return {
      event_id: eventId,
      outcome: 'unknown',
      candidates: [],
      matcher_id: MATCHER_ID,
      matcher_version: MATCHER_VERSION,
      reason_code: 'no_usable_prototypes',
      similarity_metadata: null,
    };
  }
  scored.forEach((c, i) => (c.rank = i + 1));
  const best = scored[0];
  const runnerUp = scored[1]?.similarity_value ?? 0;
  const margin = best.similarity_value - runnerUp;
  const thresholds = { ...DEFAULT_THRESHOLDS, ...options.thresholds };
  const meta: SimilarityMetadata = {
    best_score: best.similarity_value,
    runner_up_score: runnerUp,
    margin: Number(margin.toFixed(4)),
    ...(contextBoosted.length ? { context_boosted_signature_ids: contextBoosted } : {}),
  };

  let outcome: RecognitionResult['outcome'] = 'unknown';
  let reason_code = 'below_threshold';
  if (best.similarity_value >= thresholds.known && margin >= thresholds.margin) {
    outcome = 'known';
    reason_code = 'strong_child_specific_match';
  } else if (best.similarity_value >= thresholds.possible) {
    outcome = 'possible';
    reason_code = margin < thresholds.margin ? 'ambiguous' : 'possible_match';
  }
  const candidates = outcome === 'unknown' ? scored.slice(0, 3) : scored.slice(0, 3);
  return {
    event_id: eventId,
    outcome,
    candidates,
    matcher_id: MATCHER_ID,
    matcher_version: MATCHER_VERSION,
    reason_code,
    similarity_metadata: meta,
  };
}
