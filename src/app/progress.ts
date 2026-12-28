const KEY = 'dominion.campaign';

/** Ids of completed missions, kept in this browser. */
export function loadProgress(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return new Set(Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    // Storage can be blocked or damaged; the campaign then simply starts fresh.
    return new Set();
  }
}

export function saveProgress(done: Set<string>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...done]));
  } catch {
    // Progress lasts for this visit only.
  }
}
