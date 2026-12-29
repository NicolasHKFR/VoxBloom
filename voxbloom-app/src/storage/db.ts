import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AppSettings,
  Asset,
  ChildProfile,
  CommunicationCard,
  ContextNote,
  InterpretationFeedback,
  VocalEvent,
  VocalSample,
  VocalSignature,
} from '../domain/types';

export interface EncryptedBlob {
  id: string;
  profile_id: string | null;
  mime_type: string;
  iv: string;
  ciphertext: ArrayBuffer;
  created_at: string;
  metadata: Record<string, unknown>;
}

interface VoxDB extends DBSchema {
  profiles: { key: string; value: ChildProfile };
  cards: { key: string; value: CommunicationCard; indexes: { 'by-profile': string } };
  signatures: { key: string; value: VocalSignature; indexes: { 'by-profile': string } };
  samples: { key: string; value: VocalSample; indexes: { 'by-profile': string; 'by-signature': string } };
  events: { key: string; value: VocalEvent; indexes: { 'by-profile': string } };
  feedback: { key: string; value: InterpretationFeedback; indexes: { 'by-profile': string; 'by-event': string } };
  context_notes: { key: string; value: ContextNote; indexes: { 'by-profile': string } };
  assets: { key: string; value: Asset; indexes: { 'by-profile': string } };
  blobs: { key: string; value: EncryptedBlob; indexes: { 'by-profile': string } };
  settings: { key: string; value: AppSettings }; // out-of-line key: 'singleton'
  meta: { key: string; value: { key: string; value: string } };
}

const DB_NAME = 'voxbloom-local-v1';
const DB_VERSION = 2;
let dbPromise: Promise<IDBPDatabase<VoxDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<VoxDB>> {
  if (!dbPromise) {
    dbPromise = openDB<VoxDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 2 && db.objectStoreNames.contains('settings')) {
          db.deleteObjectStore('settings');
        }
        if (oldVersion < 1) {
          db.createObjectStore('profiles', { keyPath: 'id' });
          const cards = db.createObjectStore('cards', { keyPath: 'id' });
          cards.createIndex('by-profile', 'profile_id');
          const signatures = db.createObjectStore('signatures', { keyPath: 'id' });
          signatures.createIndex('by-profile', 'profile_id');
          const samples = db.createObjectStore('samples', { keyPath: 'id' });
          samples.createIndex('by-profile', 'profile_id');
          samples.createIndex('by-signature', 'signature_id');
          const events = db.createObjectStore('events', { keyPath: 'id' });
          events.createIndex('by-profile', 'profile_id');
          const feedback = db.createObjectStore('feedback', { keyPath: 'id' });
          feedback.createIndex('by-profile', 'profile_id');
          feedback.createIndex('by-event', 'event_id');
          const contextNotes = db.createObjectStore('context_notes', { keyPath: 'id' });
          contextNotes.createIndex('by-profile', 'profile_id');
          const assets = db.createObjectStore('assets', { keyPath: 'id' });
          assets.createIndex('by-profile', 'profile_id');
          const blobs = db.createObjectStore('blobs', { keyPath: 'id' });
          blobs.createIndex('by-profile', 'profile_id');
          db.createObjectStore('meta', { keyPath: 'key' });
        }
        db.createObjectStore('settings');
      },
    });
  }
  return dbPromise;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
let cachedKey: CryptoKey | null = null;

async function getEncryptionKey(): Promise<CryptoKey> {
  if (cachedKey) return cachedKey;
  const db = await getDB();
  let meta = await db.get('meta', 'device-key');
  if (!meta) {
    const raw = crypto.getRandomValues(new Uint8Array(32));
    cachedKey = await crypto.subtle.importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt']);
    const exported = await crypto.subtle.exportKey('raw', cachedKey);
    meta = { key: 'device-key', value: btoa(String.fromCharCode(...new Uint8Array(exported))) };
    await db.put('meta', meta);
  } else {
    const raw = Uint8Array.from(atob(meta.value), (c) => c.charCodeAt(0));
    cachedKey = await crypto.subtle.importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt']);
  }
  return cachedKey;
}

export async function encryptBlob(
  data: ArrayBuffer | ArrayBufferView | Blob,
  metadata: Record<string, unknown> = {},
  profileId: string | null = null,
): Promise<string> {
  const id = crypto.randomUUID();
  const bytes = data instanceof Blob
    ? await data.arrayBuffer()
    : data instanceof ArrayBuffer
      ? data
      : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await getEncryptionKey();
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
  const db = await getDB();
  await db.put('blobs', {
    id,
    profile_id: profileId,
    mime_type: String(metadata.mime_type ?? 'audio/wav'),
    iv: btoa(String.fromCharCode(...iv)),
    ciphertext,
    created_at: new Date().toISOString(),
    metadata,
  });
  return id;
}

export async function decryptBlob(id: string): Promise<Blob | null> {
  const db = await getDB();
  const record = await db.get('blobs', id);
  if (!record) return null;
  const iv = Uint8Array.from(atob(record.iv), (c) => c.charCodeAt(0));
  const key = await getEncryptionKey();
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, record.ciphertext);
  return new Blob([plain], { type: record.mime_type });
}

export async function deleteBlob(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('blobs', id);
}

export async function hashPin(pin: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', encoder.encode(`voxbloom-pin:${pin}`));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyPin(pin: string, hash: string | null): Promise<boolean> {
  if (!hash) return true;
  return (await hashPin(pin)) === hash;
}

export { decoder, encoder };
