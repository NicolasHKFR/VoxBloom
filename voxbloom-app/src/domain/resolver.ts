import type { CommunicationCard, CommunicationMessage, RecognitionOutcome } from './types';

export function createMessage(
  card: CommunicationCard | null,
  opts: {
    speechEnabled: boolean;
    interpretationStatus: CommunicationMessage['interpretation_status'];
    messageId?: string;
  },
): CommunicationMessage {
  if (!card) {
    return {
      message_id: opts.messageId ?? crypto.randomUUID(),
      card_id: null,
      visual_asset_reference: null,
      visual_emoji: '👂',
      display_text: 'I heard you.',
      speech_text: opts.speechEnabled ? 'I heard you.' : null,
      speech_enabled: opts.speechEnabled,
      interpretation_status: 'unknown_acknowledgement',
    };
  }
  const displayText = card.message_text?.trim() || card.label;
  const speechText = card.speech_text?.trim() || card.message_text?.trim() || card.label;
  return {
    message_id: opts.messageId ?? crypto.randomUUID(),
    card_id: card.id,
    visual_asset_reference: card.visual_asset_id,
    visual_emoji: card.visual_emoji,
    display_text: displayText,
    speech_text: opts.speechEnabled ? speechText : null,
    speech_enabled: opts.speechEnabled,
    interpretation_status: opts.interpretationStatus,
  };
}

export function statusLabel(status: RecognitionOutcome | 'selected' | 'unknown_acknowledgement'): string {
  switch (status) {
    case 'known':
      return 'Learned association';
    case 'possible':
      return 'Possible match';
    case 'unknown':
    case 'unknown_acknowledgement':
      return 'Not recognized';
    case 'unusable':
      return 'Audio not usable';
    case 'selected':
      return 'Selected by child';
  }
}

export function speakMessage(message: CommunicationMessage): void {
  if (!message.speech_enabled || !message.speech_text) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(message.speech_text);
  utterance.rate = 1;
  window.speechSynthesis.speak(utterance);
}
