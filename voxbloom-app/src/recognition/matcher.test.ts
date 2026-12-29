import { describe, expect, it } from 'vitest';
import { extractFeatures, MATCHER_ID, MATCHER_VERSION } from '../audio/features';
import type { AudioFeatures, VocalSignature } from '../domain/types';
import { DEFAULT_THRESHOLDS, matchEvent, similarity, type SignaturePrototype } from './matcher';

const SR = 16000;

function tone(freq: number, durationMs: number, amp = 0.25): Float32Array {
  const len = Math.floor((durationMs / 1000) * SR);
  const pcm = new Float32Array(len);
  for (let i = 0; i < len; i++) pcm[i] = amp * Math.sin((2 * Math.PI * freq * i) / SR);
  return pcm;
}

function signature(id: string, name: string, status: VocalSignature['status'] = 'provisional'): VocalSignature {
  return {
    id,
    profile_id: 'child-1',
    name,
    description: '',
    status,
    associated_card_ids: [],
    matching_configuration: { algorithm: 'logmel32-prototype-v1', version: '1.0.0' },
    created_at: '',
    updated_at: '',
  };
}

describe('personalized matcher', () => {
  const sampleA: AudioFeatures = extractFeatures(tone(300, 600), SR);
  const sampleB: AudioFeatures = extractFeatures(tone(1300, 600), SR);
  const prototypes: SignaturePrototype[] = [
    { signature: signature('sig-a', 'Hum'), samples: [sampleA] },
    { signature: signature('sig-b', 'Squeal'), samples: [sampleB] },
  ];

  it('returns no_signatures when library empty', () => {
    const res = matchEvent('e1', sampleA, []);
    expect(res.outcome).toBe('unknown');
    expect(res.reason_code).toBe('no_signatures');
    expect(res.candidates).toHaveLength(0);
  });

  it('returns unusable for poor audio', () => {
    const bad = extractFeatures(new Float32Array(SR), SR);
    const res = matchEvent('e2', bad, prototypes);
    expect(res.outcome).toBe('unusable');
    expect(res.reason_code).toBe('silence');
  });

  it('matches the child-specific prototype with high similarity', () => {
    const res = matchEvent('e3', extractFeatures(tone(300, 600), SR), prototypes);
    expect(res.outcome).toBe('known');
    expect(res.candidates[0].signature_id).toBe('sig-a');
    expect(res.matcher_id).toBe(MATCHER_ID);
    expect(res.matcher_version).toBe(MATCHER_VERSION);
  });

  it('rejects an unrelated sound as unknown', () => {
    const unrelated = extractFeatures(tone(3000, 600), SR);
    expect(similarity(unrelated, sampleA)).toBeLessThan(DEFAULT_THRESHOLDS.possible);
    const res = matchEvent('e4', unrelated, prototypes);
    expect(res.outcome).toBe('unknown');
    expect(res.reason_code).toBe('below_threshold');
  });

  it('archived signatures are excluded', () => {
    const archived = [{ ...prototypes[0], signature: signature('sig-a', 'Hum', 'archived') }];
    const res = matchEvent('e5', sampleA, archived);
    expect(res.outcome).toBe('unknown');
    expect(res.reason_code).toBe('no_usable_prototypes');
  });
});
