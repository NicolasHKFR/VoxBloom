import type {
  AppSettings,
  Asset,
  ChildProfile,
  CommunicationCard,
  ContextNote,
  InterpretationFeedback,
  ProfileExportBundle,
  VocalEvent,
  VocalSample,
  VocalSignature,
} from '../domain/types';
import { deleteBlob, getDB } from './db';

export const ESSENTIAL_CARDS: Array<{
  category: CommunicationCard['category'];
  label: string;
  message_text: string;
  visual_emoji: string;
  sort_order: number;
}> = [
  { category: 'autonomy', label: 'NO', message_text: 'No', visual_emoji: '🚫', sort_order: 0 },
  { category: 'autonomy', label: 'STOP', message_text: 'Stop', visual_emoji: '✋', sort_order: 1 },
  { category: 'help', label: 'HELP', message_text: 'Help', visual_emoji: '🆘', sort_order: 2 },
  { category: 'basic_needs', label: 'BREAK', message_text: 'Break', visual_emoji: '⏸️', sort_order: 3 },
  { category: 'autonomy', label: 'SOMETHING ELSE', message_text: 'Something else', visual_emoji: '❓', sort_order: 4 },
];

const STARTER_CARDS: Array<{
  category: CommunicationCard['category'];
  label: string;
  message_text: string;
  visual_emoji: string;
}> = [
  { category: 'basic_needs', label: 'WATER', message_text: 'Water', visual_emoji: '💧' },
  { category: 'basic_needs', label: 'FOOD', message_text: 'Food', visual_emoji: '🍎' },
  { category: 'basic_needs', label: 'TOILET', message_text: 'Toilet', visual_emoji: '🚻' },
  { category: 'basic_needs', label: 'TIRED', message_text: 'Tired', visual_emoji: '😴' },
  { category: 'preferences', label: 'YES', message_text: 'Yes', visual_emoji: '✅' },
  { category: 'preferences', label: 'LIKE', message_text: 'I like this', visual_emoji: '👍' },
  { category: 'preferences', label: 'DON\'T LIKE', message_text: 'I don\'t like this', visual_emoji: '👎' },
  { category: 'preferences', label: 'MORE', message_text: 'More', visual_emoji: '➕' },
  { category: 'preferences', label: 'FINISHED', message_text: 'Finished', visual_emoji: '🏁' },
  { category: 'sensory', label: 'TOO LOUD', message_text: 'Too loud', visual_emoji: '🔊' },
  { category: 'sensory', label: 'QUIET', message_text: 'Quiet please', visual_emoji: '🤫' },
  { category: 'sensory', label: 'LIGHTS OFF', message_text: 'Lights off', visual_emoji: '💡' },
  { category: 'sensory', label: 'COMFORTABLE', message_text: 'Comfortable', visual_emoji: '🛋️' },
  { category: 'social', label: 'HI', message_text: 'Hi', visual_emoji: '👋' },
  { category: 'social', label: 'THANK YOU', message_text: 'Thank you', visual_emoji: '💛' },
  { category: 'social', label: 'WAIT', message_text: 'Wait', visual_emoji: '⏳' },
  { category: 'social', label: 'MY TURN', message_text: 'My turn', visual_emoji: '🔄' },
  { category: 'activities', label: 'PLAY', message_text: 'Play', visual_emoji: '🧸' },
  { category: 'activities', label: 'READ', message_text: 'Read', visual_emoji: '📖' },
  { category: 'activities', label: 'OUTSIDE', message_text: 'Outside', visual_emoji: '🌳' },
  { category: 'activities', label: 'MUSIC', message_text: 'Music', visual_emoji: '🎵' },
  { category: 'people', label: 'MOM', message_text: 'Mom', visual_emoji: '👩' },
  { category: 'people', label: 'DAD', message_text: 'Dad', visual_emoji: '👨' },
  { category: 'people', label: 'TEACHER', message_text: 'Teacher', visual_emoji: '🧑‍🏫' },
  { category: 'places', label: 'HOME', message_text: 'Home', visual_emoji: '🏠' },
  { category: 'places', label: 'SCHOOL', message_text: 'School', visual_emoji: '🏫' },
  { category: 'help', label: 'HURTS', message_text: 'Something hurts', visual_emoji: '🩹' },
  { category: 'help', label: 'I NEED A BREAK', message_text: 'I need a break', visual_emoji: '🧘' },
];

export function defaultProfile(displayName: string): ChildProfile {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    display_name: displayName,
    language: navigator.language || 'en',
    preferences_json: {
      theme: 'calm',
      cards_per_row: 3,
      touch_target_px: 120,
      card_spacing_px: 12,
      show_text_labels: true,
      speech_enabled: true,
      speech_rate: 1,
      audio_capture_enabled: false,
      listening_mode: 'manual',
      raw_audio_retention: 'features_only',
      retention_days: 7,
      recognition_known_threshold: 0.82,
      recognition_possible_threshold: 0.68,
      recognition_margin: 0.05,
      context_enabled: false,
      partner_stt_enabled: false,
    },
    consent: null,
    created_at: now,
    updated_at: now,
  };
}

