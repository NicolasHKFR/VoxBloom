import React, { useMemo, useState } from 'react';
import type { CommunicationCard, CommunicationMessage, ProfilePreferences } from '../domain/types';
import { createMessage, speakMessage } from '../domain/resolver';

interface Props {
  cards: CommunicationCard[];
  prefs: ProfilePreferences;
  cardUrlById: Record<string, string>;
  onPresent: (message: CommunicationMessage) => void;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const PartnerView: React.FC<Props> = ({ cards, prefs, cardUrlById, onPresent }) => {
  const [text, setText] = useState('');
  const [firstId, setFirstId] = useState<string>('');
  const [thenId, setThenId] = useState<string>('');
  const [listening, setListening] = useState(false);
  const enabledCards = useMemo(() => cards.filter((c) => c.enabled), [cards]);
  const matches = useMemo(() => {
    const q = text.trim().toLowerCase();
    if (!q) return [];
    return enabledCards
      .filter((c) => `${c.label} ${c.message_text}`.toLowerCase().includes(q))
      .slice(0, 12);
  }, [text, enabledCards]);

  const first = enabledCards.find((c) => c.id === firstId);
  const then = enabledCards.find((c) => c.id === thenId);

  const startStt = () => {
    const Ctor = (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition
      ?? (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = navigator.language || 'en';
    rec.interimResults = false;
    rec.onresult = (e) => {
      setText(e.results[0]?.[0]?.transcript ?? '');
      setListening(false);
    };
    rec.onerror = () => setListening(false);
    rec.start();
    setListening(true);
  };

  const present = (card: CommunicationCard, status: CommunicationMessage['interpretation_status'] = 'selected') => {
    const message = createMessage(card, { speechEnabled: prefs.speech_enabled, interpretationStatus: status });
    onPresent(message);
    speakMessage(message);
  };

  return (
    <div>
      <div className="banner accent">
        <h2>Partner → Child</h2>
        <p className="muted">Type a short message or pick visual cards. Always review before presenting to the child.</p>
      </div>
      <div className="panel" style={{ marginBottom: 16 }}>
        <h3>Typed text → visual cards</h3>
        <div className="form-row">
          <label style={{ flex: 1 }}>Message
            <input type="text" style={{ width: '100%' }} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. water, play, quiet" />
          </label>
          {prefs.partner_stt_enabled && (
            <button className="btn" onClick={startStt} disabled={listening}>{listening ? 'Listening…' : '🎙 Speech to text (optional)'}</button>
          )}
        </div>
        <p className="small muted">Typed text is NOT automatically spoken or shown. Select a reviewed card below.</p>
        <div className="essential-bar" style={{ borderColor: 'var(--line)' }}>
          {matches.length ? matches.map((c) => (
            <button key={c.id} className="btn" onClick={() => present(c)}>
              {c.visual_emoji} {c.label}
            </button>
          )) : <span className="muted small">{text.trim() ? 'No matching card. You can add one in Caregiver → Cards, or build a First / Then sequence below.' : 'Start typing to find cards.'}</span>}
        </div>
      </div>

      <div className="panel">
        <h3>First / Then visual sequence</h3>
        <div className="form-row">
          <label>First
            <select value={firstId} onChange={(e) => setFirstId(e.target.value)}>
              <option value="">Choose a card…</option>
              {enabledCards.map((c) => <option key={c.id} value={c.id}>{c.visual_emoji} {c.label}</option>)}
            </select>
          </label>
          <label>Then
            <select value={thenId} onChange={(e) => setThenId(e.target.value)}>
              <option value="">Choose a card…</option>
              {enabledCards.map((c) => <option key={c.id} value={c.id}>{c.visual_emoji} {c.label}</option>)}
            </select>
          </label>
        </div>
        <div className="banner" style={{ marginBottom: 12 }}>
          <div className="sequence-row">
            {first ? (
              <div className="comm-card" style={{ minWidth: 140 }}>{cardUrlById[first.id] ? <img src={cardUrlById[first.id]} alt="" /> : <span className="emoji">{first.visual_emoji}</span>}<span className="label">{first.label}</span></div>
            ) : <span className="muted">First…</span>}
            {(first || then) && <span className="sequence-arrow">→</span>}
            {then ? (
              <div className="comm-card" style={{ minWidth: 140 }}>{cardUrlById[then.id] ? <img src={cardUrlById[then.id]} alt="" /> : <span className="emoji">{then.visual_emoji}</span>}<span className="label">{then.label}</span></div>
            ) : <span className="muted">Then…</span>}
          </div>
        </div>
        <button
          className="btn primary"
          disabled={!first && !then}
          onClick={() => {
            const chosen = [first, then].filter((c): c is CommunicationCard => Boolean(c));
            if (!chosen.length) return;
            const status: CommunicationMessage['interpretation_status'] = 'selected';
            const displayText = chosen.length === 1
              ? chosen[0].message_text || chosen[0].label
              : `First: ${chosen[0].message_text || chosen[0].label} → Then: ${chosen[1].message_text || chosen[1].label}`;
            const speechText = chosen.length === 1
              ? chosen[0].speech_text || chosen[0].message_text || chosen[0].label
              : `First ${chosen[0].speech_text || chosen[0].label}, then ${chosen[1].speech_text || chosen[1].label}`;
            const message: CommunicationMessage = {
              message_id: crypto.randomUUID(),
              card_id: chosen[0].id,
              visual_asset_reference: chosen[0].visual_asset_id,
              visual_emoji: chosen.length === 1 ? chosen[0].visual_emoji : '👉',
              display_text: displayText,
              speech_text: prefs.speech_enabled ? speechText : null,
              speech_enabled: prefs.speech_enabled,
              interpretation_status: status,
            };
            onPresent(message);
            speakMessage(message);
          }}
        >
          Present reviewed visual sequence
        </button>
      </div>
    </div>
  );
};
