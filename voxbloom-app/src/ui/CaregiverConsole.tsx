import React, { useMemo, useState } from 'react';
import type { ChildProfile, CommunicationCard, ProfilePreferences, SignatureStatus, VocalSignature } from '../domain/types';
import type { ProfileSnapshot } from '../services/pipeline';

export type ConsoleSection = 'profile' | 'cards' | 'signatures' | 'record' | 'history' | 'privacy';

interface Props {
  section: ConsoleSection;
  onSection: (s: ConsoleSection) => void;
  profile: ChildProfile;
  profiles: ChildProfile[];
  snapshot: ProfileSnapshot;
  cardUrlById: Record<string, string>;
  onUpdateProfile: (profile: ChildProfile) => void;
  onSelectProfile: (id: string) => void;
  onCreateProfile: (name: string) => void;
  onDeleteProfile: (id: string) => void;
  onPutCard: (card: CommunicationCard) => void;
  onDeleteCard: (id: string) => void;
  onUploadImage: (cardId: string, file: File) => void;
  onPutSignature: (sig: VocalSignature) => void;
  onDeleteSignature: (id: string) => void;
  onRecordSample: (signatureId: string | null) => Promise<void>;
  onDeleteSample: (id: string) => void;
  onPlayAudio: (assetId: string) => Promise<void>;
  onFeedback: (input: {
    eventId: string;
    feedbackType: 'accepted' | 'rejected' | 'uncertain' | 'child_rejected';
    correctedCardId?: string | null;
    note?: string;
  }) => void;
  onContextNote: (activity: string, routine: string, environment: string) => void;
  onExportData: () => void;
  onExportDiagnostics: () => void;
  onPurgeAudio: () => void;
  onSetPin: (pin: string) => void;
  onLock: () => void;
}

const CATEGORIES: CommunicationCard['category'][] = [
  'autonomy', 'basic_needs', 'preferences', 'sensory', 'social', 'activities', 'people', 'places', 'help', 'custom',
];

const newCard = (profileId: string): CommunicationCard => ({
  id: crypto.randomUUID(),
  profile_id: profileId,
  category: 'custom',
  label: '',
  message_text: '',
  visual_asset_id: null,
  visual_emoji: '⭐',
  speech_text: '',
  recorded_voice_asset_id: null,
  pinned: false,
  essential: false,
  sort_order: 200,
  enabled: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
});

const newSignature = (profileId: string): VocalSignature => ({
  id: crypto.randomUUID(),
  profile_id: profileId,
  name: '',
  description: '',
  status: 'unreviewed',
  associated_card_ids: [],
  matching_configuration: { algorithm: 'logmel32-prototype-v1', version: '1.0.0' },
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
});

