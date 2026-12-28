import type { GameClient } from '../app/GameClient';
import { DIFFICULTY, LEVELS } from '../config/difficulty';

/** Chooses how hard the next battle is, and says what that means. */
export function DifficultyPicker({ client }: { client: GameClient }) {
  return (
    <div className="difficulty" role="group" aria-label="Difficulty">
      <div className="levels-row">
        {LEVELS.map((l) => (
          <button key={l} aria-pressed={client.difficulty === l} onClick={() => l !== client.difficulty && client.setDifficulty(l)}>{DIFFICULTY[l].name}</button>
        ))}
      </div>
      <small>{DIFFICULTY[client.difficulty].text}</small>
    </div>
  );
}
