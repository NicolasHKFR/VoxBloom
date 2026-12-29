import { useCallback, useEffect, useRef, useState } from 'react';
import { startAudioCapture, type CaptureHandle, type CapturedClip } from './audio/capture';
import { createMessage } from './domain/resolver';
import type { ChildProfile, CommunicationCard, CommunicationMessage, VocalEvent } from './domain/types';
import { analyzeVocalEvent, exportEventsJSON, loadSnapshot, recordFeedback, saveVocalSample, type ProfileSnapshot } from './services/pipeline';
import { decryptBlob, encryptBlob, hashPin, verifyPin } from './storage/db';
import {
  createProfile, deleteCard, deleteProfile, deleteSample, deleteSignature, exportProfileBundle,
  getProfile, getProfiles, getSettings, purgeRawAudio, putAsset, putCard, putContextNote,
  putSignature, updateProfile, updateSettings,
} from './storage/repository';
import { CaregiverConsole, type ConsoleSection } from './ui/CaregiverConsole';
import { ChildBoard } from './ui/ChildBoard';
import { ConsentGate } from './ui/ConsentGate';
import { PartnerView } from './ui/PartnerView';
import { VocalEventScreen } from './ui/VocalEventScreen';

type View = 'child' | 'vocal' | 'partner' | 'caregiver';

const emptySnapshot: ProfileSnapshot = {
  profiles: [], cards: [], signatures: [], samples: [], events: [], feedback: [], contextNotes: [],
};