export const CaregiverConsole: React.FC<Props> = (props) => {
  const { profile, snapshot, cardUrlById } = props;
  const prefs = profile.preferences_json;
  const [newProfileName, setNewProfileName] = useState('');
  const [editingCard, setEditingCard] = useState<CommunicationCard | null>(null);
  const [editingSig, setEditingSig] = useState<VocalSignature | null>(null);
  const [recordSignatureId, setRecordSignatureId] = useState<string>('');
  const [busyRecording, setBusyRecording] = useState(false);
  const [activity, setActivity] = useState('');
  const [routine, setRoutine] = useState('');
  const [environment, setEnvironment] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const cardById = useMemo(() => Object.fromEntries(snapshot.cards.map((c) => [c.id, c])), [snapshot.cards]);
  const sigById = useMemo(() => Object.fromEntries(snapshot.signatures.map((s) => [s.id, s])), [snapshot.signatures]);
  const feedbackByEvent = useMemo(() => {
    const map: Record<string, typeof snapshot.feedback> = {};
    for (const fb of snapshot.feedback) (map[fb.event_id] ??= []).push(fb);
    return map;
  }, [snapshot.feedback]);

  const updatePrefs = (patch: Partial<ProfilePreferences>) => {
    props.onUpdateProfile({ ...profile, preferences_json: { ...prefs, ...patch } });
  };

  const sections: Array<{ id: ConsoleSection; label: string }> = [
    { id: 'profile', label: '1. Child profile & settings' },
    { id: 'cards', label: '2. Visual communication cards' },
    { id: 'signatures', label: '3. Vocal signature library' },
    { id: 'record', label: '4. Record a new vocal sample' },
    { id: 'history', label: '5. History & corrections' },
    { id: 'privacy', label: '6. Audio, privacy & retention' },
  ];

  return (
    <div className="console-grid">
      <nav className="console-nav" aria-label="Caregiver console sections">
        {sections.map((s) => (
          <button key={s.id} className={`nav-btn${props.section === s.id ? ' active' : ''}`} onClick={() => props.onSection(s.id)}>
            {s.label}
          </button>
        ))}
      </nav>

      <div className="panel">
        {props.section === 'profile' && (
          <>
            <h2>Child profile & settings</h2>
            <div className="form-row">
              <label>Display name
                <input type="text" value={profile.display_name} onChange={(e) => props.onUpdateProfile({ ...profile, display_name: e.target.value })} />
              </label>
              <label>Language / locale
                <input type="text" value={profile.language} onChange={(e) => props.onUpdateProfile({ ...profile, language: e.target.value })} />
              </label>
            </div>
            <div className="form-row">
              <label>Theme
                <select value={prefs.theme} onChange={(e) => updatePrefs({ theme: e.target.value as ProfilePreferences['theme'] })}>
                  <option value="calm">Calm</option>
                  <option value="bright">Bright</option>
                  <option value="warm">Warm</option>
                  <option value="high-contrast">High contrast</option>
                </select>
              </label>
              <label>Cards per row
                <input type="number" min={1} max={6} value={prefs.cards_per_row} onChange={(e) => updatePrefs({ cards_per_row: Math.max(1, Math.min(6, Number(e.target.value))) })} />
              </label>
              <label>Touch target (px)
                <input type="range" min={80} max={200} step={10} value={prefs.touch_target_px} onChange={(e) => updatePrefs({ touch_target_px: Number(e.target.value) })} />
              </label>
              <label>Card spacing (px)
                <input type="range" min={4} max={28} step={2} value={prefs.card_spacing_px} onChange={(e) => updatePrefs({ card_spacing_px: Number(e.target.value) })} />
              </label>
            </div>
            <div className="form-row">
              <label className="checkbox"><input type="checkbox" checked={prefs.show_text_labels} onChange={(e) => updatePrefs({ show_text_labels: e.target.checked })} /> Show text labels</label>
              <label className="checkbox"><input type="checkbox" checked={prefs.speech_enabled} onChange={(e) => updatePrefs({ speech_enabled: e.target.checked })} /> Speech output enabled</label>
              <label className="checkbox"><input type="checkbox" checked={prefs.audio_capture_enabled} onChange={(e) => updatePrefs({ audio_capture_enabled: e.target.checked })} /> Enable vocal listening</label>
              <label className="checkbox"><input type="checkbox" checked={prefs.context_enabled} onChange={(e) => updatePrefs({ context_enabled: e.target.checked })} /> Allow explicit context notes in matching</label>
              <label className="checkbox"><input type="checkbox" checked={prefs.partner_stt_enabled} onChange={(e) => updatePrefs({ partner_stt_enabled: e.target.checked })} /> Optional partner speech-to-text</label>
            </div>
            <h3>Recognition thresholds (diagnostics)</h3>
            <p className="muted small">Conservative defaults. Higher thresholds reduce false matches but increase unknowns.</p>
            <div className="form-row">
              <label>Known ≥
                <input type="number" min={0.5} max={1} step={0.01} value={prefs.recognition_known_threshold} onChange={(e) => updatePrefs({ recognition_known_threshold: Number(e.target.value) })} />
              </label>
              <label>Possible ≥
                <input type="number" min={0.4} max={1} step={0.01} value={prefs.recognition_possible_threshold} onChange={(e) => updatePrefs({ recognition_possible_threshold: Number(e.target.value) })} />
              </label>
              <label>Margin ≥
                <input type="number" min={0} max={0.5} step={0.01} value={prefs.recognition_margin} onChange={(e) => updatePrefs({ recognition_margin: Number(e.target.value) })} />
              </label>
            </div>
            <h3>Profiles on this device</h3>
            <div className="form-row">
              {props.profiles.map((p) => (
                <button key={p.id} className={`btn small${p.id === profile.id ? ' primary' : ''}`} onClick={() => props.onSelectProfile(p.id)}>
                  {p.display_name}
                </button>
              ))}
            </div>
            <div className="form-row">
              <label>New profile name<input type="text" value={newProfileName} onChange={(e) => setNewProfileName(e.target.value)} placeholder="Child's nickname" /></label>
              <button className="btn" disabled={!newProfileName.trim()} onClick={() => { props.onCreateProfile(newProfileName.trim()); setNewProfileName(''); }}>Create profile</button>
              {props.profiles.length > 1 && !confirmDelete && (
                <button className="btn danger small" onClick={() => setConfirmDelete(true)}>Delete this profile</button>
              )}
              {confirmDelete && (
                <span className="banner danger small" style={{ margin: 0 }}>
                  Deletes all cards, samples, events and audio for {profile.display_name}.
                  <button className="btn small" onClick={() => { props.onDeleteProfile(profile.id); setConfirmDelete(false); }}> Confirm delete</button>
                  <button className="btn small" onClick={() => setConfirmDelete(false)}> Cancel</button>
                </span>
              )}
            </div>
          </>
        )}

        {props.section === 'cards' && (
          <>
            <h2>Visual communication cards</h2>
            <p className="muted small">Essential NO / STOP / HELP / BREAK / SOMETHING ELSE cards stay available and cannot be removed.</p>
            <div className="form-row">
              <button className="btn primary" onClick={() => setEditingCard(newCard(profile.id))}>＋ Add card</button>
            </div>
            {editingCard && (
              <div className="banner accent">
                <h3>{snapshot.cards.some((c) => c.id === editingCard.id) ? 'Edit card' : 'New card'}</h3>
                <div className="form-row">
                  <label>Label<input type="text" value={editingCard.label} onChange={(e) => setEditingCard({ ...editingCard, label: e.target.value })} /></label>
                  <label>Display / message text<input type="text" value={editingCard.message_text} onChange={(e) => setEditingCard({ ...editingCard, message_text: e.target.value })} /></label>
                  <label>Speech text<input type="text" value={editingCard.speech_text} onChange={(e) => setEditingCard({ ...editingCard, speech_text: e.target.value })} /></label>
                  <label>Emoji<input type="text" value={editingCard.visual_emoji} onChange={(e) => setEditingCard({ ...editingCard, visual_emoji: e.target.value })} /></label>
                  <label>Category
                    <select value={editingCard.category} onChange={(e) => setEditingCard({ ...editingCard, category: e.target.value as CommunicationCard['category'] })}>
                      {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                </div>
                <div className="form-row">
                  <label className="checkbox"><input type="checkbox" checked={editingCard.pinned} onChange={(e) => setEditingCard({ ...editingCard, pinned: e.target.checked })} /> Pinned</label>
                  <label className="checkbox"><input type="checkbox" checked={editingCard.enabled} onChange={(e) => setEditingCard({ ...editingCard, enabled: e.target.checked })} /> Enabled</label>
                  <label>Personal photo / symbol
                    <input type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) props.onUploadImage(editingCard.id, f); }} />
                  </label>
                </div>
                <div className="form-row">
                  <button className="btn primary" disabled={!editingCard.label.trim()} onClick={() => { props.onPutCard(editingCard); setEditingCard(null); }}>Save card</button>
                  <button className="btn" onClick={() => setEditingCard(null)}>Cancel</button>
                </div>
              </div>
            )}
            <div className="table-wrap">
              <table>
                <thead><tr><th>Visual</th><th>Label</th><th>Category</th><th>Message / Speech</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {snapshot.cards.map((c) => (
                    <tr key={c.id}>
                      <td>{cardUrlById[c.id] ? <img src={cardUrlById[c.id]} alt="" width={44} /> : <span style={{ fontSize: '1.6rem' }}>{c.visual_emoji}</span>}</td>
                      <td><strong>{c.label}</strong></td>
                      <td>{c.category}</td>
                      <td>{c.message_text} {c.speech_text !== c.message_text && <span className="muted">/ {c.speech_text}</span>}</td>
                      <td>{c.essential && <span className="tag">essential</span>} {c.pinned && <span className="tag">pinned</span>} {!c.enabled && <span className="tag warn">disabled</span>}</td>
                      <td>
                        <button className="btn small" onClick={() => setEditingCard(c)}>Edit</button>{' '}
                        {!c.essential && <button className="btn small danger" onClick={() => props.onDeleteCard(c.id)}>Delete</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {props.section === 'signatures' && (
          <>
            <h2>Vocal signature library</h2>
            <p className="muted small">A signature is a child-specific acoustic pattern. Associated cards are hypotheses recorded from caregiver observation, not proof of intent.</p>
            <div className="form-row"><button className="btn primary" onClick={() => setEditingSig(newSignature(profile.id))}>＋ New signature</button></div>
            {editingSig && (
              <div className="banner accent">
                <h3>{snapshot.signatures.some((s) => s.id === editingSig.id) ? 'Edit signature' : 'New signature'}</h3>
                <div className="form-row">
                  <label>Name<input type="text" value={editingSig.name} onChange={(e) => setEditingSig({ ...editingSig, name: e.target.value })} /></label>
                  <label>Observation notes<input type="text" value={editingSig.description} onChange={(e) => setEditingSig({ ...editingSig, description: e.target.value })} /></label>
                  <label>Status
                    <select value={editingSig.status} onChange={(e) => setEditingSig({ ...editingSig, status: e.target.value as SignatureStatus })}>
                      {(['unreviewed', 'provisional', 'supported', 'ambiguous', 'archived'] as SignatureStatus[]).map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </label>
                </div>
                <p className="small"><strong>Possible meanings (caregiver hypotheses):</strong></p>
                <div className="form-row">
                  {snapshot.cards.filter((c) => c.enabled).map((c) => (
                    <label key={c.id} className="checkbox">
                      <input
                        type="checkbox"
                        checked={editingSig.associated_card_ids.includes(c.id)}
                        onChange={(e) => setEditingSig({
                          ...editingSig,
                          associated_card_ids: e.target.checked
                            ? [...editingSig.associated_card_ids, c.id]
                            : editingSig.associated_card_ids.filter((x) => x !== c.id),
                        })}
                      />
                      {c.visual_emoji} {c.label}
                    </label>
                  ))}
                </div>
                <div className="form-row">
                  <button className="btn primary" disabled={!editingSig.name.trim()} onClick={() => { props.onPutSignature(editingSig); setEditingSig(null); }}>Save signature</button>
                  <button className="btn" onClick={() => setEditingSig(null)}>Cancel</button>
                </div>
              </div>
            )}
            <div className="table-wrap">
              <table>
                <thead><tr><th>Signature</th><th>Status</th><th>Examples</th><th>Possible cards</th><th>Actions</th></tr></thead>
                <tbody>
                  {snapshot.signatures.map((s) => {
                    const count = snapshot.samples.filter((x) => x.signature_id === s.id).length;
                    return (
                      <tr key={s.id}>
                        <td><strong>{s.name}</strong><div className="muted small">{s.description}</div></td>
                        <td><span className={`tag${s.status === 'archived' ? ' warn' : ''}`}>{s.status}</span></td>
                        <td>{count}</td>
                        <td>{s.associated_card_ids.map((id) => cardById[id]?.label ?? '(deleted)').join(', ') || '—'}</td>
                        <td>
                          <button className="btn small" onClick={() => setEditingSig(s)}>Edit</button>{' '}
                          <button className="btn small" onClick={() => { props.onSection('record'); setRecordSignatureId(s.id); }}>Record sample</button>{' '}
                          <button className="btn small danger" onClick={() => props.onDeleteSignature(s.id)}>Delete</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {props.section === 'record' && (
          <>
            <h2>Record a new vocal sample</h2>
            <p className="muted small">Record only with guardian consent. Audio stays on this device. Features-only retention never stores raw audio.</p>
            <div className="form-row">
              <label>Assign to signature
                <select value={recordSignatureId} onChange={(e) => setRecordSignatureId(e.target.value)}>
                  <option value="">Unassigned sample</option>
                  {snapshot.signatures.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <button
                className="btn primary"
                disabled={busyRecording || !profile.consent}
                onClick={async () => {
                  setBusyRecording(true);
                  try { await props.onRecordSample(recordSignatureId || null); } finally { setBusyRecording(false); }
                }}
              >
                {busyRecording ? 'Listening… press again or stop' : '🎙 Record sample'}
              </button>
            </div>
            {!profile.consent && <div className="banner warn">Guardian consent required before recording or retaining child audio.</div>}
            <h3>Samples ({snapshot.samples.length})</h3>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Recorded</th><th>Signature</th><th>Duration</th><th>Quality</th><th>Audio</th><th>Actions</th></tr></thead>
                <tbody>
                  {snapshot.samples.map((s) => (
                    <tr key={s.id}>
                      <td className="small">{new Date(s.recorded_at).toLocaleString()}</td>
                      <td>{s.signature_id ? sigById[s.signature_id]?.name ?? '(deleted)' : 'Unassigned'}</td>
                      <td>{Math.round(s.duration_ms)} ms</td>
                      <td><span className={`tag${s.quality_metadata.quality_status !== 'ok' ? ' warn' : ''}`}>{s.quality_metadata.quality_status}</span></td>
                      <td>{s.audio_asset_id ? <button className="btn small" onClick={() => props.onPlayAudio(s.audio_asset_id!)}>▶ Play</button> : <span className="muted small">features only</span>}</td>
                      <td><button className="btn small danger" onClick={() => props.onDeleteSample(s.id)}>Delete</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {props.section === 'history' && (
          <>
            <h2>Recognition history & corrections</h2>
            <p className="muted small">Diagnostics shown here are for caregivers, never on the child's screen. Caregiver observation and child rejection are recorded separately.</p>
            {prefs.context_enabled && (
              <div className="banner">
                <h3>Explicit context note (optional)</h3>
                <div className="form-row">
                  <label>Activity<input type="text" value={activity} onChange={(e) => setActivity(e.target.value)} placeholder="e.g. playtime" /></label>
                  <label>Routine<input type="text" value={routine} onChange={(e) => setRoutine(e.target.value)} placeholder="e.g. morning" /></label>
                  <label>Environment<input type="text" value={environment} onChange={(e) => setEnvironment(e.target.value)} placeholder="e.g. classroom" /></label>
                  <button className="btn" disabled={!activity && !routine && !environment} onClick={() => { props.onContextNote(activity, routine, environment); setActivity(''); setRoutine(''); setEnvironment(''); }}>Save context</button>
                </div>
              </div>
            )}
            <div className="table-wrap">
              <table>
                <thead><tr><th>Time</th><th>Outcome</th><th>Top pattern(s)</th><th>Score / margin</th><th>Proposed</th><th>Feedback</th><th>Correction</th></tr></thead>
                <tbody>
                  {snapshot.events.slice(0, 100).map((e) => {
                    const fbList = feedbackByEvent[e.id] ?? [];
                    const latestFb = fbList[fbList.length - 1];
                    return (
                      <tr key={e.id}>
                        <td className="small">{new Date(e.timestamp).toLocaleString()}</td>
                        <td><span className={`tag${e.recognition_outcome === 'unknown' || e.recognition_outcome === 'unusable' ? ' warn' : ''}`}>{e.recognition_outcome}</span><div className="muted small">{e.reason_code}</div></td>
                        <td className="small">{e.candidates.slice(0, 3).map((c) => `${sigById[c.signature_id]?.name ?? c.signature_id}: ${c.similarity_value}`).join(', ') || '—'}</td>
                        <td className="small">{e.similarity_metadata ? `${e.similarity_metadata.best_score} / ${e.similarity_metadata.margin}` : '—'}</td>
                        <td className="small">{e.proposed_card_ids.map((id) => cardById[id]?.label).join(', ') || '—'}</td>
                        <td className="small">{fbList.map((f) => `${f.actor_role}: ${f.feedback_type}`).join(', ') || 'not reviewed'}</td>
                        <td>
                          {e.proposed_card_ids[0] && (
                            <select
                              defaultValue=""
                              onChange={(ev) => {
                                const val = ev.target.value;
                                if (val === 'accept') props.onFeedback({ eventId: e.id, feedbackType: 'accepted' });
                                else if (val === 'reject') props.onFeedback({ eventId: e.id, feedbackType: 'rejected' });
                                else if (val === 'uncertain') props.onFeedback({ eventId: e.id, feedbackType: 'uncertain' });
                                else if (val) props.onFeedback({ eventId: e.id, feedbackType: 'rejected', correctedCardId: val });
                                ev.target.value = '';
                              }}
                            >
                              <option value="">Record correction…</option>
                              <option value="accept">Caregiver accepts hypothesis</option>
                              <option value="reject">Caregiver rejects</option>
                              <option value="uncertain">Uncertain</option>
                              {snapshot.cards.filter((c) => c.enabled).map((c) => <option key={c.id} value={c.id}>Corrected: {c.label}</option>)}
                            </select>
                          )}
                          {latestFb?.note && <div className="muted small">{latestFb.note}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!snapshot.events.length && <p className="muted">No vocal events yet.</p>}
            </div>
          </>
        )}

        {props.section === 'privacy' && (
          <>
            <h2>Audio, privacy & retention</h2>
            <div className="banner">
              <strong>Local-first.</strong> All profiles, features, audio and images stay in this browser's local encrypted storage on this device. No cloud service, account, advertising tracker, or model training.
            </div>
            <div className="form-row">
              <label>Raw audio retention
                <select value={prefs.raw_audio_retention} onChange={(e) => updatePrefs({ raw_audio_retention: e.target.value as ProfilePreferences['raw_audio_retention'] })}>
                  <option value="features_only">Features only (recommended — no raw audio saved)</option>
                  <option value="session">Keep raw audio for {prefs.retention_days} days</option>
                  <option value="keep_until_deleted">Keep until manually deleted</option>
                </select>
              </label>
              <label>Retention days
                <input type="number" min={1} max={365} value={prefs.retention_days} onChange={(e) => updatePrefs({ retention_days: Number(e.target.value) })} />
              </label>
            </div>
            <div className="form-row">
              <button className="btn" onClick={props.onExportData}>⬇ Export profile data (JSON)</button>
              <button className="btn" onClick={props.onExportDiagnostics}>⬇ Export diagnostics (JSON)</button>
              <button className="btn danger" onClick={props.onPurgeAudio}>Delete all stored raw audio now</button>
            </div>
            <h3>Data inventory</h3>
            <ul>
              <li>Profiles: {props.profiles.length}</li>
              <li>Cards: {snapshot.cards.length}, Vocal signatures: {snapshot.signatures.length}</li>
              <li>Samples: {snapshot.samples.length}, Events: {snapshot.events.length}, Feedback: {snapshot.feedback.length}</li>
              <li>Stored raw audio files: {snapshot.samples.filter((s) => s.audio_asset_id).length + snapshot.events.filter((e) => e.audio_asset_id).length}</li>
            </ul>
            <h3>Caregiver access</h3>
            <p className="muted small">Optional PIN protects this caregiver console on a shared device. The child board remains available.</p>
            <div className="form-row">
              <label>Set / change PIN<input type="password" inputMode="numeric" value={pinInput} onChange={(e) => setPinInput(e.target.value)} placeholder="4+ digits" /></label>
              <button className="btn" disabled={pinInput.length < 4} onClick={() => { props.onSetPin(pinInput); setPinInput(''); }}>Save PIN</button>
              <button className="btn" onClick={props.onLock}>Lock console now</button>
            </div>
            <div className="banner warn small">
              Not an emergency, medical or diagnostic tool. Never use a displayed interpretation as the sole basis for medical, safety or safeguarding decisions. Before pilot deployment, complete jurisdiction-appropriate legal review, including Indonesia's Personal Data Protection Law (Law No. 27 of 2022) if deployed in Indonesia.
            </div>
          </>
        )}
      </div>
    </div>
  );
};