export async function createProfile(displayName: string): Promise<ChildProfile> {
  const profile = defaultProfile(displayName);
  const db = await getDB();
  const tx = db.transaction(['profiles', 'cards', 'settings'], 'readwrite');
  await tx.objectStore('profiles').put(profile);
  const now = new Date().toISOString();
  for (const essential of ESSENTIAL_CARDS) {
    const card: CommunicationCard = {
      id: crypto.randomUUID(),
      profile_id: profile.id,
      category: essential.category,
      label: essential.label,
      message_text: essential.message_text,
      visual_asset_id: null,
      visual_emoji: essential.visual_emoji,
      speech_text: essential.message_text,
      recorded_voice_asset_id: null,
      pinned: true,
      essential: true,
      sort_order: essential.sort_order,
      enabled: true,
      created_at: now,
      updated_at: now,
    };
    await tx.objectStore('cards').put(card);
  }
  for (const starter of STARTER_CARDS) {
    const card: CommunicationCard = {
      id: crypto.randomUUID(),
      profile_id: profile.id,
      category: starter.category,
      label: starter.label,
      message_text: starter.message_text,
      visual_asset_id: null,
      visual_emoji: starter.visual_emoji,
      speech_text: starter.message_text,
      recorded_voice_asset_id: null,
      pinned: false,
      essential: false,
      sort_order: 100 + STARTER_CARDS.indexOf(starter),
      enabled: true,
      created_at: now,
      updated_at: now,
    };
    await tx.objectStore('cards').put(card);
  }
  const currentSettings = (await tx.objectStore('settings').get('singleton')) ?? {
    active_profile_id: null,
    guardian_pin_hash: null,
    consent_acknowledged_at: null,
    data_inventory_acknowledged: false,
  };
  await tx.objectStore('settings').put({ ...currentSettings, active_profile_id: profile.id }, 'singleton');
  await tx.done;
  return profile;
}

export async function getProfiles(): Promise<ChildProfile[]> {
  return (await getDB()).getAll('profiles');
}

export async function getProfile(id: string): Promise<ChildProfile | undefined> {
  return (await getDB()).get('profiles', id);
}

export async function updateProfile(profile: ChildProfile): Promise<void> {
  await (await getDB()).put('profiles', { ...profile, updated_at: new Date().toISOString() });
}

export async function getSettings(): Promise<AppSettings> {
  return (await (await getDB()).get('settings', 'singleton')) ?? {
    active_profile_id: null,
    guardian_pin_hash: null,
    consent_acknowledged_at: null,
    data_inventory_acknowledged: false,
  };
}

export async function updateSettings(settings: Partial<AppSettings>): Promise<void> {
  const db = await getDB();
  const existing = await getSettings();
  await db.put('settings', { ...existing, ...settings }, 'singleton');
}

export async function getCards(profileId: string): Promise<CommunicationCard[]> {
  const db = await getDB();
  const cards = await db.getAllFromIndex('cards', 'by-profile', profileId);
  return cards.sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.sort_order - b.sort_order || a.label.localeCompare(b.label));
}

export async function putCard(card: CommunicationCard): Promise<void> {
  await (await getDB()).put('cards', card);
}

export async function deleteCard(id: string): Promise<void> {
  const db = await getDB();
  const card = await db.get('cards', id);
  if (!card) return;
  if (card.essential) throw new Error('Essential communication cards cannot be deleted.');
  if (card.visual_asset_id) await deleteBlob(card.visual_asset_id);
  if (card.recorded_voice_asset_id) await deleteBlob(card.recorded_voice_asset_id);
  await db.delete('cards', id);
  const sigs = await db.getAllFromIndex('signatures', 'by-profile', card.profile_id);
  for (const sig of sigs) {
    if (sig.associated_card_ids.includes(id)) {
      await db.put('signatures', { ...sig, associated_card_ids: sig.associated_card_ids.filter((x) => x !== id) });
    }
  }
}

export async function getSignatures(profileId: string): Promise<VocalSignature[]> {
  return (await getDB()).getAllFromIndex('signatures', 'by-profile', profileId);
}

export async function putSignature(signature: VocalSignature): Promise<void> {
  await (await getDB()).put('signatures', { ...signature, updated_at: new Date().toISOString() });
}

export async function deleteSignature(id: string): Promise<void> {
  const db = await getDB();
  const samples = await db.getAllFromIndex('samples', 'by-signature', id);
  for (const sample of samples) {
    if (sample.audio_asset_id) await deleteBlob(sample.audio_asset_id);
    await db.delete('samples', sample.id);
  }
  await db.delete('signatures', id);
}

export async function getSamples(profileId: string): Promise<VocalSample[]> {
  return (await getDB()).getAllFromIndex('samples', 'by-profile', profileId);
}