function downloadFile(name: string, content: string, mime: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App() {
  const [view, setView] = useState<View>('child');
  const [section, setSection] = useState<ConsoleSection>('profile');
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof getSettings>> | null>(null);
  const [profiles, setProfiles] = useState<ChildProfile[]>([]);
  const [activeProfile, setActiveProfile] = useState<ChildProfile | null>(null);
  const [snapshot, setSnapshot] = useState<ProfileSnapshot>(emptySnapshot);
  const [message, setMessage] = useState<CommunicationMessage | null>(null);
  const [lastEvent, setLastEvent] = useState<VocalEvent | null>(null);
  const [listening, setListening] = useState(false);
  const [level, setLevel] = useState(0);
  const [consentOpen, setConsentOpen] = useState(false);
  const [caregiverUnlocked, setCaregiverUnlocked] = useState(false);
  const [pinPrompt, setPinPrompt] = useState(false);
  const [pinAttempt, setPinAttempt] = useState('');
  const [pinError, setPinError] = useState('');
  const [notice, setNotice] = useState('');
  const [cardUrlById, setCardUrlById] = useState<Record<string, string>>({});
  const captureRef = useRef<CaptureHandle | null>(null);
  const objectUrlsRef = useRef<string[]>([]);

  const reload = useCallback(async (profileId?: string | null) => {
    const s = await getSettings();
    const allProfiles = await getProfiles();
    setSettings(s);
    setProfiles(allProfiles);
    const targetId = profileId ?? s.active_profile_id ?? allProfiles[0]?.id ?? null;
    const profile = targetId ? await getProfile(targetId) : undefined;
    setActiveProfile(profile ?? null);
    setSnapshot(profile ? await loadSnapshot(profile.id) : emptySnapshot);
    return profile ?? null;
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => reload());
    if ('serviceWorker' in navigator && import.meta.env.PROD) {
      void navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    return () => {
      objectUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [reload]);

  useEffect(() => {
    let cancelled = false;
    objectUrlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    objectUrlsRef.current = [];
    (async () => {
      const map: Record<string, string> = {};
      for (const card of snapshot.cards) {
        if (!card.visual_asset_id) continue;
        const blob = await decryptBlob(card.visual_asset_id).catch(() => null);
        if (!blob) continue;
        const url = URL.createObjectURL(blob);
        objectUrlsRef.current.push(url);
        map[card.id] = url;
      }
      if (!cancelled) setCardUrlById(map);
    })();
    return () => { cancelled = true; };
  }, [snapshot.cards]);

  const showNotice = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice((cur) => (cur === text ? '' : cur)), 5000);
  };

  const prefs = activeProfile?.preferences_json;

  const handleConsent = async (guardianName: string, pin: string) => {
    const pinHash = pin.length >= 4 ? await hashPin(pin) : null;
    await updateSettings({
      consent_acknowledged_at: new Date().toISOString(),
      guardian_pin_hash: pinHash,
      data_inventory_acknowledged: true,
    });
    setCaregiverUnlocked(true);
    const profile = profiles[0] ?? (await createProfile('My child'));
    await updateProfile({
      ...profile,
      consent: {
        guardian_name: guardianName,
        acknowledged_at: new Date().toISOString(),
        acknowledged_audio_collection: true,
        acknowledged_local_only: true,
      },
    });
    await reload(profile.id);
    setConsentOpen(false);
    showNotice('Consent recorded locally. Microphone permission is requested only when you start recording or listening.');
    if (pinHash) setView('caregiver');
  };

  const handleVisualOnly = async () => {
    await updateSettings({ consent_acknowledged_at: new Date().toISOString(), data_inventory_acknowledged: true });
    const profile = profiles[0] ?? (await createProfile('My child'));
    await reload(profile.id);
    setConsentOpen(false);
    showNotice('Visual board only. No audio will be collected or retained.');
  };

  const requireConsent = () => {
    if (!activeProfile?.consent) {
      showNotice('Guardian consent for audio is required first.');
      setConsentOpen(true);
      return false;
    }
    return true;
  };

  const startCaptureSession = async (mode: 'auto' | 'manual', signatureId: string | null = null) => {
    if (!activeProfile || !requireConsent()) return;
    if (captureRef.current || listening) return;
    let clip: CapturedClip | null = null;
    try {
      clip = await new Promise<CapturedClip | null>((resolve, reject) => {
        void startAudioCapture({
          onLevel: setLevel,
          onStateChange: (state) => setListening(state !== 'idle'),
          onComplete: (result) => resolve(result),
        }).then((handle) => {
          captureRef.current = handle;
          setListening(true);
        }).catch(reject);
      });
      captureRef.current = null;
      setListening(false);
      setLevel(0);
      if (!clip) return;
      if (mode === 'manual') {
        await saveVocalSample({
          profileId: activeProfile.id,
          signatureId,
          pcm: clip.pcm,
          sampleRate: clip.sampleRate,
          durationMs: clip.durationMs,
          quality: clip.quality,
          keepAudio: activeProfile.preferences_json.raw_audio_retention !== 'features_only',
        });
        await reload(activeProfile.id);
        showNotice('Vocal sample saved locally.');
      } else {
        const currentPrefs = activeProfile.preferences_json;
        const { event, message: generated } = await analyzeVocalEvent(activeProfile.id, clip.pcm, clip.sampleRate, {
          keepAudio: currentPrefs.raw_audio_retention !== 'features_only',
          thresholds: {
            known: currentPrefs.recognition_known_threshold,
            possible: currentPrefs.recognition_possible_threshold,
            margin: currentPrefs.recognition_margin,
          },
        });
        setLastEvent(event);
        setMessage(generated);
        setView('vocal');
        await reload(activeProfile.id);
      }
    } catch (err) {
      captureRef.current = null;
      setListening(false);
      setLevel(0);
      showNotice(err instanceof Error ? err.message : 'Microphone unavailable or permission denied.');
    }
  };

  const stopListening = () => {
    captureRef.current?.cancel();
    captureRef.current = null;
    setListening(false);
    setLevel(0);
  };

  const selectCard = (card: CommunicationCard) => {
    if (!activeProfile) return;
    const msg = createMessage(card, {
      speechEnabled: activeProfile.preferences_json.speech_enabled,
      interpretationStatus: 'selected',
    });
    setMessage(msg);
    if (msg.speech_text && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(msg.speech_text));
    }
  };

  const rejectSuggestion = async () => {
    if (lastEvent && activeProfile) {
      await recordFeedback({
        eventId: lastEvent.id,
        profileId: activeProfile.id,
        actorRole: 'child',
        feedbackType: 'child_rejected',
        proposedCardId: lastEvent.proposed_card_ids[0] ?? null,
      });
      await reload(activeProfile.id);
    }
    setMessage(null);
    setLastEvent(null);
    setView('child');
    showNotice('Suggestion rejected. Pick any card, or SOMETHING ELSE.');
  };

  const handleUpdateProfile = async (profile: ChildProfile) => {
    await updateProfile(profile);
    await reload(profile.id);
  };

  const handleSelectProfile = async (id: string) => {
    await updateSettings({ active_profile_id: id });
    setMessage(null);
    setLastEvent(null);
    await reload(id);
  };

  const handleCreateProfile = async (name: string) => {
    const created = await createProfile(name);
    await handleSelectProfile(created.id);
  };

  const handleDeleteProfile = async (id: string) => {
    await deleteProfile(id);
    setCaregiverUnlocked(false);
    await reload();
  };

  const handleUploadImage = async (cardId: string, file: File) => {
    if (!activeProfile) return;
    const assetId = await encryptBlob(file, { mime_type: file.type, kind: 'card_visual' }, activeProfile.id);
    await putAsset({
      id: assetId,
      profile_id: activeProfile.id,
      asset_type: file.type.startsWith('image/') ? 'photo' : 'pictogram',
      local_path: assetId,
      mime_type: file.type,
      metadata: { filename: file.name },
      created_at: new Date().toISOString(),
    });
    const card = snapshot.cards.find((c) => c.id === cardId);
    if (card) await putCard({ ...card, visual_asset_id: assetId });
    await reload(activeProfile.id);
  };

  const handlePlayAudio = async (assetId: string) => {
    const blob = await decryptBlob(assetId);
    if (!blob) return showNotice('Audio asset no longer stored.');
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.onended = () => URL.revokeObjectURL(url);
    await audio.play();
  };

  const openCaregiver = () => {
    if (settings?.guardian_pin_hash && !caregiverUnlocked) setPinPrompt(true);
    else setView('caregiver');
  };

  const verify = async () => {
    const ok = await verifyPin(pinAttempt, settings?.guardian_pin_hash ?? null);
    if (!ok) {
      setPinError('Incorrect PIN.');
      return;
    }
    setPinError('');
    setPinAttempt('');
    setPinPrompt(false);
    setCaregiverUnlocked(true);
    setView('caregiver');
  };

  const prefsSafe = prefs ?? {
    cards_per_row: 3, touch_target_px: 120, card_spacing_px: 12, show_text_labels: true,
    speech_enabled: true, audio_capture_enabled: false,
  };

  return (
    <div className={`app-shell theme-${prefs?.theme ?? 'calm'}`}>
      <header className="topbar">
        <div className="brand">VOXBLOOM<small>Communication support · local-first</small></div>
        <span className="status-pill">● Offline-ready</span>
        {listening && <span className="status-pill live">● Listening</span>}
        <div className="spacer" />
        <button className={`nav-btn${view === 'child' ? ' active' : ''}`} onClick={() => setView('child')}>Child board</button>
        <button className={`nav-btn${view === 'vocal' ? ' active' : ''}`} onClick={() => setView('vocal')}>Vocal event</button>
        <button className={`nav-btn${view === 'partner' ? ' active' : ''}`} onClick={() => setView('partner')}>Partner → child</button>
        <button className={`nav-btn${view === 'caregiver' ? ' active' : ''}`} onClick={openCaregiver}>Caregiver</button>
        {activeProfile && <span className="muted small">{activeProfile.display_name}</span>}
      </header>

      <main className="content">
        {notice && <div className="banner accent" role="status">{notice}</div>}
        {!activeProfile ? (
          <div className="banner"><h2>No child profile yet</h2><p>Create a local profile and start using the visual board.</p><button className="btn primary" onClick={() => setConsentOpen(true)}>Get started</button></div>
        ) : (
          <>
            {view === 'child' && (
              <ChildBoard
                cards={snapshot.cards}
                activeProfileName={activeProfile.display_name}
                message={message}
                onSelect={selectCard}
                onReject={rejectSuggestion}
                onClearMessage={() => { setMessage(null); setLastEvent(null); }}
                onGoToVocal={() => setView('vocal')}
                onStopListening={stopListening}
                listening={listening}
                speechEnabled={prefs?.speech_enabled ?? true}
                cardUrlById={cardUrlById}
                prefs={prefsSafe}
              />
            )}
            {view === 'vocal' && (
              <VocalEventScreen
                event={lastEvent}
                message={message}
                signatures={snapshot.signatures}
                cards={snapshot.cards}
                listening={listening}
                level={level}
                onStartListening={() => startCaptureSession('auto')}
                onStopListening={stopListening}
                onRecordSample={() => { setSection('record'); openCaregiver(); }}
                onChooseCard={selectCard}
                onReject={rejectSuggestion}
                onClear={() => { setMessage(null); setLastEvent(null); }}
                speechEnabled={prefs?.speech_enabled ?? true}
                cardUrlById={cardUrlById}
              />
            )}
            {view === 'partner' && (
              <PartnerView
                cards={snapshot.cards}
                prefs={prefsSafe as ChildProfile['preferences_json']}
                cardUrlById={cardUrlById}
                onPresent={setMessage}
              />
            )}
            {view === 'caregiver' && (
              <CaregiverConsole
                section={section}
                onSection={setSection}
                profile={activeProfile}
                profiles={profiles}
                snapshot={snapshot}
                cardUrlById={cardUrlById}
                onUpdateProfile={handleUpdateProfile}
                onSelectProfile={handleSelectProfile}
                onCreateProfile={handleCreateProfile}
                onDeleteProfile={handleDeleteProfile}
                onPutCard={async (card) => { await putCard(card); await reload(activeProfile.id); }}
                onDeleteCard={async (id) => { await deleteCard(id); await reload(activeProfile.id); }}
                onUploadImage={handleUploadImage}
                onPutSignature={async (sig) => { await putSignature(sig); await reload(activeProfile.id); }}
                onDeleteSignature={async (id) => { await deleteSignature(id); await reload(activeProfile.id); }}
                onRecordSample={async (signatureId) => { await startCaptureSession('manual', signatureId); }}
                onDeleteSample={async (id) => { await deleteSample(id); await reload(activeProfile.id); }}
                onPlayAudio={handlePlayAudio}
                onFeedback={async (input) => {
                  const event = snapshot.events.find((e) => e.id === input.eventId);
                  await recordFeedback({
                    eventId: input.eventId,
                    profileId: activeProfile.id,
                    actorRole: 'caregiver',
                    feedbackType: input.feedbackType,
                    proposedCardId: event?.proposed_card_ids[0] ?? null,
                    correctedCardId: input.correctedCardId ?? null,
                    note: input.note ?? '',
                  });
                  await reload(activeProfile.id);
                }}
                onContextNote={async (act, routine, env) => {
                  await putContextNote({
                    id: crypto.randomUUID(),
                    profile_id: activeProfile.id,
                    event_id: null,
                    activity: act,
                    environment_note: env,
                    routine_label: routine,
                    created_at: new Date().toISOString(),
                  });
                  await reload(activeProfile.id);
                  showNotice('Context note saved. It can only influence matching when enabled in profile settings.');
                }}
                onExportData={async () => {
                  const bundle = await exportProfileBundle(activeProfile.id);
                  downloadFile(`voxbloom-${activeProfile.display_name.replace(/\W+/g, '_')}-${Date.now()}.json`, JSON.stringify(bundle, null, 2), 'application/json');
                }}
                onExportDiagnostics={async () => {
                  downloadFile(`voxbloom-diagnostics-${Date.now()}.json`, await exportEventsJSON(activeProfile.id), 'application/json');
                }}
                onPurgeAudio={async () => {
                  const count = await purgeRawAudio(activeProfile.id);
                  await reload(activeProfile.id);
                  showNotice(`Deleted ${count} stored raw audio file(s). Features remain locally.`);
                }}
                onSetPin={async (pin) => {
                  await updateSettings({ guardian_pin_hash: await hashPin(pin) });
                  await reload(activeProfile.id);
                  showNotice('Caregiver PIN saved.');
                }}
                onLock={() => { setCaregiverUnlocked(false); setView('child'); }}
              />
            )}
          </>
        )}
        <footer className="muted small" style={{ marginTop: 24 }}>
          VOXBLOOM MVP · Communication support only — not a diagnostic, medical or emergency tool. A learned association is not proof of intent. No cloud processing or model training.
        </footer>
      </main>

      {(consentOpen || (settings !== null && !settings.consent_acknowledged_at)) && (
        <ConsentGate onAccept={handleConsent} onContinueWithoutAudio={handleVisualOnly} />
      )}
      {pinPrompt && (
        <div className="overlay" role="dialog" aria-modal="true" aria-label="Caregiver PIN">
          <div className="modal" style={{ maxWidth: 420 }}>
            <h2>Caregiver access</h2>
            <div className="form-row">
              <label>PIN<input type="password" inputMode="numeric" value={pinAttempt} onChange={(e) => setPinAttempt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void verify()} /></label>
              <button className="btn primary" onClick={() => void verify()}>Unlock</button>
              <button className="btn" onClick={() => setPinPrompt(false)}>Cancel</button>
            </div>
            {pinError && <p className="muted" style={{ color: 'var(--danger)' }}>{pinError}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
