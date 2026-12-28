import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import type { GameClient, Quality, ViewPreset } from '../app/GameClient';
import { FLEET_NAME } from '../fleet/FleetSim';
import type { FleetEntity, ShipEntity } from '../fleet/FleetSim';
import { FIGHTERS_PER_WING, SHIPS, STATION, SYSTEM_NAME } from '../fleet/system';
import type { ShipClass } from '../fleet/system';

export function App({ client }: { client: GameClient }) {
  useSyncExternalStore(client.subscribe, client.getVersion);
  if (client.hudHidden) return null;
  return (
    <>
      <Labels client={client} />
      {client.dragBox && <DragBox {...client.dragBox} />}
      <header className="title">
        <h1>Project Dominion</h1>
        <p>{SYSTEM_NAME}{client.paused && <em> Paused</em>}</p>
      </header>
      <Roster client={client} />
      <Selection client={client} />
      <Views client={client} />
    </>
  );
}

function DragBox({ x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number }) {
  return <div className="drag-box" style={{ left: Math.min(x0, x1), top: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) }} />;
}

/** Names pinned to objects in space. Positions are written straight to the DOM each frame. */
function Labels({ client }: { client: GameClient }) {
  const refs = useRef(new Map<number, HTMLDivElement>());
  const entities = [...client.sim.entities.values()].filter(
    (e) => e.kind !== 'wing' || client.selection.has(e.id) || client.hovered === e.id,
  );
  useEffect(
    () => client.events.on('frame', ({ project, cameraDistance }) => {
      for (const [id, el] of refs.current) {
        const e = client.sim.entities.get(id)!;
        const s = project(e);
        const active = client.selection.has(id) || client.hovered === id;
        // Each kind has a zoom range where its name helps; anything selected or hovered always shows.
        const inRange = e.kind === 'planet' ? cameraDistance > 2500 && s.size < 260
          : e.kind === 'station' ? cameraDistance > 500 && cameraDistance < 7000
          : e.kind === 'ship' ? (e.shipClass === 'frigate' ? false : cameraDistance > 700 && cameraDistance < 3200) || (e.id === client.sim.ships[0].id && cameraDistance >= 3200)
          : false;
        const show = s.visible && (active || inRange);
        el.style.opacity = show ? '1' : '0';
        if (show) el.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y + Math.min(s.size, 320) * (e.kind === 'planet' ? 1 : 0.5) + 14).toFixed(1)}px) translateX(-50%)`;
        const name = e.kind === 'ship' && cameraDistance >= 3200 && !active ? FLEET_NAME : e.name;
        if (el.textContent !== name) el.textContent = name;
      }
    }),
    [client],
  );
  return (
    <div className="labels" aria-hidden="true">
      {entities.map((e) => (
        <div
          key={e.id}
          className={`label ${e.kind}${client.selection.has(e.id) ? ' on' : ''}`}
          ref={(el) => {
            if (el) refs.current.set(e.id, el);
            return () => void refs.current.delete(e.id);
          }}
        />
      ))}
    </div>
  );
}

const CLASS_LABEL: Record<ShipClass, string> = { battleship: 'Battleship', carrier: 'Carrier', cruiser: 'Cruiser', frigate: 'Frigate' };

function Roster({ client }: { client: GameClient }) {
  const { ships } = client.sim;
  return (
    <nav className="panel roster" aria-label="Fleet">
      <button className="fleet" onClick={() => client.select(ships.map((s) => s.id))} onDoubleClick={() => client.events.emit('view', { preset: 'fleet' })}>
        <b>{FLEET_NAME}</b>
        <span>{ships.length} ships, {client.sim.craftCount} fighters</span>
      </button>
      <ul>
        {ships.map((s) => (
          <li key={s.id}>
            <button
              aria-pressed={client.selection.has(s.id)}
              onClick={(e) => client.select([s.id], e.shiftKey)}
              onDoubleClick={() => client.events.emit('focus', { id: s.id })}
              onPointerEnter={() => client.set('hovered', s.id)}
              onPointerLeave={() => client.set('hovered', 0)}
            >
              <Silhouette kind={s.shipClass} />
              <b>{s.name}</b>
              <span>{CLASS_LABEL[s.shipClass]}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Top-down outlines that match the in-game hulls. */
function Silhouette({ kind }: { kind: ShipClass }) {
  const d: Record<ShipClass, string> = {
    battleship: 'M12 1 14.2 9 15 17 15 21 9 21 9 17 9.8 9ZM6.5 13 7.5 22 5 22 5 15ZM17.5 13 19 15 19 22 16.5 22Z',
    carrier: 'M9.5 2h5L17 8v3l2 3v7h-4v1H9v-1H5v-7l2-3V8Z',
    cruiser: 'M9 3 10.5 8h3L15 3l.8 7 5.7 8-6 .5V21h-7v-2.5l-6-.5 5.7-8Z',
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
    : `${FIGHTERS_PER_WING} Kestrel strike fighters on patrol.`;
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
    const k = e.kind === 'ship' ? CLASS_LABEL[e.shipClass] : e.kind === 'wing' ? 'Strike wing' : e.kind === 'station' ? 'Station' : 'Planet';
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
      <output>{value.toLocaleString('en')}</output>
    </div>
  );
}

const PRESETS: [ViewPreset, string, string][] = [['system', 'System', '1'], ['fleet', 'Fleet', '2'], ['flagship', 'Flagship', '3']];

function Views({ client }: { client: GameClient }) {
  return (
    <aside className="controls">
      <div className="panel views">
        {PRESETS.map(([preset, label, key]) => (
          <button key={preset} onClick={() => client.events.emit('view', { preset })}>{label} <kbd>{key}</kbd></button>
        ))}
        <button onClick={() => client.set('paused', !client.paused)}>{client.paused ? 'Resume' : 'Pause'} <kbd>P</kbd></button>
        <button onClick={() => client.set('hudHidden', true)}>Hide HUD <kbd>H</kbd></button>
        <label>
          Quality
          <select value={client.quality} onChange={(e) => client.set('quality', e.target.value as Quality)}>
            <option value="auto">Auto</option>
            <option value="high">High</option>
            <option value="performance">Performance</option>
          </select>
        </label>
      </div>
      <p className="hint">Scroll to zoom. Right-drag or Option-drag to rotate. WASD to pan. Double-click to focus.</p>
    </aside>
  );
}
