import { useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { LOW_AMMO } from '../app/GameClient';
import type { GameClient, Quality, RadioMessage } from '../app/GameClient';
import { BUILDINGS, ENEMY, menuFor, PLAYER, RULES, UNITS } from '../config/definitions';
import type { Owner, BuildingKind, UnitKind } from '../config/definitions';
import { commands } from '../sim/commands';
import type { Building, Entity, Unit } from '../sim/entities';
import { CAMPAIGN } from '../story/campaign';
import { Campaign, Title } from './Menus';
import { DifficultyPicker } from './DifficultyPicker';
import { MiniMap } from './MiniMap';
import { Sound } from './Sound';

export function App({ client }: { client: GameClient }) {
  useSyncExternalStore(client.subscribe, client.getVersion);
  if (client.screen === 'title') return <Title client={client} />;
  if (client.screen === 'campaign') return <Campaign client={client} />;
  if (client.hudHidden) return null;
  // Once it is decided there is nothing left to order, buy or build.
  const over = client.world.status !== 'playing';
  return (
    <>
      {client.dragBox && <DragBox {...client.dragBox} />}
      <aside className="brief">
        <header>
          <h1>{client.world.mission.title}</h1>
          <span>{client.world.level.name}</span>
          {client.paused && <em>Paused</em>}
        </header>
        <Objectives client={client} />
        <SideJob client={client} />
        {!over && <Radio messages={client.radio} />}
      </aside>
      {over && <Outcome client={client} />}
      <Prompt client={client} />
      <aside className="command">
        <MiniMap client={client} />
        {!over && <Resources client={client} />}
        {!over && <BuildMenu client={client} />}
      </aside>
      <footer className="foot">
        {!over && <Selection client={client} />}
        <Controls client={client} />
      </footer>
    </>
  );
}

function DragBox({ x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number }) {
  return <div className="drag-box" style={{ left: Math.min(x0, x1), top: Math.min(y0, y1), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) }} />;
}

const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

function Objectives({ client }: { client: GameClient }) {
  const { runner, mission, status } = client.world;
  if (status !== 'playing') return null;
  const left = runner.timeLeft();
  const count = (owner: Owner): number => client.world.units(owner).filter((u) => u.def.weapon && client.knows(u)).length;
  return (
    <section className="panel objectives" aria-label="Objectives">
      <ol>
        {mission.stages.slice(0, runner.stage + 1).map((s, i) => (
          <li key={s.text} className={i < runner.stage ? 'done' : ''}>
            <span>{s.text}</span>
            {i === runner.stage && left !== null && <time>{clock(left)}</time>}
          </li>
        ))}
        {mission.protect?.map((name) => <li key={name} className="keep">Protect {name.replace(/^The /, 'the ')}</li>)}
      </ol>
      <p className="tally"><b className="ours">{count(PLAYER)}</b> units, <b className="theirs">{count(ENEMY)}</b> enemies in sight</p>
    </section>
  );
}

