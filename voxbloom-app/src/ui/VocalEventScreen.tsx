import React from 'react';
import type { CommunicationCard, CommunicationMessage, VocalEvent, VocalSignature } from '../domain/types';
import { speakMessage, statusLabel } from '../domain/resolver';

interface Props {
  event: VocalEvent | null;
  message: CommunicationMessage | null;
  signatures: VocalSignature[];
  cards: CommunicationCard[];
  listening: boolean;
  level: number;
  onStartListening: () => void;
  onStopListening: () => void;
  onRecordSample: () => void;
  onChooseCard: (card: CommunicationCard) => void;
  onReject: () => void;
  onClear: () => void;
  speechEnabled: boolean;
  cardUrlById: Record<string, string>;
}

const UNKNOWN_CHOICES = [
  { label: 'Do you want something?', emoji: '🥤', cardLabels: ['MORE', 'WATER', 'FOOD'] },
  { label: 'Do you need help?', emoji: '🆘', cardLabels: ['HELP'] },
  { label: 'Do you want a break?', emoji: '⏸️', cardLabels: ['BREAK'] },
  { label: 'No / stop', emoji: '✋', cardLabels: ['STOP', 'NO'] },
  { label: 'Something else', emoji: '❓', cardLabels: ['SOMETHING ELSE'] },
];

export const VocalEventScreen: React.FC<Props> = ({
  event,
  message,
  signatures,
  cards,
  listening,
  level,
  onStartListening,
  onStopListening,
  onRecordSample,
  onChooseCard,
  onReject,
  onClear,
  speechEnabled,
  cardUrlById,
}) => {
  const topSignature = event?.candidates[0] ? signatures.find((s) => s.id === event.candidates[0].signature_id) : null;
  const proposed = message?.card_id ? cards.find((c) => c.id === message.card_id) : null;
  const showSuggestions = event && (event.recognition_outcome === 'known' || event.recognition_outcome === 'possible');

  return (
    <div>
      <div className="banner accent">
        <h2>I heard you.</h2>
        <p className="muted">A sound is never a guaranteed translation. You can always say no or choose a card.</p>
        <div className="form-row" style={{ marginBottom: 0 }}>
          {listening ? (
            <button className="btn danger" onClick={onStopListening}>■ Stop listening</button>
          ) : (
            <button className="btn primary" onClick={onStartListening}>🎙 Listen</button>
          )}
          <button className="btn" onClick={onRecordSample}>➕ Caregiver: record a sample</button>
          {listening && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div className="meter"><div style={{ width: `${Math.round(level * 100)}%` }} /></div>
              <span className="status-pill live">● Listening</span>
            </div>
          )}
        </div>
      </div>

      {event ? (
        <div className="banner">
          <div className="message-stage" style={{ marginBottom: 0 }}>
            {showSuggestions && proposed ? (
              <>
                {cardUrlById[proposed.id] ? (
                  <img src={cardUrlById[proposed.id]} alt="" style={{ maxHeight: 150 }} />
                ) : (
                  <span className="big-emoji" aria-hidden="true">{proposed.visual_emoji}</span>
                )}
                <div className="big-text">{proposed.message_text || proposed.label}</div>
              </>
            ) : (
              <>
                <span className="big-emoji" aria-hidden="true">👂</span>
                <div className="big-text">I heard you.</div>
              </>
            )}
            <div className={`status ${event.recognition_outcome}`}>
              {statusLabel(event.recognition_outcome)}
              {topSignature && event.recognition_outcome !== 'unknown' && event.recognition_outcome !== 'unusable'
                ? ` · Pattern: ${topSignature.name}`
                : ''}
            </div>
            {event.recognition_outcome === 'unusable' && (
              <p className="muted small">Audio was too short, quiet, or clipped. No interpretation was guessed.</p>
            )}
          </div>
          <div className="correction-bar">
            {message?.speech_text && speechEnabled && <button className="btn" onClick={() => speakMessage(message)}>🔊 Say it</button>}
            <button className="btn danger" onClick={onReject}>✋ NO / NOT THAT</button>
            <button className="btn" onClick={onClear}>Clear</button>
          </div>
        </div>
      ) : null}

      {event && (event.recognition_outcome === 'unknown' || event.recognition_outcome === 'unusable') ? (
        <div className="banner warn">
          <h3>Would one of these help?</h3>
          <p className="small muted">No selection needed. The full board is always available.</p>
          <div className="essential-bar" style={{ borderColor: 'var(--line)' }}>
            {UNKNOWN_CHOICES.map((choice) => {
              const match = choice.cardLabels
                .map((label) => cards.find((c) => c.enabled && c.label === label))
                .find((c): c is NonNullable<typeof c> => Boolean(c));
              return (
                <button
                  key={choice.label}
                  className="btn"
                  type="button"
                  onClick={() => match && onChooseCard(match)}
                  disabled={!match}
                >
                  <span aria-hidden="true">{choice.emoji}</span> {choice.label}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
};
