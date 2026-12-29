import type { AudioFeatures, QualityMetadata } from '../domain/types';

export const EXTRACTOR_ID = 'logmel32-v1' as const;
export const EXTRACTOR_VERSION = '1.0.0';
export const MATCHER_ID = 'logmel32-prototype-v1' as const;
export const MATCHER_VERSION = '1.0.0';

const FFT_SIZE = 512;
const FRAME_SIZE = 512;
const HOP_SIZE = 160; // 10ms @ 16kHz
const MEL_BANDS = 32;
const MIN_DURATION_MS = 180;
const MAX_RMS = 0.004;
const CLIP_THRESHOLD = 0.98;

function hzToMel(hz: number): number {
  return 2595 * Math.log10(1 + hz / 700);
}

function melToHz(mel: number): number {
  return 700 * (10 ** (mel / 2595) - 1);
}

function buildMelFilterbank(sampleRate: number): number[][] {
  const minMel = hzToMel(60);
  const maxMel = hzToMel(Math.min(sampleRate / 2, 8000));
  const bins = FFT_SIZE / 2 + 1;
  const points: number[] = [];
  for (let i = 0; i <= MEL_BANDS + 1; i++) {
    const hz = melToHz(minMel + ((maxMel - minMel) * i) / (MEL_BANDS + 1));
    points.push(Math.min(bins - 1, Math.max(0, Math.floor((bins * hz) / (sampleRate / 2)))));
  }
  const filters: number[][] = [];
  for (let m = 1; m <= MEL_BANDS; m++) {
    const filter = new Array<number>(bins).fill(0);
    const left = points[m - 1];
    const center = points[m];
    const right = points[m + 1];
    for (let k = left; k < center; k++) {
      if (center > left) filter[k] = (k - left) / (center - left);
    }
    for (let k = center; k < right; k++) {
      if (right > center) filter[k] = (right - k) / (right - center);
    }
    filters.push(filter);
  }
  return filters;
}

// In-place radix-2 FFT (real input, complex output arrays)
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let j = 0; j < len / 2; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + len / 2] * curRe - im[i + j + len / 2] * curIm;
        const vIm = re[i + j + len / 2] * curIm + im[i + j + len / 2] * curRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + len / 2] = uRe - vRe;
        im[i + j + len / 2] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

export function analyzeQuality(pcm: Float32Array, sampleRate: number): QualityMetadata {
  const durationMs = (pcm.length / sampleRate) * 1000;
  let sumSq = 0;
  let peak = 0;
  let clipped = 0;
  let frameEnergyAboveNoise = 0;
  let frames = 0;
  const block = Math.max(1, Math.floor(sampleRate * 0.02));
  for (let i = 0; i < pcm.length; i++) {
    const s = Number.isFinite(pcm[i]) ? pcm[i] : 0;
    sumSq += s * s;
    const abs = Math.abs(s);
    if (abs > peak) peak = abs;
    if (abs >= CLIP_THRESHOLD) clipped++;
  }
  for (let i = 0; i + block <= pcm.length; i += block) {
    let bs = 0;
    for (let j = 0; j < block; j++) bs += pcm[i + j] * pcm[i + j];
    if (Math.sqrt(bs / block) > 0.002) frameEnergyAboveNoise++;
    frames++;
  }
  const rms = pcm.length ? Math.sqrt(sumSq / pcm.length) : 0;
  const clippedRatio = pcm.length ? clipped / pcm.length : 0;
  const voicedRatio = frames ? frameEnergyAboveNoise / frames : 0;
  let quality_status: QualityMetadata['quality_status'] = 'ok';
  let reason_code: string | undefined;
  if (durationMs < MIN_DURATION_MS) {
    quality_status = 'too_short';
    reason_code = 'too_short';
  } else if (clippedRatio > 0.05) {
    quality_status = 'clipped';
    reason_code = 'poor_audio_clipped';
  } else if (rms < 0.0005) {
    quality_status = 'silence';
    reason_code = 'silence';
  } else if (rms < MAX_RMS || voicedRatio < 0.15) {
    quality_status = 'too_quiet';
    reason_code = 'poor_audio_low_level';
  }
  return { rms, peak, clipped_ratio: clippedRatio, voiced_ratio: voicedRatio, quality_status, reason_code };
}