export async function putSample(sample: VocalSample): Promise<void> {
  await (await getDB()).put('samples', sample);
}

export async function deleteSample(id: string): Promise<void> {
  const db = await getDB();
  const sample = await db.get('samples', id);
  if (sample?.audio_asset_id) await deleteBlob(sample.audio_asset_id);
  await db.delete('samples', id);
}

export async function getEvents(profileId: string): Promise<VocalEvent[]> {
  const events = await (await getDB()).getAllFromIndex('events', 'by-profile', profileId);
  return events.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export async function putEvent(event: VocalEvent): Promise<void> {
  await (await getDB()).put('events', event);
}

export async function getFeedback(profileId: string): Promise<InterpretationFeedback[]> {
  return (await getDB()).getAllFromIndex('feedback', 'by-profile', profileId);
}

export async function putFeedback(feedback: InterpretationFeedback): Promise<void> {
  await (await getDB()).put('feedback', feedback);
}

export async function getContextNotes(profileId: string): Promise<ContextNote[]> {
  return (await getDB()).getAllFromIndex('context_notes', 'by-profile', profileId);
}

export async function putContextNote(note: ContextNote): Promise<void> {
  await (await getDB()).put('context_notes', note);
}

export async function getAssets(profileId: string): Promise<Asset[]> {
  return (await getDB()).getAllFromIndex('assets', 'by-profile', profileId);
}

export async function putAsset(asset: Asset): Promise<void> {
  await (await getDB()).put('assets', asset);
}

export async function exportProfileBundle(profileId: string): Promise<ProfileExportBundle> {
  const profile = await getProfile(profileId);
  if (!profile) throw new Error('Profile not found');
  const [cards, signatures, samples, events, feedback, contextNotes, assets] = await Promise.all([
    getCards(profileId),
    getSignatures(profileId),
    getSamples(profileId),
    getEvents(profileId),
    getFeedback(profileId),
    getContextNotes(profileId),
    getAssets(profileId),
  ]);
  return {
    format: 'voxbloom-export-v1',
    exported_at: new Date().toISOString(),
    profile,
    cards,
    signatures,
    samples,
    events,
    feedback,
    context_notes: contextNotes,
    assets,
  };
}

export async function deleteProfile(profileId: string): Promise<void> {
  const db = await getDB();
  const stores = ['cards', 'signatures', 'samples', 'events', 'feedback', 'context_notes', 'assets', 'blobs'] as const;
  const keysByStore = await Promise.all(
    stores.map((store) => db.getAllKeysFromIndex(store, 'by-profile', profileId)),
  );
  const tx = db.transaction(['profiles', ...stores], 'readwrite');
  stores.forEach((store, i) => {
    for (const key of keysByStore[i]) void tx.objectStore(store).delete(key);
  });
  await tx.objectStore('profiles').delete(profileId);
  await tx.done;
  const settings = await getSettings();
  if (settings.active_profile_id === profileId) {
    const remaining = await getProfiles();
    await updateSettings({ active_profile_id: remaining[0]?.id ?? null });
  }
}

export async function purgeRawAudio(profileId: string): Promise<number> {
  const samples = await getSamples(profileId);
  const events = await getEvents(profileId);
  let count = 0;
  for (const s of samples) {
    if (s.audio_asset_id) {
      await deleteBlob(s.audio_asset_id);
      count++;
    }
    await putSample({ ...s, audio_asset_id: null, retention_status: 'features_only' });
  }
  for (const e of events) {
    if (e.audio_asset_id) {
      await deleteBlob(e.audio_asset_id);
      count++;
    }
    if (e.retention_status !== 'features_only') {
      await putEvent({ ...e, audio_asset_id: null, retention_status: 'features_only' });
    }
  }
  return count;
}

export async function applyRetention(profileId: string): Promise<number> {
  const profile = await getProfile(profileId);
  if (!profile) return 0;
  const { raw_audio_retention, retention_days } = profile.preferences_json;
  if (raw_audio_retention === 'keep_until_deleted') return 0;
  const cutoff = Date.now() - retention_days * 86400000;
  const db = await getDB();
  const samples = await getSamples(profileId);
  const events = await getEvents(profileId);
  let removed = 0;
  for (const s of samples) {
    const expired = raw_audio_retention === 'features_only' || Date.parse(s.recorded_at) < cutoff;
    if (expired && s.audio_asset_id) {
      await deleteBlob(s.audio_asset_id);
      await db.put('samples', { ...s, audio_asset_id: null, retention_status: 'features_only' });
      removed++;
    }
  }
  for (const e of events) {
    const expired = raw_audio_retention === 'features_only' || Date.parse(e.timestamp) < cutoff;
    if (expired && e.audio_asset_id) {
      await deleteBlob(e.audio_asset_id);
      await db.put('events', { ...e, audio_asset_id: null, retention_status: 'features_only' });
      removed++;
    }
  }
  return removed;
}
