import React, { useMemo, useState } from 'react';
import type { CardCategory, CommunicationCard, CommunicationMessage } from '../domain/types';
import { speakMessage, statusLabel } from '../domain/resolver';

interface Props {
  cards: CommunicationCard[];
  activeProfileName: string;
  message: CommunicationMessage | null;
  onSelect: (card: CommunicationCard) => void;
  onReject: () => void;
  onClearMessage: () => void;
  onGoToVocal: () => void;
  onStopListening: () => void;
  listening: boolean;
  speechEnabled: boolean;
  cardUrlById: Record<string, string>;
  prefs: {
    cards_per_row: number;
    touch_target_px: number;
    card_spacing_px: number;
    show_text_labels: boolean;
    audio_capture_enabled: boolean;
  };
}

const CATEGORY_LABELS: Record<CardCategory, string> = {
  autonomy: 'Autonomy',
  basic_needs: 'Basic needs',
  preferences: 'Preferences',
  sensory: 'Sensory',
  social: 'Social',
  activities: 'Activities',
  people: 'People',
  places: 'Places',
  help: 'Help',
  custom: 'Custom',
};

export const ChildBoard: React.FC<Props> = ({
  cards,
  activeProfileName,
  message,
  onSelect,
  onReject,
  onClearMessage,
  onGoToVocal,
  onStopListening,
  listening,
  speechEnabled,
  cardUrlById,
  prefs,
}) => {
  const enabled = useMemo(() => cards.filter((c) => c.enabled), [cards]);
  const essential = useMemo(() => enabled.filter((c) => c.essential), [enabled]);
  const categories = useMemo(() => Array.from(new Set(enabled.map((c) => c.category))), [enabled]);
  const [category, setCategory] = useState<CardCategory | 'all'>('all');
  const visible = category === 'all' ? enabled : enabled.filter((c) => c.category === category);

  const speakAgain = () => {
    if (message) speakMessage(message);
  };

  const renderCard = (card: CommunicationCard, isEssential = false) => (
    <button
      key={card.id}
      type="button"
      className={`comm-card${message?.card_id === card.id ? ' selected' : ''}${isEssential ? ' essential' : ''}`}
      onClick={() => onSelect(card)}
      aria-label={card.label}
    >
      {cardUrlById[card.id] ? (
        <img src={cardUrlById[card.id]} alt="" />
      ) : (
        <span className="emoji" aria-hidden="true">{card.visual_emoji}</span>
      )}
      {prefs.show_text_labels && <span className="label">{card.label}</span>}
    </button>
  );

  return (
    <div>
      <div className="banner accent" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: '1.2rem' }}>{activeProfileName}'s board</strong>
        <span className="muted small">Select a card to communicate. No speaking required.</span>
        <div className="spacer" />
        {listening ? (
          <button className="btn danger" onClick={onStopListening}>■ Stop listening</button>
        ) : prefs.audio_capture_enabled ? (
          <button className="btn primary" onClick={onGoToVocal}>🎙 Listen for a vocal sound</button>
        ) : null}
      </div>

      {message ? (
        <div className="banner">
          <div className="message-stage" style={{ marginBottom: 0 }}>
            {message.visual_asset_reference && cardUrlById[message.card_id ?? ''] ? (
              <img src={cardUrlById[message.card_id ?? '']} alt="" style={{ maxHeight: 150 }} />
            ) : (
              <span className="big-emoji" aria-hidden="true">{message.visual_emoji}</span>
            )}
            <div className="big-text">{message.display_text}</div>
            <div className={`status ${message.interpretation_status}`}>
              {statusLabel(message.interpretation_status)}
              {message.interpretation_status === 'known' || message.interpretation_status === 'possible'
                ? ' — a learned association, not a certainty'
                : ''}
            </div>
          </div>
          <div className="correction-bar">
            {speechEnabled && <button className="btn" onClick={speakAgain}>🔊 Say it again</button>}
            {message.card_id && <button className="btn danger" onClick={onReject}>✋ NO / NOT THAT</button>}
            <button className="btn" onClick={onClearMessage}>Clear message</button>
            <span className="muted small" style={{ alignSelf: 'center' }}>You can always pick any card below.</span>
          </div>
        </div>
      ) : null}

      <div className="essential-bar" aria-label="Always available communication actions">
        <span className="essential-label">Always available</span>
        {essential.map((card) => renderCard(card, true))}
      </div>

      <div className="category-tabs" role="tablist" aria-label="Vocabulary categories">
        <button className={`category-tab${category === 'all' ? ' active' : ''}`} onClick={() => setCategory('all')}>All</button>
        {categories.map((cat) => (
          <button key={cat} className={`category-tab${category === cat ? ' active' : ''}`} onClick={() => setCategory(cat)}>
            {CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      <div
        className="card-grid"
        style={
          {
            '--cols': prefs.cards_per_row,
            '--target': `${prefs.touch_target_px}px`,
            '--gap': `${prefs.card_spacing_px}px`,
          } as React.CSSProperties
        }
      >
        {visible.filter((c) => !c.essential).map((card) => renderCard(card))}
      </div>
    </div>
  );
};
