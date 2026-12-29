// VOXBLOOM domain model. Acoustic recognition and semantic interpretation are deliberately separate.

export type ID = string;

export interface ChildProfile {
  id: ID;
  display_name: string;
  language: string;
  preferences_json: ProfilePreferences;
  consent: ConsentRecord | null;
  created_at: string;
  updated_at: string;
}

export interface ProfilePreferences {
  theme: 'calm' | 'bright' | 'high-contrast' | 'warm';
  cards_per_row: number;
  touch_target_px: number;
  card_spacing_px: number;
  show_text_labels: boolean;
  speech_enabled: boolean;
  speech_rate: number;
  audio_capture_enabled: boolean;
  listening_mode: 'manual' | 'auto';
  raw_audio_retention: 'features_only' | 'session' | 'keep_until_deleted';
  retention_days: number;
  recognition_known_threshold: number;
  recognition_possible_threshold: number;
  recognition_margin: number;
  context_enabled: boolean;
  partner_stt_enabled: boolean;
}

export interface ConsentRecord {
  guardian_name: string;
  acknowledged_at: string;
  acknowledged_audio_collection: boolean;
  acknowledged_local_only: boolean;
}

export type CardCategory =
  | 'autonomy'
  | 'basic_needs'
  | 'preferences'
  | 'sensory'
  | 'social'
  | 'activities'
  | 'people'
  | 'places'
  | 'help'
  | 'custom';

export interface CommunicationCard {
  id: ID;
  profile_id: ID;
  category: CardCategory;
  label: string;
  message_text: string;
  visual_asset_id: ID | null;
  visual_emoji: string;
  speech_text: string;
  recorded_voice_asset_id: ID | null;
  pinned: boolean;
  essential: boolean;
  sort_order: number;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export type SignatureStatus = 'unreviewed' | 'provisional' | 'supported' | 'ambiguous' | 'archived';

export interface MatchingConfiguration {
  algorithm: 'logmel32-prototype-v1';
  version: string;
  thresholds?: {
    known?: number;
    possible?: number;
    margin?: number;
  };
}

export interface VocalSignature {
  id: ID;
  profile_id: ID;
  name: string;
  description: string;
  status: SignatureStatus;
  associated_card_ids: ID[];
  matching_configuration: MatchingConfiguration;
  created_at: string;
  updated_at: string;
}

export type RetentionStatus = 'stored' | 'features_only' | 'expired' | 'deleted';

export interface QualityMetadata {
  rms: number;
  peak: number;
  clipped_ratio: number;
  voiced_ratio: number;
  quality_status: 'ok' | 'too_short' | 'too_quiet' | 'clipped' | 'silence';
  reason_code?: string;
}

export interface AudioFeatures {
  extractor_id: 'logmel32-v1';
  extractor_version: string;
  sample_rate_hz: number;
  duration_ms: number;
  summary: number[];
  frames: number[][];
  quality: QualityMetadata;
}

export interface VocalSample {
  id: ID;
  profile_id: ID;
  signature_id: ID | null;
  audio_asset_id: ID | null;
  features: AudioFeatures | null;
  duration_ms: number;
  sample_rate_hz: number;
  quality_metadata: QualityMetadata;
  recorded_at: string;
  retention_status: RetentionStatus;
}

export type RecognitionOutcome = 'known' | 'possible' | 'unknown' | 'unusable';

export interface RecognitionCandidate {
  signature_id: ID;
  similarity_value: number;
  rank: number;
}

export interface SimilarityMetadata {
  best_score: number;
  runner_up_score: number;
  margin: number;
  context_boosted_signature_ids?: ID[];
}

export interface VocalEvent {
  id: ID;
  profile_id: ID;
  timestamp: string;
  duration_ms: number;
  audio_asset_id: ID | null;
  features: AudioFeatures | null;
  recognition_outcome: RecognitionOutcome;
  candidate_signature_ids: ID[];
  candidates: RecognitionCandidate[];
  similarity_metadata: SimilarityMetadata | null;
  matcher_id: string;
  model_version: string;
  reason_code: string;
  context_reference: ID | null;
  quality_metadata: QualityMetadata | null;
  proposed_card_ids: ID[];
  retention_status: RetentionStatus;
}

export type FeedbackType = 'accepted' | 'rejected' | 'uncertain' | 'not_reviewed' | 'child_rejected';
export type ActorRole = 'child' | 'caregiver' | 'partner';

export interface InterpretationFeedback {
  id: ID;
  event_id: ID;
  profile_id: ID;
  actor_role: ActorRole;
  feedback_type: FeedbackType;
  proposed_card_id: ID | null;
  corrected_card_id: ID | null;
  note: string;
  created_at: string;
}

export interface ContextNote {
  id: ID;
  profile_id: ID;
  event_id: ID | null;
  activity: string;
  environment_note: string;
  routine_label: string;
  created_at: string;
}

export type AssetType = 'pictogram' | 'photo' | 'illustration' | 'audio' | 'animation';

export interface Asset {
  id: ID;
  profile_id: ID | null;
  asset_type: AssetType;
  local_path: string;
  mime_type: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

// Internal service contracts (spec 9.4)
export interface AudioCaptureResult {
  event_id: ID;
  audio_reference: ID | null;
  duration_ms: number;
  sample_rate_hz: number;
  quality_status: QualityMetadata['quality_status'];
  recorded_at: string;
}

export interface AudioFeatureResult {
  event_id: ID;
  feature_reference: ID;
  embedding_payload: AudioFeatures;
  extractor_id: string;
  extractor_version: string;
  quality_metadata: QualityMetadata;
}

export interface RecognitionResult {
  event_id: ID;
  outcome: RecognitionOutcome;
  candidates: RecognitionCandidate[];
  matcher_id: string;
  matcher_version: string;
  reason_code: string;
  similarity_metadata: SimilarityMetadata | null;
}

export interface CommunicationMessage {
  message_id: ID;
  card_id: ID | null;
  visual_asset_reference: ID | null;
  visual_emoji: string;
  display_text: string;
  speech_text: string | null;
  speech_enabled: boolean;
  interpretation_status: RecognitionOutcome | 'selected' | 'unknown_acknowledgement';
}

export interface AppSettings {
  guardian_pin_hash: string | null;
  consent_acknowledged_at: string | null;
  data_inventory_acknowledged: boolean;
  active_profile_id: ID | null;
}

export interface ProfileExportBundle {
  format: 'voxbloom-export-v1';
  exported_at: string;
  profile: ChildProfile;
  cards: CommunicationCard[];
  signatures: VocalSignature[];
  samples: VocalSample[];
  events: VocalEvent[];
  feedback: InterpretationFeedback[];
  context_notes: ContextNote[];
  assets: Asset[];
}
