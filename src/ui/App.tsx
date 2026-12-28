import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import type { GameClient, Quality, RadioMessage, ViewPreset } from '../app/GameClient';
import { isActive } from '../fleet/entities';
import { SKIRMISH } from '../fleet/scenario';
import { timeLeft } from '../fleet/mission';
import { CAMPAIGN } from '../story/campaign';
import { Sound } from './Sound';
import { Campaign, Title } from './Menus';
import { FLEET_NAMES } from '../fleet/FleetSim';
import type { FleetEntity, ShipEntity } from '../fleet/FleetSim';
import { FIGHTERS_PER_WING, SHIPS, STATION, THEATRES, nearestTheatre } from '../fleet/system';
import type { Owner, ShipClass } from '../fleet/system';

export function App({ client }: { client: GameClient }) {
  useSyncExternalStore(client.subscribe, client.getVersion);
  if (client.screen === 'title') return <Title client={client} />;
  if (client.screen === 'campaign') return <Campaign client={client} />;
  if (client.hudHidden) return null;
  return (
    <>
      <Labels client={client} />
      {client.dragBox && <DragBox {...client.dragBox} />}
      <header className="title">
        <h1>Project Dominion</h1>
        <p>{client.sim.mission.title}{client.paused && <em> Paused</em>}</p>
      </header>
      <Battle client={client} />
      <aside className="brief">
        <Objectives client={client} />
        <Radio messages={client.radio} />
      </aside>
      <Roster client={client} />
      <Selection client={client} />
      <Views client={client} />
    </>
  );
}

function DragBox({ x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number }) {
  return <div className="drag-box" style={{ left: Math.min(x0, x1), top: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) }} />;
}

