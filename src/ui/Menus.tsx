import type { GameClient } from '../app/GameClient';
import { DIFFICULTY } from '../config/difficulty';
import { DifficultyPicker } from './DifficultyPicker';
import { Sound } from './Sound';
import { CAMPAIGN } from '../story/campaign';

/** Where the campaign picks up: the first mission not yet won, or the last one. */
const current = (client: GameClient): number => {
  const i = CAMPAIGN.findIndex((m) => !client.done.has(m.id));
  return i < 0 ? CAMPAIGN.length - 1 : i;
};

export function Title({ client }: { client: GameClient }) {
  const at = current(client);
  const finished = client.done.size >= CAMPAIGN.length;
  return (
    <main className="menu front">
      <h1>Project Dominion</h1>
      <p>The relay at Cinder has gone quiet, and somebody is coming home.</p>
      <DifficultyPicker client={client} />
      <nav>
        <button className="call" onClick={() => client.brief(CAMPAIGN[at])}>
          {finished ? 'Replay the campaign' : at === 0 ? 'Begin the campaign' : `Continue: ${CAMPAIGN[at].title}`}
        </button>
        <button className="action" onClick={() => client.skirmish()}>Open battle</button>
        <button className="action" onClick={() => client.skirmish('sea')}>Sea battle</button>
        <button className="action" onClick={() => client.skirmish('deep')}>Underwater battle</button>
        <Sound client={client} className="action" />
      </nav>
    </main>
  );
}

/** Mission list beside the briefing for the chosen mission, whose battlefield shows behind. */
export function Campaign({ client }: { client: GameClient }) {
  const { mission } = client.world;
  return (
    <main className="menu campaign">
      <nav className="panel missions" aria-label="Missions">
        <h2>The Cinder War</h2>
        <ol>
          {CAMPAIGN.map((m, i) => (
            <li key={m.id}>
              <button disabled={!client.unlocked(i)} aria-current={m === mission} onClick={() => m !== mission && client.brief(m)}>
                <i>{i + 1}</i>
                <span>
                  {client.unlocked(i) ? m.title : 'Locked'}
                  <small>{m.world}{client.done.has(m.id) && `, won on ${DIFFICULTY[client.done.get(m.id)!].name}`}</small>
                </span>
              </button>
            </li>
          ))}
        </ol>
        <button className="back" onClick={() => client.leave()}>Main menu</button>
      </nav>
      <article className="panel briefing" key={mission.id}>
        <h1>{mission.title}</h1>
        {mission.briefing.map((l, i, all) => (
          <p key={l.text}>{l.speaker !== all[i - 1]?.speaker && <b>{l.speaker}</b>}{l.text}</p>
        ))}
        <h3>Objectives</h3>
        <ul>
          {mission.stages.map((s) => <li key={s.text}>{s.text}</li>)}
          {mission.protect?.map((name) => <li key={name}>Protect {name.replace(/^The /, 'the ')}</li>)}
        </ul>
        <h3>Difficulty</h3>
        <DifficultyPicker client={client} />
        <button className="call" onClick={() => client.begin()}>Launch mission</button>
      </article>
    </main>
  );
}
