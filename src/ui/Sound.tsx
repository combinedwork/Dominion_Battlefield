import { useState } from 'react';
import type { GameClient } from '../app/GameClient';

/** Button that opens the music and effects sliders. */
export function Sound({ client, className }: { client: GameClient; className?: string }) {
  const [open, setOpen] = useState(false);
  const { sound } = client;
  const slider = (key: 'music' | 'effects', label: string) => (
    <label>
      {label}
      <input
        type="range" min="0" max="1" step="0.05" value={sound[key]}
        onChange={(e) => client.setSound({ [key]: Number(e.target.value), muted: false })}
      />
    </label>
  );
  return (
    <div className="sound">
      <button className={className} aria-expanded={open} onClick={() => setOpen(!open)}>{sound.muted ? 'Sound off' : client.audible ? 'Sound' : 'Turn on sound'}</button>
      {open && (
        // Arrow keys belong to the sliders here, not to the camera.
        <div className="panel levels" role="group" aria-label="Sound levels" onKeyDown={(e) => e.stopPropagation()}>
          {slider('music', 'Music')}
          {slider('effects', 'Effects')}
          <button className="action" aria-pressed={sound.muted} onClick={() => client.setSound({ muted: !sound.muted })}>
            {sound.muted ? 'Unmute' : 'Mute'} <kbd>M</kbd>
          </button>
        </div>
      )}
    </div>
  );
}
