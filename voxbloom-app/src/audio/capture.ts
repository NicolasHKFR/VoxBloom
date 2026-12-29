import type { QualityMetadata } from '../domain/types';
import { analyzeQuality } from './features';

export interface CaptureOptions {
  sampleRate?: number;
  maxDurationMs?: number;
  silenceTimeoutMs?: number;
  onLevel?: (level: number) => void;
  onStateChange?: (state: 'idle' | 'listening' | 'recording') => void;
  onComplete?: (clip: CapturedClip | null) => void;
}

export interface CaptureHandle {
  stop: () => void;
  cancel: () => void;
  state: 'idle' | 'listening' | 'recording';
}

export interface CapturedClip {
  pcm: Float32Array;
  sampleRate: number;
  durationMs: number;
  quality: QualityMetadata;
  manual: boolean;
}

const START_THRESHOLD = 0.012;
const END_THRESHOLD = 0.004;

export async function checkMicrophonePermission(): Promise<PermissionState | 'unsupported'> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) return 'unsupported';
  try {
    const result = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    return result.state;
  } catch {
    return 'unsupported';
  }
}

function rmsOf(buffer: Float32Array, from: number, to: number): number {
  let sum = 0;
  const count = to - from;
  for (let i = from; i < to; i++) sum += buffer[i] * buffer[i];
  return count ? Math.sqrt(sum / count) : 0;
}

export async function startAudioCapture(options: CaptureOptions = {}): Promise<CaptureHandle> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone capture is not supported in this browser.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
    },
  });
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  const source = ctx.createMediaStreamSource(stream);
  const processor = ctx.createScriptProcessor(1024, 1, 1);
  const sink = ctx.createGain();
  sink.gain.value = 0;
  source.connect(processor);
  processor.connect(sink);
  sink.connect(ctx.destination);

  const maxDurationMs = options.maxDurationMs ?? 6000;
  const silenceTimeoutMs = options.silenceTimeoutMs ?? 700;
  let state: 'idle' | 'listening' | 'recording' = 'listening';
  let chunks: Float32Array[] = [];
  let lastVoiceAt = performance.now();
  let startedAt = performance.now();
  let stopped = false;
  const sampleRate = ctx.sampleRate;
  options.onStateChange?.('listening');

  const finish = (manual: boolean) => {
    if (stopped) return;
    stopped = true;
    state = 'idle';
    processor.disconnect();
    source.disconnect();
    sink.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();
    options.onStateChange?.('idle');
    const total = chunks.reduce((s, c) => s + c.length, 0);
    if (!total) {
      options.onComplete?.(null);
      return;
    }
    const pcm = new Float32Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      pcm.set(chunk, offset);
      offset += chunk.length;
    }
    chunks = [];
    const durationMs = (pcm.length / sampleRate) * 1000;
    options.onComplete?.({
      pcm,
      sampleRate,
      durationMs,
      quality: analyzeQuality(pcm, sampleRate),
      manual,
    });
  };

  processor.onaudioprocess = (event) => {
    if (stopped) return;
    const input = event.inputBuffer.getChannelData(0);
    const copy = new Float32Array(input.length);
    copy.set(input);
    const level = rmsOf(copy, 0, copy.length);
    options.onLevel?.(Math.min(1, level * 20));
    const now = performance.now();
    if (state === 'listening') {
      if (level >= START_THRESHOLD) {
        state = 'recording';
        lastVoiceAt = now;
        startedAt = now;
        chunks = [copy];
        options.onStateChange?.('recording');
      }
    } else if (state === 'recording') {
      chunks.push(copy);
      if (level >= END_THRESHOLD) lastVoiceAt = now;
      const elapsed = now - startedAt;
      if (now - lastVoiceAt > silenceTimeoutMs || elapsed > maxDurationMs) {
        finish(false);
      }
    }
  };

  const handle: CaptureHandle = {
    get state() {
      return state;
    },
    stop: () => finish(true),
    cancel: () => {
      chunks = [];
      finish(true);
    },
  };
  return handle;
}

export function pcmToWavBlob(pcm: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcm.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcm.length * 2, true);
  let offset = 44;
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export async function wavBlobToPcm(blob: Blob): Promise<{ pcm: Float32Array; sampleRate: number }> {
  const buffer = await blob.arrayBuffer();
  const view = new DataView(buffer);
  let offset = 12;
  let sampleRate = 16000;
  let dataOffset = 44;
  let dataLength = Math.max(0, buffer.byteLength - 44);
  while (offset + 8 <= buffer.byteLength) {
    const chunkId = String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkId === 'fmt ') sampleRate = view.getUint32(offset + 12, true);
    if (chunkId === 'data') {
      dataOffset = offset + 8;
      dataLength = chunkSize;
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  const frames = Math.floor(dataLength / 2);
  const pcm = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    pcm[i] = view.getInt16(dataOffset + i * 2, true) / 32768;
  }
  return { pcm, sampleRate };
}
