import { describe, expect, it } from 'vitest';
import { analyzeQuality, extractFeatures } from './features';

const SR = 16000;

function tone(freq: number, durationMs: number, amp = 0.25): Float32Array {
  const len = Math.floor((durationMs / 1000) * SR);
  const pcm = new Float32Array(len);
  for (let i = 0; i < len; i++) pcm[i] = amp * Math.sin((2 * Math.PI * freq * i) / SR);
  return pcm;
}

describe('audio quality and features', () => {
  it('marks short and silent audio unusable', () => {
    expect(analyzeQuality(tone(440, 80), SR).quality_status).toBe('too_short');
    expect(analyzeQuality(new Float32Array(SR), SR).quality_status).toBe('silence');
  });

  it('marks clipped audio unusable', () => {
    const clipped = tone(440, 400, 1.0).map((v) => Math.max(0.99, Math.min(1, v)));
    expect(analyzeQuality(clipped, SR).quality_status).toBe('clipped');
  });

  it('extracts stable 64-dim normalized summary', () => {
    const f = extractFeatures(tone(330, 500), SR);
    expect(f.quality.quality_status).toBe('ok');
    expect(f.summary).toHaveLength(64);
    const norm = Math.sqrt(f.summary.reduce((s, v) => s + v * v, 0));
    expect(norm).toBeCloseTo(1, 5);
    expect(f.frames.length).toBeGreaterThan(10);
  });

  it('separates distinct acoustic patterns', () => {
    const a = extractFeatures(tone(240, 500), SR);
    const b = extractFeatures(tone(1400, 500), SR);
    expect(a.summary).not.toEqual(b.summary);
  });
});