/** Names and condition bars pinned to objects in space. Written straight to the DOM each frame. */
function Labels({ client }: { client: GameClient }) {
  const refs = useRef(new Map<number, HTMLDivElement>());
  const entities = [...client.sim.entities.values()].filter(
    (e) => e.kind !== 'wing' || client.selection.has(e.id) || client.hovered === e.id,
  );
  useEffect(
    () => client.events.on('frame', ({ project, cameraDistance }) => {
      const fighting = client.sim.battle === 'engaged';
      for (const [id, el] of refs.current) {
        const e = client.sim.entities.get(id);
        if (!e || (e.kind === 'ship' && !isActive(e))) {
          el.style.opacity = '0';
          continue;
        }
        const s = project(e);
        const active = client.selection.has(id) || client.hovered === id;
        // Each kind has a zoom range where its name helps; anything selected or hovered always shows.
        const capital = e.kind === 'ship' && e.radius > 40;
        // A whole fleet's names would only cover each other.
        const named = client.hovered === id || (active && client.selection.size <= 5) || (e.kind === 'planet' ? cameraDistance > 2500 && s.size < 260
          : e.kind === 'station' ? cameraDistance > 500 && cameraDistance < 7000
          : capital && cameraDistance > 700 && cameraDistance < (fighting ? 1300 : 2600));
        const far = e.kind === 'ship' && !named && s.size < 14 && (capital || cameraDistance < 9000);
        const bars = e.kind === 'ship' && !far && (active || (fighting && s.size > 7));
        const show = s.visible && (named || bars || far);
        el.style.opacity = show ? '1' : '0';
        if (!show) continue;
        el.classList.toggle('blip', far);
        el.classList.toggle('named', named);
        el.classList.toggle('bars', bars);
        const drop = far ? 0 : Math.min(s.size, 320) * (e.kind === 'planet' ? 1 : 0.5) + 14;
        el.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y + drop).toFixed(1)}px) translateX(-50%)`;
        if (e.kind === 'ship') {
          const def = SHIPS[e.shipClass];
          el.style.setProperty('--shield', (e.shield / def.shield).toFixed(3));
          el.style.setProperty('--hull', (e.hull / def.hull).toFixed(3));
        }
      }
    }),
    [client],
  );
  return (
    <div className="labels" aria-hidden="true">
      {entities.map((e) => (
        <div
          key={e.id}
          className={`label ${e.kind}${'owner' in e ? ` ${e.owner}` : ''}${e.kind === 'ship' && e.radius > 40 ? ' capital' : ''}${client.selection.has(e.id) ? ' on' : ''}`}
          ref={(el) => {
            if (el) refs.current.set(e.id, el);
            return () => void refs.current.delete(e.id);
          }}
        >
          <span>{e.name}</span>
          {e.kind === 'planet' && <Garrison client={client} world={e.name} />}
          {e.kind === 'ship' && <><i className="s" /><i className="h" /></>}
        </div>
      ))}
    </div>
  );
}

/** Battle controls: the call to arms, the balance of forces, and the outcome. */
function Battle({ client }: { client: GameClient }) {
  const { sim } = client;
  const { mission } = sim;
  const index = CAMPAIGN.indexOf(mission);
  if (sim.battle === 'calm') {
    return (
      <section className="battle">
        <button className="call" onClick={() => client.begin()}>Start battle <kbd>B</kbd></button>
      </section>
    );
  }
  if (sim.battle === 'engaged') {
    return (
      <section className="panel battle forces" aria-label="Balance of forces">
        <Force client={client} owner="union" name="Union" />
        <Force client={client} owner="ascendancy" name="Ascendancy" />
      </section>
    );
  }
  const won = sim.battle === 'victory';
  const left = sim.fleet(won ? 'union' : 'ascendancy').length;
  const next = CAMPAIGN[index + 1];
  return (
    <section className={`panel battle outcome ${sim.battle}`} role="status">
      <h2>{won ? 'Victory' : 'Defeat'}</h2>
      <p>{won ? mission.victory : sim.failure}</p>
      <p className="tally">{left} {won ? 'of your' : 'enemy'} {left === 1 ? 'ship' : 'ships'} still flying</p>
      <div className="choices">
        {won && index >= 0 && next && <button className="call" onClick={() => client.brief(next)}>Next: {next.title}</button>}
        {won && index >= 0 && !next && <button className="call" onClick={() => client.leave()}>End of the Cinder War</button>}
        {(!won || index < 0) && <button className="call" onClick={() => client.retry()}>{won ? 'Fight again' : 'Try again'}</button>}
        <button className="action" onClick={() => (index >= 0 ? client.brief(mission) : client.leave())}>{index >= 0 ? 'Missions' : 'Main menu'}</button>
      </div>
    </section>
  );
}

function Objectives({ client }: { client: GameClient }) {
  const { sim } = client;
  if (sim.battle !== 'engaged' || CAMPAIGN.indexOf(sim.mission) < 0) return null;
  const left = timeLeft(sim);
  return (
    <section className="panel objectives" aria-label="Objectives">
      <ol>
        {sim.mission.stages.slice(0, sim.stage + 1).map((s, i) => (
          <li key={s.text} className={i < sim.stage ? 'done' : ''}>
            <span>{s.text}</span>
            {i === sim.stage && left !== null && <time>{Math.floor(left / 60)}:{String(Math.floor(left % 60)).padStart(2, '0')}</time>}
          </li>
        ))}
        {sim.mission.protect?.map((name) => <li key={name} className="keep">Keep {name.replace('UNS ', '')} alive</li>)}
      </ol>
    </section>
  );
}

function Radio({ messages }: { messages: RadioMessage[] }) {
  return (
    <div className="radio" role="log">
      {messages.map((m) => <p key={m.id} className="panel"><b>{m.speaker}</b>{m.text}</p>)}
    </div>
  );
}

function Force({ client, owner, name }: { client: GameClient; owner: Owner; name: string }) {
  const ships = client.sim.fleet(owner).length;
  return (
    <div className={`force ${owner}`} style={{ '--fill': client.sim.strength(owner) } as CSSProperties}>
      <b>{name}</b>
      <i />
      <span>{ships} ships, {client.sim.fighters(owner)} fighters</span>
    </div>
  );
}

/** Every fleet with its whereabouts and condition; the last one picked is opened out ship by ship. */
function Roster({ client }: { client: GameClient }) {
  const [open, setOpen] = useState(-1);
  const ships = client.sim.ships.filter((s) => s.owner === 'union' && !s.dyingUntil);
  // Until one is picked, the first fleet is open.
  const shown = ships.some((s) => s.group === open) ? open : ships[0]?.group;
  const pick = (list: ShipEntity[]) => (e: { shiftKey: boolean }): void => client.select(list.map((s) => s.id), e.shiftKey);
  return (
    <nav className="panel roster" aria-label="Fleets">
      {FLEET_NAMES.map((name, group) => {
        const fleet = ships.filter((s) => s.group === group);
        if (!fleet.length) return null;
        const escorts = fleet.filter((s) => s.radius < 40);
        return (
          <section key={name}>
            <button
              className="fleet"
              aria-expanded={shown === group}
              aria-pressed={fleet.every((s) => client.selection.has(s.id))}
              title="Double-click to focus"
              onClick={(e) => {
                pick(fleet)(e);
                setOpen(group);
              }}
              onDoubleClick={() => client.events.emit('focus', { id: fleet[0].id })}
            >
              <b>{name}</b>
              <span>{fleet.length} {fleet.length > 1 ? 'ships' : 'ship'}, {whereabouts(fleet[0])}</span>
              <Condition ships={fleet} />
            </button>
            {shown === group && fleet.filter((s) => s.radius > 40).map((s) => (
              <button
                key={s.id}
                className="ship"
                title={`${SHIPS[s.shipClass].name}. Double-click to focus.`}
                aria-pressed={client.selection.has(s.id)}
                onClick={pick([s])}
                onDoubleClick={() => client.events.emit('focus', { id: s.id })}
                onPointerEnter={() => client.set('hovered', s.id)}
                onPointerLeave={() => client.set('hovered', 0)}
              >
                <Silhouette kind={s.shipClass} />
                <span>{s.name.replace('UNS ', '')}</span>
                <Condition ships={[s]} />
              </button>
            ))}
            {shown === group && escorts.length > 0 && (
              <button className="ship" aria-pressed={escorts.every((s) => client.selection.has(s.id))} onClick={pick(escorts)}>
                <Silhouette kind="frigate" />
                <span>{escorts.length} {escorts.length > 1 ? 'frigates' : 'frigate'}</span>
                <Condition ships={escorts} />
              </button>
            )}
          </section>
        );
      })}
    </nav>
  );
}

function whereabouts(s: ShipEntity): string {
  if (s.order.type === 'jump' || s.order.type === 'warp') return `jumping to ${nearestTheatre(s.order.to).body.name}`;
  return nearestTheatre(s.position).body.name;
}

/** Ships of each side at a world, for the system map. */
function Garrison({ client, world }: { client: GameClient; world: string }) {
  const count = (owner: Owner): number => client.sim.fleet(owner).filter((s) => nearestTheatre(s.position).body.name === world).length;
  if (!THEATRES.some((t) => t.body.name === world)) return null;
  const hostile = count('ascendancy');
  return <em><b className="ours">{count('union')}</b>{hostile > 0 && <> against <b className="theirs">{hostile}</b></>} ships</em>;
}

/** Two thin bars: shields over hull. */
function Condition({ ships }: { ships: ShipEntity[] }) {
  const share = (now: (s: ShipEntity) => number, max: (s: ShipEntity) => number): number =>
    ships.reduce((n, s) => n + now(s), 0) / ships.reduce((n, s) => n + max(s), 0);
  const style = {
    '--shield': share((s) => s.shield, (s) => SHIPS[s.shipClass].shield),
    '--hull': share((s) => s.hull, (s) => SHIPS[s.shipClass].hull),
  } as CSSProperties;
  return <span className="condition" style={style} aria-hidden="true"><i className="s" /><i className="h" /></span>;
}

/** Top-down outlines that match the in-game hulls. */
function Silhouette({ kind }: { kind: ShipClass }) {
  const d: Record<ShipClass, string> = {
    battleship: 'M12 1 14.2 9 15 17 15 21 9 21 9 17 9.8 9ZM6.5 13 7.5 22 5 22 5 15ZM17.5 13 19 15 19 22 16.5 22Z',
    carrier: 'M9.5 2h5L17 8v3l2 3v7h-4v1H9v-1H5v-7l2-3V8Z',
    cruiser: 'M9 3 10.5 8h3L15 3l.8 7 5.7 8-6 .5V21h-7v-2.5l-6-.5 5.7-8Z',
    dreadnought: 'M12 6 14 12 21 3 19 13 14.5 17 14 22h-4l-.5-5L5 13 3 3l7 9Z',
    reaver: 'M12 2 13.5 13 18 4l-.5 11-4 3-.5 4h-2l-.5-4-4-3L6 4l4.5 9Z',
    raider: 'M12 6 13 13 17 7l-1 9-3 3h-2l-3-3L7 7l4 6Z',
    frigate: 'M12 5 13.5 13 16 14v5h-8v-5l2.5-1Z',
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d[kind]} /></svg>;
}

function Selection({ client }: { client: GameClient }) {
  const selected = client.selected();
  if (!selected.length) return null;
  return (
    <section className="panel selection" aria-label="Selection" aria-live="polite">
      {selected.length === 1 ? <Detail e={selected[0]} /> : <Group entities={selected} />}
      <button className="action" onClick={() => client.events.emit('focus', { id: selected[0].id })}>Focus <kbd>F</kbd></button>
    </section>
  );
}

function Detail({ e }: { e: FleetEntity }) {
  if (e.kind === 'ship') {
    const def = SHIPS[e.shipClass];
    return (
      <div className="detail">
        <h2>{e.name}</h2>
        <p>{def.name}. {def.role}.</p>
        <Bar label="Shields" value={e.shield} max={def.shield} tone="shield" />
        <Bar label="Hull" value={e.hull} max={def.hull} tone="hull" />
      </div>
    );
  }
  const text = e.kind === 'planet' ? `${e.body.description}.`
    : e.kind === 'station' ? `${STATION.role}, in orbit of Aurelia.`
    : `${e.alive} of ${FIGHTERS_PER_WING} ${e.owner === 'union' ? 'Kestrel strike fighters' : 'hostile fighters'} flying.`;
  return (
    <div className="detail">
      <h2>{e.name}</h2>
      <p>{text}</p>
    </div>
  );
}

function Group({ entities }: { entities: FleetEntity[] }) {
  const ships = entities.filter((e): e is ShipEntity => e.kind === 'ship');
  const counts = new Map<string, number>();
  for (const e of entities) {
    const k = e.kind === 'ship' ? SHIPS[e.shipClass].label : e.kind === 'wing' ? 'Strike wing' : e.kind === 'station' ? 'Station' : 'Planet';
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const sum = (f: (s: ShipEntity) => number): number => ships.reduce((n, s) => n + f(s), 0);
  return (
    <div className="detail">
      <h2>{entities.length} selected</h2>
      <p>{[...counts].map(([k, n]) => `${n} ${k.toLowerCase()}${n > 1 ? 's' : ''}`).join(', ')}</p>
      {ships.length > 0 && (
        <>
          <Bar label="Shields" value={sum((s) => s.shield)} max={sum((s) => SHIPS[s.shipClass].shield)} tone="shield" />
          <Bar label="Hull" value={sum((s) => s.hull)} max={sum((s) => SHIPS[s.shipClass].hull)} tone="hull" />
        </>
      )}
    </div>
  );
}

function Bar({ label, value, max, tone }: { label: string; value: number; max: number; tone: string }) {
  return (
    <div className={`bar ${tone}`} style={{ '--fill': value / max } as CSSProperties}>
      <span>{label}</span>
      <i role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} />
      <output>{Math.ceil(value).toLocaleString('en')}</output>
    </div>
  );
}

const PRESETS: [ViewPreset, string, string][] = [['system', 'System', '1'], ['fleet', 'Fleet', '2'], ['flagship', 'Flagship', '3'], ['battle', 'Next battle', '4']];

function Views({ client }: { client: GameClient }) {
  return (
    <aside className="controls">
      <div className="panel views">
        {PRESETS.map(([preset, label, key]) => (
          <button key={preset} onClick={() => client.events.emit('view', { preset })}>{label} <kbd>{key}</kbd></button>
        ))}
        <button onClick={() => client.set('paused', !client.paused)}>{client.paused ? 'Resume' : 'Pause'} <kbd>P</kbd></button>
        <button onClick={() => client.set('hudHidden', true)}>Hide HUD <kbd>H</kbd></button>
        <button onClick={() => (client.sim.mission === SKIRMISH ? client.leave() : client.brief(client.sim.mission))}>Leave</button>
        <Sound client={client} />
        <label>
          Quality
          <select value={client.quality} onChange={(e) => client.set('quality', e.target.value as Quality)}>
            <option value="auto">Auto</option>
            <option value="high">High</option>
            <option value="performance">Performance</option>
          </select>
        </label>
      </div>
      <p className="hint">Right-click to move or attack, or on another planet to jump there. Press 4 again for the next battle.</p>
    </aside>
  );
}