export function extractFeatures(pcm: Float32Array, sampleRate: number): AudioFeatures {
  const quality = analyzeQuality(pcm, sampleRate);
  const durationMs = (pcm.length / sampleRate) * 1000;
  const filterbank = buildMelFilterbank(sampleRate);
  const window = new Float64Array(FRAME_SIZE);
  for (let i = 0; i < FRAME_SIZE; i++) {
    window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FRAME_SIZE - 1)));
  }
  const preEmphasized = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) {
    preEmphasized[i] = i === 0 ? pcm[i] : pcm[i] - 0.97 * pcm[i - 1];
  }
  const frames: number[][] = [];
  for (let start = 0; start + FRAME_SIZE <= preEmphasized.length; start += HOP_SIZE) {
    const re = new Float64Array(FFT_SIZE);
    const im = new Float64Array(FFT_SIZE);
    for (let i = 0; i < FRAME_SIZE; i++) {
      re[i] = preEmphasized[start + i] * window[i];
    }
    fft(re, im);
    const frame = new Array<number>(MEL_BANDS).fill(0);
    for (let m = 0; m < MEL_BANDS; m++) {
      let energy = 0;
      const filter = filterbank[m];
      for (let k = 0; k < filter.length; k++) {
        energy += filter[k] * (re[k] * re[k] + im[k] * im[k]);
      }
      frame[m] = Math.log10(Math.max(energy, 1e-10));
    }
    frames.push(frame);
  }
  if (frames.length === 0) {
    const empty = new Array<number>(MEL_BANDS).fill(0);
    return {
      extractor_id: EXTRACTOR_ID,
      extractor_version: EXTRACTOR_VERSION,
      sample_rate_hz: sampleRate,
      duration_ms: durationMs,
      summary: [...empty, ...empty],
      frames: [empty],
      quality,
    };
  }
  const mean = new Array<number>(MEL_BANDS).fill(0);
  const std = new Array<number>(MEL_BANDS).fill(0);
  for (const frame of frames) {
    for (let m = 0; m < MEL_BANDS; m++) mean[m] += frame[m];
  }
  for (let m = 0; m < MEL_BANDS; m++) mean[m] /= frames.length;
  for (const frame of frames) {
    for (let m = 0; m < MEL_BANDS; m++) std[m] += (frame[m] - mean[m]) ** 2;
  }
  for (let m = 0; m < MEL_BANDS; m++) std[m] = Math.sqrt(std[m] / frames.length);
  // Remove overall level bias so loudness/distance changes do not dominate matching.
  const meanAverage = mean.reduce((s, v) => s + v, 0) / MEL_BANDS;
  const centeredMean = mean.map((v) => v - meanAverage);
  const meanNorm = Math.sqrt(centeredMean.reduce((s, v) => s + v * v, 0)) || 1;
  const stdNorm = Math.sqrt(std.reduce((s, v) => s + v * v, 0)) || 1;
  const summary = [
    ...centeredMean.map((v) => (v / meanNorm) / Math.SQRT2),
    ...std.map((v) => (v / stdNorm) / Math.SQRT2),
  ];
  const normalizedFrames = frames.map((frame) => {
    const avg = frame.reduce((s, v) => s + v, 0) / MEL_BANDS;
    const dev = frame.map((v) => v - avg);
    const norm = Math.sqrt(dev.reduce((s, v) => s + v * v, 0)) || 1;
    return dev.map((v) => v / norm);
  });
  return {
    extractor_id: EXTRACTOR_ID,
    extractor_version: EXTRACTOR_VERSION,
    sample_rate_hz: sampleRate,
    duration_ms: durationMs,
    summary,
    frames: normalizedFrames,
    quality,
  };
}
