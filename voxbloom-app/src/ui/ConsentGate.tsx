import React, { useState } from 'react';

interface Props {
  onAccept: (guardianName: string, pin: string) => void;
  onContinueWithoutAudio: () => void;
}

export const ConsentGate: React.FC<Props> = ({ onAccept, onContinueWithoutAudio }) => {
  const [guardianName, setGuardianName] = useState('');
  const [audioOk, setAudioOk] = useState(false);
  const [localOk, setLocalOk] = useState(false);
  const [pin, setPin] = useState('');

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Guardian consent">
      <div className="modal">
        <h2>Welcome to VOXBLOOM</h2>
        <p><strong>You do not have to speak like everyone else for us to hear you.</strong></p>
        <p>VOXBLOOM is a communication support tool, not a medical, diagnostic or emergency system. A vocal sound never proves intent or emotion. All data stays on this device; there is no account, no cloud upload, no advertising, and no general model training.</p>
        <div className="banner">
          <label className="checkbox" style={{ marginBottom: 8 }}>
            <input type="checkbox" checked={localOk} onChange={(e) => setLocalOk(e.target.checked)} />
            I understand profiles, cards, recordings and features are stored locally on this device and I am responsible for device access and backups/exports.
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={audioOk} onChange={(e) => setAudioOk(e.target.checked)} />
            As parent/guardian, I consent to collecting and retaining my child's vocal samples and communication history on this device under the configurable retention settings.
          </label>
        </div>
        <div className="form-row">
          <label>Guardian name<input type="text" value={guardianName} onChange={(e) => setGuardianName(e.target.value)} placeholder="Required for audio consent" /></label>
          <label>Optional caregiver PIN (4+ digits)<input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} /></label>
        </div>
        <div className="form-row">
          <button
            className="btn primary"
            disabled={!localOk || !audioOk || !guardianName.trim()}
            onClick={() => onAccept(guardianName.trim(), pin)}
          >
            I consent — enable full features
          </button>
          <button className="btn" onClick={onContinueWithoutAudio}>
            Use visual board only (no audio consent)
          </button>
        </div>
        <p className="muted small">Microphone permission is requested only when recording or listening is started, and can be revoked at any time. Before pilot deployment, complete legal review in your jurisdiction, including Indonesia's PDP Law No. 27 of 2022 if applicable.</p>
      </div>
    </div>
  );
};