/** Optional work that pays in credits and ammunition. */
function SideJob({ client }: { client: GameClient }) {
  const { supply, status } = client.world;
  const { job } = supply;
  if (!job || status !== 'playing') return null;
  return (
    <section className="panel job" aria-label="Side job">
      <h2>Side job</h2>
      <p>{job.text}{job.need > 1 && <b>{`${job.have.toLocaleString('en')}/${job.need.toLocaleString('en')}`}</b>}</p>
      <p className="pay">Pays ${job.money} and {job.ammo} rounds</p>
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

function Outcome({ client }: { client: GameClient }) {
  const { world } = client;
  const { mission } = world;
  const index = CAMPAIGN.indexOf(mission);
  const won = world.status === 'victory';
  const next = CAMPAIGN[index + 1];
  return (
    <section className={`panel outcome ${world.status}`} role="status">
      <h2>{won ? 'Victory' : 'Defeat'}</h2>
      <p>{won ? mission.victory : world.runner.failure}</p>
      <p className="tally">{clock(world.time)} in the field on {world.level.name}</p>
      <h3>Difficulty of the next battle</h3>
      <DifficultyPicker client={client} />
      <div className="choices">
        {won && index >= 0 && next && <button className="call" onClick={() => client.brief(next)}>Next: {next.title}</button>}
        {won && index >= 0 && !next && <button className="call" onClick={() => client.leave()}>End of the Cinder War</button>}
        {(!won || index < 0) && <button className="call" onClick={() => client.retry()}>{won ? 'Fight again' : 'Try again'}</button>}
        <button className="action" onClick={() => (index >= 0 ? client.brief(mission) : client.leave())}>{index >= 0 ? 'Missions' : 'Main menu'}</button>
      </div>
    </section>
  );
}

/** Says what the next click will do while placing or aiming. */
function Prompt({ client }: { client: GameClient }) {
  const { mode } = client;
  if (mode.type === 'normal') return null;
  const fit = mode.type === 'place' ? client.fit : 'ok';
  return (
    <p className={`panel prompt ${fit}`} role="status">
      {fit === 'far' ? 'Too far from your base. Click to go there.' : fit === 'blocked' ? 'No room here. Try clear, level ground beside your base.' : mode.type === 'place' ? `Click to place the ${BUILDINGS[mode.kind].name}. Hold Shift to place more.` : 'Click where to attack. Units fight everything on the way.'}
      <span>Right-click to cancel</span>
    </p>
  );
}

function Resources({ client }: { client: GameClient }) {
  const { world } = client;
  const units = world.units(PLAYER);
  const workers = units.filter((u) => u.def.capacity).length;
  const { ammo } = world.supply;
  const short = world.money < RULES.ammoPrice;
  return (
    <section className="panel resources" aria-label="Supplies">
      <dl>
        <div><dt>Credits</dt><dd className="money">${Math.floor(world.money).toLocaleString('en')}</dd></div>
        <div title={`Earned in the last minute, with ${workers} harvesting`}><dt>Per min</dt><dd>+${Math.round(world.supply.perMinute()).toLocaleString('en')}</dd></div>
        <div className={ammo < LOW_AMMO ? 'low' : ''}><dt>Ammo</dt><dd>{Math.floor(ammo).toLocaleString('en')}</dd></div>
        <div><dt>Units</dt><dd>{units.length}/{RULES.unitCap}</dd></div>
      </dl>
      <button className="action" aria-disabled={short} onClick={() => client.buyAmmo()}>Buy {RULES.ammoPack} rounds for ${RULES.ammoPrice} <kbd>B</kbd></button>
    </section>
  );
}

function BuildMenu({ client }: { client: GameClient }) {
  const { world, mode, icons } = client;
  // Missions without a base have nothing to build with.
  if (!world.buildings(PLAYER).some((b) => b.def.dropoff || b.def.produces)) return null;
  const menu = menuFor(world.mission.biome);
  const jobs = world.buildings(PLAYER).flatMap((b) => b.queue.map((q, i) => ({ ...q, active: i === 0 })));
  return (
    <section className="panel build">
      <h2>Structures</h2>
      <div className="cards">
        {menu.buildings.map((kind) => {
          const def = BUILDINGS[kind];
          const why = commands.buildBlocker(world, kind);
          return (
            <button key={kind} className="card" disabled={!!why} aria-pressed={mode.type === 'place' && mode.kind === kind} title={`${def.description}${why ? ` ${why}.` : ''}`} onClick={() => client.build(kind)}>
              <img src={icons[kind]} alt="" />
              <b>{SHORT[kind] ?? def.name.split(' ').pop()}</b>
              <span>{why?.startsWith('Needs') ? why : `$${def.cost}`}</span>
            </button>
          );
        })}
      </div>
      <h2>Units</h2>
      <div className="cards">
        {menu.units.map((kind) => {
          const def = UNITS[kind];
          const why = commands.unitBlocker(world, kind);
          const queued = jobs.filter((j) => j.kind === kind);
          const progress = Math.max(0, ...queued.filter((j) => j.active).map((j) => j.progress));
          return (
            <button
              key={kind}
              className="card"
              aria-disabled={!!why}
              title={`${def.description}${why ? ` ${why}.` : ''} Right-click to cancel one.`}
              style={{ '--fill': progress } as CSSProperties}
              onClick={(e) => client.train(kind, e.shiftKey ? 5 : 1)}
              onContextMenu={(e) => {
                e.preventDefault();
                client.cancel(kind);
              }}
            >
              <img src={icons[kind]} alt="" />
              <b>{SHORT[kind] ?? def.name.split(' ')[0]}</b>
              <span>{why?.startsWith('Needs') ? why : `$${def.cost}`}</span>
              {queued.length > 0 && <i>{queued.length}</i>}
            </button>
          );
        })}
      </div>
    </section>
  );
}

const SHORT: Partial<Record<UnitKind | BuildingKind, string>> = {
  flak: 'Flak', rifles: 'Rifles', rockets: 'Rockets', medics: 'Medics', scout: 'Scout', tank: 'Tank', artillery: 'Artillery', jet: 'Jet', bomber: 'Bomber',
  cutter: 'Patrol', destroyer: 'Destroyer', cruiser: 'Cruiser', battleship: 'Battleship', barge: 'Barge',
};

function Selection({ client }: { client: GameClient }) {
  const selected = client.selected();
  if (!selected.length) return null;
  const building = client.selectedBuilding();
  const units = client.selectedUnits();
  return (
    <section className="panel selection" aria-label="Selection">
      {selected.length === 1 ? <Detail e={selected[0]} /> : <Group entities={selected} />}
      <div className="orders">
        {units.some((u) => u.def.weapon) && (
          <button className="action" aria-pressed={client.mode.type === 'attackMove'} onClick={() => client.set('mode', { type: 'attackMove' })}>Attack ground <kbd>T</kbd></button>
        )}
        {units.length > 0 && <button className="action" onClick={() => client.stop()}>Stop <kbd>X</kbd></button>}
        {building && !building.name && building.kind !== 'hq' && (
          <button className="action" onClick={() => client.sell(building.id)}>Sell for ${Math.round(building.def.cost * (building.progress < 1 ? 1 : RULES.sellRefund))}</button>
        )}
      </div>
    </section>
  );
}

function status(e: Entity): string {
  if (e.type === 'building') {
    if (e.progress < 1) return `Under construction, ${Math.floor(e.progress * 100)}%`;
    if (e.owner === PLAYER && e.def.produces) return e.queue.length ? `Building ${UNITS[e.queue[0].kind].name}` : 'Right-click the ground to set where new units gather';
    return e.def.description;
  }
  if (e.owner === PLAYER && e.def.air) {
    const load = `${Math.floor(e.ammo)} of ${e.def.ammo} ${e.kind === 'bomber' ? 'bombs' : 'missiles'}`;
    return e.landed ? `On the ground, ${load} loaded` : `In the air, ${load} left`;
  }
  if (e.owner === PLAYER && e.def.capacity) return `Carrying $${Math.floor(e.cargo)} of crystal, room for $${e.def.capacity}`;
  return e.def.description;
}

function Detail({ e }: { e: Unit | Building }) {
  return (
    <div className="detail">
      <h2>{e.name || e.def.name}</h2>
      <p>{status(e)}</p>
      <Health hp={e.hp} max={e.maxHp} hostile={e.owner !== PLAYER} />
    </div>
  );
}

function Group({ entities }: { entities: Entity[] }) {
  const counts = new Map<string, number>();
  for (const e of entities) counts.set(e.def.name, (counts.get(e.def.name) ?? 0) + 1);
  return (
    <div className="detail">
      <h2>{entities.length} selected</h2>
      <p>{[...counts].map(([name, n]) => `${n} ${name}`).join(', ')}</p>
      <Health hp={entities.reduce((n, e) => n + e.hp, 0)} max={entities.reduce((n, e) => n + e.maxHp, 0)} />
    </div>
  );
}

function Health({ hp, max, hostile = false }: { hp: number; max: number; hostile?: boolean }) {
  return (
    <div className={`bar${hostile ? ' hostile' : ''}`} style={{ '--fill': hp / max } as CSSProperties}>
      <i role="meter" aria-label="Health" aria-valuenow={Math.ceil(hp)} aria-valuemin={0} aria-valuemax={max} />
      <output>{Math.ceil(hp).toLocaleString('en')} / {max.toLocaleString('en')}</output>
    </div>
  );
}

function Controls({ client }: { client: GameClient }) {
  const story = CAMPAIGN.includes(client.world.mission);
  return (
    <div className="panel views">
      <button onClick={() => client.select(client.army().map((u) => u.id))}>Whole army <kbd>G</kbd></button>
      {client.wing().length > 0 && <button onClick={() => client.select(client.wing().map((u) => u.id))}>Aircraft <kbd>J</kbd></button>}
      <button onClick={() => client.set('paused', !client.paused)}>{client.paused ? 'Resume' : 'Pause'} <kbd>P</kbd></button>
      <button onClick={() => client.set('hudHidden', true)}>Hide HUD <kbd>H</kbd></button>
      <button onClick={() => (story ? client.brief(client.world.mission) : client.leave())}>Leave</button>
      <Sound client={client} />
      <label>
        Quality
        <select value={client.quality} onChange={(e) => {
          client.set('quality', e.target.value as Quality);
          // Left in focus, it would take shortcut keys such as P and H for a choice.
          e.target.blur();
        }}>
          <option value="auto">Auto</option>
          <option value="high">High</option>
          <option value="performance">Performance</option>
        </select>
      </label>
    </div>
  );
}
