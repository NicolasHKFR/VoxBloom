import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyRetention,
  createProfile,
  deleteCard,
  deleteProfile,
  exportProfileBundle,
  getCards,
  getEvents,
  getProfiles,
  getSamples,
  purgeRawAudio,
  putEvent,
  putSample,
  updateProfile,
} from './repository';
import { encryptBlob } from './db';
import type { VocalEvent, VocalSample } from '../domain/types';

beforeEach(async () => {
  for (const p of await getProfiles()) await deleteProfile(p.id);
});

describe('local-first data rules', () => {
  it('creates a profile with essential autonomy cards', async () => {
    const profile = await createProfile('Ari');
    const cards = await getCards(profile.id);
    const labels = cards.filter((c) => c.essential).map((c) => c.label);
    expect(labels).toEqual(['NO', 'STOP', 'HELP', 'BREAK', 'SOMETHING ELSE']);
    expect(cards.length).toBeGreaterThan(20);
  });

  it('refuses deletion of essential cards', async () => {
    const profile = await createProfile('Ari');
    const essential = (await getCards(profile.id)).find((c) => c.label === 'NO')!;
    await expect(deleteCard(essential.id)).rejects.toThrow('Essential');
    expect((await getCards(profile.id)).some((c) => c.id === essential.id)).toBe(true);
  });

  it('stores features without raw audio by default and purges retained audio', async () => {
    const profile = await createProfile('Ari');
    const assetId = await encryptBlob(new Uint8Array([1, 2, 3]), { mime_type: 'audio/wav' }, profile.id);
    const sample: VocalSample = {
      id: 's1',
      profile_id: profile.id,
      signature_id: null,
      audio_asset_id: assetId,
      features: null,
      duration_ms: 500,
      sample_rate_hz: 16000,
      quality_metadata: {
        rms: 0.1, peak: 0.2, clipped_ratio: 0, voiced_ratio: 1, quality_status: 'ok',
      },
      recorded_at: new Date().toISOString(),
      retention_status: 'stored',
    };
    await putSample(sample);
    expect((await getSamples(profile.id))[0].audio_asset_id).toBe(assetId);
    expect(await purgeRawAudio(profile.id)).toBe(1);
    expect((await getSamples(profile.id))[0].audio_asset_id).toBeNull();
    expect((await getSamples(profile.id))[0].retention_status).toBe('features_only');
  });

  it('applies features-only retention setting automatically', async () => {
    const profile = await createProfile('Ari');
    const assetId = await encryptBlob(new Uint8Array([4, 5]), { mime_type: 'audio/wav' }, profile.id);
    await putEvent({
      id: 'e1',
      profile_id: profile.id,
      timestamp: new Date().toISOString(),
      duration_ms: 400,
      audio_asset_id: assetId,
      features: null,
      recognition_outcome: 'unknown',
      candidate_signature_ids: [],
      candidates: [],
      similarity_metadata: null,
      matcher_id: 'logmel32-prototype-v1',
      model_version: '1.0.0',
      reason_code: 'no_signatures',
      context_reference: null,
      quality_metadata: null,
      proposed_card_ids: [],
      retention_status: 'stored',
    } satisfies VocalEvent);
    expect(await applyRetention(profile.id)).toBe(1);
    expect((await getEvents(profile.id))[0].audio_asset_id).toBeNull();
  });

  it('exports then cascades deletion of all profile data', async () => {
    const profile = await createProfile('Ari');
    const bundle = await exportProfileBundle(profile.id);
    expect(bundle.format).toBe('voxbloom-export-v1');
    expect(bundle.cards.length).toBeGreaterThan(5);

    await updateProfile({ ...profile, preferences_json: { ...profile.preferences_json, raw_audio_retention: 'keep_until_deleted' } });
    await putSample({
      id: 's2', profile_id: profile.id, signature_id: null,
      audio_asset_id: await encryptBlob(new Uint8Array([9]), { mime_type: 'audio/wav' }, profile.id),
      features: null, duration_ms: 400, sample_rate_hz: 16000,
      quality_metadata: { rms: 0.1, peak: 0.2, clipped_ratio: 0, voiced_ratio: 1, quality_status: 'ok' },
      recorded_at: new Date().toISOString(), retention_status: 'stored',
    });
    await deleteProfile(profile.id);
    expect((await getProfiles()).some((p) => p.id === profile.id)).toBe(false);
    expect(await getCards(profile.id)).toHaveLength(0);
    expect(await getSamples(profile.id)).toHaveLength(0);
    expect(await getEvents(profile.id)).toHaveLength(0);
  });
});
