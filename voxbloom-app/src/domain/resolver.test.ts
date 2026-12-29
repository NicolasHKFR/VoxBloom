import { describe, expect, it } from 'vitest';
import { createMessage } from './resolver';
import type { CommunicationCard } from './types';

const card: CommunicationCard = {
  id: 'c1',
  profile_id: 'p1',
  category: 'basic_needs',
  label: 'WATER',
  message_text: 'Water',
  visual_asset_id: null,
  visual_emoji: '💧',
  speech_text: 'Water please',
  recorded_voice_asset_id: null,
  pinned: false,
  essential: false,
  sort_order: 1,
  enabled: true,
  created_at: '',
  updated_at: '',
};

describe('canonical communication message', () => {
  it('uses the same message object for display and speech', () => {
    const msg = createMessage(card, { speechEnabled: true, interpretationStatus: 'selected' });
    expect(msg.display_text).toBe('Water');
    expect(msg.speech_text).toBe('Water please');
    expect(msg.card_id).toBe('c1');
    expect(msg.interpretation_status).toBe('selected');
  });

  it('never fabricates a message for unknown events', () => {
    const msg = createMessage(null, { speechEnabled: true, interpretationStatus: 'unknown' });
    expect(msg.display_text).toBe('I heard you.');
    expect(msg.card_id).toBeNull();
    expect(msg.interpretation_status).toBe('unknown_acknowledgement');
  });

  it('respects mute setting', () => {
    const msg = createMessage(card, { speechEnabled: false, interpretationStatus: 'selected' });
    expect(msg.speech_text).toBeNull();
    expect(msg.speech_enabled).toBe(false);
  });
});
