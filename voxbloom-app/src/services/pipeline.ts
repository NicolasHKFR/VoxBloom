import { extractFeatures } from '../audio/features';
import { pcmToWavBlob } from '../audio/capture';
import { createMessage } from '../domain/resolver';
import type {
  AudioFeatureResult,
  CommunicationMessage,
  ContextNote,
  InterpretationFeedback,
  VocalEvent,
  VocalSample,
  VocalSignature,
} from '../domain/types';
import { matchEvent, type SignaturePrototype } from '../recognition/matcher';
import { encryptBlob } from '../storage/db';
import {
  applyRetention,
  getCards,
  getContextNotes,
  getEvents,
  getFeedback,
  getProfile,
  getProfiles,
  getSamples,
  getSignatures,
  putEvent,
  putFeedback,
  putSample,
} from '../storage/repository';

export interface ProfileSnapshot {
  profiles: Awaited<ReturnType<typeof import('../storage/repository').getProfiles>>;
  cards: Awaited<ReturnType<typeof getCards>>;
  signatures: VocalSignature[];
  samples: VocalSample[];
  events: VocalEvent[];
  feedback: InterpretationFeedback[];
  contextNotes: ContextNote[];
}

export async function loadSnapshot(profileId: string): Promise<ProfileSnapshot> {
  const [profiles, cards, signatures, samples, events, feedback, contextNotes] = await Promise.all([
    getProfiles(),
    getCards(profileId),
    getSignatures(profileId),
    getSamples(profileId),
    getEvents(profileId),
    getFeedback(profileId),
    getContextNotes(profileId),
  ]);
  return { profiles, cards, signatures, samples, events, feedback, contextNotes };
}

export interface RecordSampleInput {
  profileId: string;
  signatureId: string | null;
  pcm: Float32Array;
  sampleRate: number;
  durationMs: number;
  quality: VocalSample['quality_metadata'];
  keepAudio: boolean;
}

export async function saveVocalSample(input: RecordSampleInput): Promise<{ sample: VocalSample; featureResult: AudioFeatureResult }> {
  const features = extractFeatures(input.pcm, input.sampleRate);
  const audioAssetId = input.keepAudio && features.quality.quality_status === 'ok'
    ? await encryptBlob(pcmToWavBlob(input.pcm, input.sampleRate), { mime_type: 'audio/wav', kind: 'signature_sample' }, input.profileId)
    : null;
  const sample: VocalSample = {
    id: crypto.randomUUID(),
    profile_id: input.profileId,
    signature_id: input.signatureId,
    audio_asset_id: audioAssetId,
    features,
    duration_ms: input.durationMs,
    sample_rate_hz: input.sampleRate,
    quality_metadata: features.quality,
    recorded_at: new Date().toISOString(),
    retention_status: audioAssetId ? 'stored' : 'features_only',
  };
  await putSample(sample);
  return {
    sample,
    featureResult: {
      event_id: sample.id,
      feature_reference: sample.id,
      embedding_payload: features,
      extractor_id: features.extractor_id,
      extractor_version: features.extractor_version,
      quality_metadata: features.quality,
    },
  };
}

export async function analyzeVocalEvent(
  profileId: string,
  pcm: Float32Array,
  sampleRate: number,
  options: {
    keepAudio?: boolean;
    context?: ContextNote | null;
    thresholds?: { known: number; possible: number; margin: number };
  } = {},
): Promise<{ event: VocalEvent; message: CommunicationMessage }> {
  const features = extractFeatures(pcm, sampleRate);
  const eventId = crypto.randomUUID();
  const audioAssetId =
    options.keepAudio && features.quality.quality_status === 'ok'
      ? await encryptBlob(pcmToWavBlob(pcm, sampleRate), { mime_type: 'audio/wav', kind: 'vocal_event' }, profileId)
      : null;
  const [profile, signatures, samples, cards, latestContext] = await Promise.all([
    getProfile(profileId),
    getSignatures(profileId),
    getSamples(profileId),
    getCards(profileId),
    options.context !== undefined ? Promise.resolve(options.context) : getContextNotes(profileId).then((n) => n[n.length - 1] ?? null),
  ]);
  // Context influences ranking only when explicitly enabled by the caregiver.
  const context = profile?.preferences_json.context_enabled ? latestContext : null;
  const prototypes: SignaturePrototype[] = signatures.map((signature) => ({
    signature,
    samples: samples
      .filter((s) => s.signature_id === signature.id && s.features?.quality.quality_status === 'ok')
      .map((s) => s.features!),
  }));
  const result = matchEvent(eventId, features, prototypes, {
    thresholds: options.thresholds,
    context,
  });
  const topSignatureIds = result.candidates.slice(0, 2).map((c) => c.signature_id);
  const associatedCards = signatures
    .filter((s) => topSignatureIds.includes(s.id))
    .flatMap((s) => s.associated_card_ids);
  const proposedCards = associatedCards
    .map((id) => cards.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c && c.enabled));

  const primaryCard = result.outcome === 'known' || result.outcome === 'possible' ? proposedCards[0] ?? null : null;
  const now = new Date().toISOString();
  const event: VocalEvent = {
    id: eventId,
    profile_id: profileId,
    timestamp: now,
    duration_ms: (pcm.length / sampleRate) * 1000,
    audio_asset_id: audioAssetId,
    features,
    recognition_outcome: result.outcome,
    candidate_signature_ids: result.candidates.map((c) => c.signature_id),
    candidates: result.candidates,
    similarity_metadata: result.similarity_metadata,
    matcher_id: result.matcher_id,
    model_version: result.matcher_version,
    reason_code: result.reason_code,
    context_reference: context?.id ?? null,
    quality_metadata: features.quality,
    proposed_card_ids: primaryCard ? [primaryCard.id] : [],
    retention_status: audioAssetId ? 'stored' : 'features_only',
  };
  await putEvent(event);
  await applyRetention(profileId);

  // Canonical message: one object drives both visual display and speech output.
  const message = createMessage(primaryCard, {
    speechEnabled: true,
    interpretationStatus: result.outcome,
  });
  return { event, message };
}

export async function recordFeedback(input: {
  eventId: string;
  profileId: string;
  actorRole: InterpretationFeedback['actor_role'];
  feedbackType: InterpretationFeedback['feedback_type'];
  proposedCardId?: string | null;
  correctedCardId?: string | null;
  note?: string;
}): Promise<InterpretationFeedback> {
  const feedback: InterpretationFeedback = {
    id: crypto.randomUUID(),
    event_id: input.eventId,
    profile_id: input.profileId,
    actor_role: input.actorRole,
    feedback_type: input.feedbackType,
    proposed_card_id: input.proposedCardId ?? null,
    corrected_card_id: input.correctedCardId ?? null,
    note: input.note ?? '',
    created_at: new Date().toISOString(),
  };
  await putFeedback(feedback);
  return feedback;
}

export async function exportEventsJSON(profileId: string): Promise<string> {
  const [events, feedback, signatures, samples] = await Promise.all([
    getEvents(profileId),
    getFeedback(profileId),
    getSignatures(profileId),
    getSamples(profileId),
  ]);
  return JSON.stringify(
    {
      format: 'voxbloom-diagnostics-v1',
      exported_at: new Date().toISOString(),
      matcher_version: '1.0.0',
      events: events.map((e) => ({ ...e, features: undefined })),
      feedback,
      signatures,
      sample_count: samples.length,
    },
    null,
    2,
  );
}
