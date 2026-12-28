import { ENEMY, PLAYER } from '../config/definitions';
import type { BuildingKind, Owner, UnitKind } from '../config/definitions';
import type { Place } from '../sim/GameMap';
import type { Force, Mission } from '../sim/mission';

const MARSH = 'Highport Control';
const VARGA = 'Colonel Varga';
const RENN = 'Captain Renn';
const ORAS = 'Prelate Oras';

type Troops = [UnitKind, number][];
type Site = Mission['buildings'][number];

const ours = (at: Place, units: Troops, dx = 0, dy = 0, name?: string): Force => ({ owner: PLAYER, at, units, dx, dy, name });
const guards = (at: Place, units: Troops, dx = 0, dy = 0, name?: string): Force => ({ owner: ENEMY, at, units, dx, dy, name });
const site = (owner: Owner, kind: BuildingKind, at: Place, dx = 0, dy = 0, name?: string): Site => ({ owner, kind, at, dx, dy, name });

/** A working Union base: enough to start building an army at once. */
const BASE: Site[] = [site(PLAYER, 'hq', 'home'), site(PLAYER, 'refinery', 'home', 6, -2), site(PLAYER, 'barracks', 'home', -1, -7)];
const FULL_BASE: Site[] = [...BASE, site(PLAYER, 'factory', 'home', -7, 1), site(PLAYER, 'turret', 'home', 9, -9)];
/** The same on the sea floor. */
const SEA_BASE: Site[] = [site(PLAYER, 'hq', 'home'), site(PLAYER, 'refinery', 'home', 6, -2), site(PLAYER, 'dock', 'home', -7, 1), site(PLAYER, 'battery', 'home', 9, -9)];
/** The same on platforms at sea. */
const HARBOUR: Site[] = [
  site(PLAYER, 'hq', 'home'), site(PLAYER, 'refinery', 'home', 7, -3), site(PLAYER, 'shipyard', 'home', -7, 3),
  site(PLAYER, 'turret', 'home', 9, -10), site(PLAYER, 'battery', 'home', 3, -12),
];
const AIR_BASE: Site[] = [site(PLAYER, 'airfield', 'home', 2, 10), site(PLAYER, 'flak', 'home', 6, -8)];
const WORKERS: Troops = [['harvester', 2]];

/** An Ascendancy camp: something to send raids from, with towers in front. */
const camp = (at: Place, towers = 2): Site[] => [
  site(ENEMY, 'foundry', at),
  ...([[-5, 4], [4, 5], [-6, -3]] as const).slice(0, towers).map(([x, y]) => site(ENEMY, 'sentinel', at, x, y)),
];
const seaCamp = (at: Place, towers = 2): Site[] => [
  site(ENEMY, 'grotto', at),
  ...([[-5, 4], [4, 5], [-6, -3]] as const).slice(0, towers).map(([x, y]) => site(ENEMY, 'urchin', at, x, y)),
];
const shipCamp = (at: Place, towers = 2): Site[] => [
  site(ENEMY, 'slipway', at),
  ...([['sentinel', -7, 5], ['urchin', 6, 6], ['sentinel', -8, -4]] as const).slice(0, towers).map(([kind, x, y]) => site(ENEMY, kind, at, x, y)),
];
const FORTRESS: Site[] = [
  site(ENEMY, 'stronghold', 'enemy'), site(ENEMY, 'foundry', 'enemy', -7, -4), site(ENEMY, 'foundry', 'enemy', 4, 8),
  site(ENEMY, 'sentinel', 'enemy', -9, 3), site(ENEMY, 'sentinel', 'enemy', -4, 9), site(ENEMY, 'sentinel', 'enemy', -8, 8),
];

/**
 * The Cinder War, in ten missions. Sixty years ago the Union sealed the lanes to a burning colony on
 * Cinder and recorded no survivors. The Ascendancy are the survivors' grandchildren.
 */
export const CAMPAIGN: Mission[] = [
  {
    id: 'ground-1', title: 'No Answer from Cinder', world: 'Cinder', biome: 'ash', seed: 4, energy: 0,
    briefing: [
      { speaker: MARSH, text: 'The relay station on Cinder went quiet nineteen hours ago. No distress call, no weather, no carrier wave. Miners forget to report. Relays do not.' },
      { speaker: MARSH, text: 'We have put you down south-west of it with tanks, scouts and riflemen. Walk up and find out why nobody is answering.' },
    ],
    buildings: [site(PLAYER, 'relay', 'centre', 0, 0, 'The relay')],
    forces: [
      ours('home', [['tank', 5], ['scout', 4], ['rifles', 6]]),
      guards('homeGate', [['raider', 3]]),
      guards('west', [['zealots', 3], ['raider', 2]]),
    ],
    raids: [
      { cue: { after: 0 }, from: 'enemyGate', lands: true, to: 'centre', units: [['raider', 5], ['zealots', 6]] },
      { cue: { at: 100 }, from: 'east', lands: true, to: 'centre', units: [['ravager', 3], ['raider', 3], ['zealots', 3]] },
      { cue: { at: 150 }, from: 'north', lands: true, to: 'centre', units: [['ravager', 3], ['zealots', 5]] },
    ],
    stages: [
      { type: 'reach', place: 'centre', text: 'Reach the relay station' },
      { type: 'destroyAll', text: 'Destroy every raider in the valley' },
    ],
    protect: ['The relay'],
    radio: [
      { cue: { at: 1 }, speaker: MARSH, text: 'Press G to select everyone, then right-click the ground to move. The relay is marked on your map.' },
      { cue: { at: 14 }, speaker: 'Scout One', text: 'Vehicles in the pass ahead. Those hulls are not in any registry.' },
      { cue: { at: 27 }, speaker: MARSH, text: 'You only see what your units see. Send the scouts ahead, they see furthest.' },
      { cue: { after: 0 }, speaker: MARSH, text: 'The relay has been cut out of its housing. More contacts coming down the north-east road. Hold that station.' },
      { cue: { at: 101 }, speaker: 'Scout One', text: 'Second group on the east road. These ones brought armour.' },
      { cue: { at: 151 }, speaker: 'Scout One', text: 'And a third from the north. I think this is all of them.' },
    ],
    victory: 'The relay was cut free cleanly, by people who knew where every bolt was. In the wreck of an enemy tank your riflemen find a word stencilled on the bulkhead: Ascendancy.',
  },
  {
    id: 'ground-2', title: 'Highport Under Fire', world: 'Aurelia', biome: 'green', seed: 11, energy: 2000,
    briefing: [
      { speaker: MARSH, text: 'They took the relay so we would not see them coming. They have landed on the plain outside Highport and they are building something.' },
      { speaker: VARGA, text: 'I can have an armoured column with you in three minutes. Build up, hold the base until then, and we will push them off this planet together.' },
    ],
    buildings: [site(PLAYER, 'hq', 'home', 0, 0, 'Highport'), ...BASE.slice(1), site(PLAYER, 'turret', 'home', 9, -9), ...camp('enemyGate')],
    forces: [
      ours('home', [['tank', 3], ['rifles', 5]], 8, -8), ours('home', WORKERS, 9, 4),
      guards('enemyGate', [['ravager', 3], ['zealots', 5], ['raider', 3]], -4, 3),
    ],
    raids: [
      { cue: { at: 45 }, every: 55, grow: 0.3, from: 'enemyGate', units: [['raider', 3], ['zealots', 3]] },
      { cue: { at: 120 }, every: 80, grow: 0.3, from: 'enemyGate', units: [['ravager', 2]] },
    ],
    relief: [{ cue: { after: 0 }, at: 'home', units: [['tank', 6], ['scout', 3], ['artillery', 2]] }],
    stages: [
      { type: 'survive', seconds: 180, text: 'Hold until the armoured column arrives' },
      { type: 'destroyAll', text: 'Destroy the landing camp' },
    ],
    protect: ['Highport'],
    radio: [
      { cue: { at: 2 }, speaker: MARSH, text: 'Build a Vehicle Factory from the panel on the right, then click clear ground near the base to place it.' },
      { cue: { at: 22 }, speaker: MARSH, text: 'Harvesters work on their own. More refineries and more harvesters mean more tanks.' },
      { cue: { at: 47 }, speaker: MARSH, text: 'Here they come, down the north-east road.' },
      { cue: { after: 0 }, speaker: VARGA, text: 'Column on station. Sorry about the wait. Shall we go and ask them what they want?' },
    ],
    victory: 'Highport is burning in two places and still building in the other nine. The prisoners will say only one thing, all of them, in the same old mining dialect: we have come home.',
  },
  {
    id: 'ground-3', title: 'The Last Convoy', world: 'Cinder', biome: 'ash', seed: 23, energy: 1500,
    briefing: [
      { speaker: RENN, text: 'I have a thousand miners and one crawler, and room for all of them if nobody is precious about personal space. I need two minutes to load.' },
      { speaker: MARSH, text: 'You will not have the numbers to win there. Hold, load, and get the crawler to the landing field in the south-east. Nothing else matters today.' },
    ],
    buildings: [site(PLAYER, 'hq', 'home'), site(PLAYER, 'barracks', 'home', -1, -7), site(PLAYER, 'turret', 'home', 8, -8), site(PLAYER, 'turret', 'home', 10, 2), ...camp('centre', 1)],
    forces: [
      ours('home', [['tank', 6], ['scout', 4], ['rifles', 6]], 8, -4),
      ours('home', [['crawler', 1]], 3, 5, 'Open Sky'),
      guards('centre', [['ravager', 2], ['zealots', 4]], -3, 3),
      guards('south', [['raider', 3], ['zealots', 3]]),
      guards('southEast', [['ravager', 2], ['raider', 2]], -6, 2),
    ],
    raids: [
      { cue: { at: 25 }, every: 40, grow: 0.15, from: 'centre', units: [['raider', 2], ['zealots', 3]] },
      { cue: { at: 150 }, every: 60, from: 'centre', units: [['ravager', 2], ['raider', 2]] },
    ],
    stages: [
      { type: 'survive', seconds: 120, text: 'Hold while the miners board' },
      { type: 'reach', name: 'Open Sky', place: 'southEast', text: 'Bring Open Sky to the landing field' },
    ],
    protect: ['Open Sky'],
    radio: [
      { cue: { at: 4 }, speaker: RENN, text: 'First families are aboard. Please keep the shooting on that side of the crawler.' },
      { cue: { at: 65 }, speaker: RENN, text: 'Halfway. One of the old miners keeps staring at their tanks. She says she knows the welds.' },
      { cue: { after: 0 }, speaker: RENN, text: 'Everyone is in! Clear the southern road ahead of me, then select Open Sky and send me down it.' },
      { cue: { after: 0 }, speaker: ORAS, text: 'You are leaving Cinder. Your grandparents did it faster.' },
    ],
    victory: 'Open Sky lifts off with a thousand passengers and eleven working seats. That night Captain Renn asks Highport for the colony records from sixty years ago. The request is refused.',
  },
  {
    id: 'ground-4', title: 'Under the Ice', world: 'Hale, moon of Ossian', biome: 'ice', seed: 31, energy: 3000,
    briefing: [
      { speaker: VARGA, text: 'They are melting ice for reactor fuel on Hale. Two depots, one in the north-west and one in the east. No fuel, no war.' },
      { speaker: VARGA, text: 'Build your own base first. Longbows outrange their towers, so let them do the knocking.' },
    ],
    buildings: [
      ...FULL_BASE, ...camp('northWest'), ...camp('east'),
      site(ENEMY, 'depot', 'northWest', 6, -2, 'The fuel depots'), site(ENEMY, 'depot', 'east', 5, -5, 'The fuel depots'),
    ],
    forces: [
      ours('home', [['tank', 4], ['rifles', 4], ['artillery', 2]], 8, -8), ours('home', WORKERS, 9, 4),
      guards('northWest', [['ravager', 5], ['zealots', 8], ['raider', 3]], 0, 6),
      guards('east', [['ravager', 7], ['zealots', 8], ['mortar', 2]], -6, 0),
      guards('centre', [['raider', 7]]),
    ],
    raids: [
      { cue: { at: 80 }, every: 75, grow: 0.25, from: 'northWest', units: [['raider', 4], ['zealots', 4]] },
      { cue: { at: 130 }, every: 90, grow: 0.25, from: 'east', units: [['ravager', 3], ['zealots', 4]] },
    ],
    stages: [{ type: 'destroy', name: 'The fuel depots', text: 'Destroy both fuel depots' }],
    radio: [
      { cue: { at: 3 }, speaker: VARGA, text: 'Queue artillery at the factory and keep tanks in front of it.' },
      { cue: { at: 82 }, speaker: 'Hale Forward', text: 'Raiders from the north-west camp. They know we are here.' },
    ],
    victory: 'In the bunker under the second depot you find bunks, a school and a garden under lamps. These were not barracks. A girl of nine tells the medics her family is from Cinder, and has been for four generations.',
  },
  {
    id: 'deep-1', title: 'Black Water', world: 'The ocean under Hale', biome: 'deep', seed: 38, energy: 3500,
    briefing: [
      { speaker: VARGA, text: 'The depots were only the top of it. Pipes run down through the ice into an ocean nobody has ever mapped, and there is a submarine yard on the bottom.' },
      { speaker: MARSH, text: 'We have lowered a dock, a refinery and every submarine the Union owns. It is dark down there. Mantas have the best sonar, so let them go first.' },
    ],
    buildings: [
      ...SEA_BASE, ...seaCamp('centre', 1), ...seaCamp('north'), site(ENEMY, 'grotto', 'enemy', 0, 0, 'The submarine yard'),
      site(ENEMY, 'urchin', 'enemy', -8, 3), site(ENEMY, 'urchin', 'enemy', -3, 8), site(ENEMY, 'depot', 'enemy', 6, 3),
    ],
    forces: [
      ours('home', [['manta', 3], ['barracuda', 5], ['seawolf', 1]], 8, -8), ours('home', WORKERS, 9, 4),
      guards('homeGate', [['eel', 4]]),
      guards('centre', [['lurker', 4], ['eel', 5]], -3, 4),
      guards('north', [['lurker', 4], ['eel', 4]], -3, 5),
      guards('enemy', [['kraken', 1], ['lurker', 7], ['eel', 6]], -6, 6),
    ],
    raids: [
      { cue: { at: 75 }, every: 65, grow: 0.2, from: 'centre', units: [['eel', 4], ['lurker', 1]] },
      { cue: { at: 150 }, every: 95, grow: 0.2, from: 'north', units: [['lurker', 3], ['eel', 2]] },
    ],
    stages: [{ type: 'destroy', name: 'The submarine yard', text: 'Destroy the submarine yard' }],
    radio: [
      { cue: { at: 3 }, speaker: MARSH, text: 'Submarines take orders like anything else. Build more at the dock, and torpedo batteries to guard it.' },
      { cue: { at: 40 }, speaker: 'Manta Two', text: 'Something very large just moved on the far side of the reef. It was singing.' },
      { cue: { at: 77 }, speaker: 'Manta Two', text: 'Fast contacts coming out of the middle. They are heading for the dock.' },
    ],
    victory: 'The yard collapses into the silt. In its office, dry behind a bulkhead, hangs a painting of a blue sky by somebody who had clearly never seen one. The harbour log lists one more departure: a walker, carrying charts, bound for the surface.',
  },
  {
    id: 'ground-5', title: 'The Last Sermon', world: 'Hale, moon of Ossian', biome: 'ice', seed: 44, energy: 3500,
    briefing: [
      { speaker: MARSH, text: 'The walker Last Sermon carries their charts, every landing site they have prepared. A lifter is on its way to collect it.' },
      { speaker: VARGA, text: 'Nine minutes, then it is gone and they can appear anywhere. It is a mining Colossus with a lance on it. Bring a lot of tanks, and do not bunch up.' },
    ],
    buildings: [...FULL_BASE, site(PLAYER, 'factory', 'home', 2, 9), ...camp('enemyGate'), site(ENEMY, 'sentinel', 'enemy', -8, 5)],
    forces: [
      ours('home', [['tank', 8], ['scout', 4], ['rifles', 6], ['artillery', 3]], 8, -8), ours('home', [['harvester', 3]], 9, 4),
      guards('enemy', [['colossus', 1]], 0, 0, 'Last Sermon'),
      guards('enemy', [['ravager', 7], ['zealots', 10]], -5, 5),
      guards('enemyGate', [['ravager', 5], ['raider', 7], ['mortar', 2]], -4, 4),
      guards('centre', [['ravager', 3], ['zealots', 8]]),
    ],
    raids: [{ cue: { at: 90 }, every: 80, grow: 0.2, from: 'enemyGate', units: [['raider', 6], ['zealots', 6]] }],
    stages: [{ type: 'destroy', name: 'Last Sermon', within: 540, text: 'Destroy Last Sermon before the lifter comes' }],
    radio: [
      { cue: { at: 3 }, speaker: VARGA, text: 'It is sitting in the far corner behind two lines of guards. Clock is running.' },
      { cue: { at: 180 }, speaker: ORAS, text: 'Ask your archive about the fourteenth of Harrow, sixty years ago. Ask what order was given while Cinder burned.' },
      { cue: { at: 420 }, speaker: VARGA, text: 'Two minutes. Everything you have, on that walker.' },
    ],
    victory: 'The charts are recovered, and so is the walker\'s log, copied by hand from an older one. When the volcanoes opened, nine thousand colonists were still on Cinder. The Union sealed the lanes to save fuel for Aurelia. The archive says no survivors. The log lists two thousand names.',
  },
  {
    id: 'ground-6', title: 'Two Fires', world: 'Aurelia', biome: 'green', seed: 52, energy: 4000,
    briefing: [
      { speaker: MARSH, text: 'Two camps in one night. One is aimed at your base. The other is aimed at the field hospital on the southern road.' },
      { speaker: VARGA, text: 'You cannot be in both places. Your army can. Put some of it at the hospital early, and do not send all of it.' },
    ],
    buildings: [
      ...FULL_BASE, site(PLAYER, 'hospital', 'south', 0, 0, 'The field hospital'),
      site(PLAYER, 'turret', 'south', 6, -5), site(PLAYER, 'turret', 'south', 7, 2),
      ...camp('north', 3), ...camp('east', 3),
    ],
    forces: [
      ours('home', [['tank', 5], ['scout', 3], ['rifles', 4]], 8, -8), ours('home', [['harvester', 3]], 9, 4),
      ours('south', [['tank', 5], ['rifles', 5]], 6, -1),
      guards('north', [['ravager', 7], ['zealots', 10], ['mortar', 3]], -3, 5),
      guards('east', [['ravager', 7], ['zealots', 10], ['mortar', 3]], -4, 5),
    ],
    raids: [
      { cue: { at: 60 }, every: 70, grow: 0.12, from: 'north', to: 'home', units: [['raider', 6], ['zealots', 6]] },
      { cue: { at: 85 }, every: 75, grow: 0.12, from: 'east', to: 'south', units: [['raider', 4], ['ravager', 3], ['zealots', 3]] },
    ],
    stages: [{ type: 'destroyAll', text: 'Destroy both camps' }],
    protect: ['The field hospital'],
    radio: [
      { cue: { at: 4 }, speaker: 'Field Hospital', text: 'I have six hundred wounded here and a third of them are theirs. Please do not let anyone be clever.' },
      { cue: { at: 62 }, speaker: MARSH, text: 'First group moving on your base from the north.' },
      { cue: { at: 87 }, speaker: 'Field Hospital', text: 'Engines on the eastern road. They are coming here.' },
    ],
    victory: 'Both camps fall. Captain Renn reads the two thousand names aloud on an open channel, to both armies. It takes three hours. Nobody fires. Then the Prelate answers with a single line: come to Cinder and say it to our faces.',
  },
  {
    id: 'sea-1', title: 'The Narrow Sea', world: 'Coast of Aurelia', biome: 'sea', seed: 71, energy: 4500,
    briefing: [
      { speaker: MARSH, text: 'Cinder is an answer, but the lifters that would take us there launch from the coast, and there is a fleet across the harbour mouth. Ore carriers, mostly. Somebody has put guns on them.' },
      { speaker: VARGA, text: 'At the head of it is the Leviathan, a whole refinery that floats. Destroyers for their submarines, cruisers for their jets, battleships for everything else. Do not send a battleship anywhere alone.' },
    ],
    buildings: [
      ...HARBOUR, ...shipCamp('centre', 2), ...shipCamp('north', 2), site(ENEMY, 'slipway', 'enemy', 0, 0),
      site(ENEMY, 'sentinel', 'enemy', -9, 4), site(ENEMY, 'urchin', 'enemy', -4, 9), site(ENEMY, 'depot', 'enemy', 7, 3),
    ],
    forces: [
      ours('home', [['cutter', 2], ['destroyer', 5], ['cruiser', 1], ['battleship', 1]], 10, -11), ours('home', [['barge', 2]], 10, 5),
      guards('homeGate', [['skiff', 4]]),
      guards('centre', [['corsair', 3], ['skiff', 3]], -4, 6),
      guards('north', [['corsair', 3], ['lurker', 3]], -4, 6),
      guards('enemy', [['leviathan', 1]], -8, 9, 'The Leviathan'),
      guards('enemy', [['corsair', 4], ['bombard', 2], ['eel', 3]], -5, 5),
    ],
    raids: [
      { cue: { at: 75 }, every: 70, grow: 0.15, from: 'centre', units: [['skiff', 3], ['corsair', 1]] },
      { cue: { at: 150 }, every: 95, grow: 0.15, from: 'north', units: [['lurker', 2], ['corsair', 1]] },
    ],
    stages: [{ type: 'destroy', name: 'The Leviathan', text: 'Sink the Leviathan' }],
    radio: [
      { cue: { at: 3 }, speaker: MARSH, text: 'The shipyard builds everything that floats, and a few things that do not. Barges gather crystal from the shallows by themselves.' },
      { cue: { at: 30 }, speaker: 'Petrel One', text: 'Guns cannot touch a submarine. If something is hitting you and you cannot see why, send for a destroyer.' },
      { cue: { at: 77 }, speaker: 'Petrel One', text: 'Fast boats coming round the middle island. They have painted eyes on the bows.' },
      { cue: { at: 210 }, speaker: ORAS, text: 'Our children had never seen a sea. We told them it was a story. You may imagine how they looked at it.' },
    ],
    victory: 'The Leviathan goes down slowly, upright, with all its lamps on. Union boats pick its crew out of the water until morning. Most of them had never learned to swim. There had never been anywhere to do it.',
  },
  {
    id: 'air-1', title: 'Red Sky', world: 'Cinder', biome: 'ash', seed: 58, energy: 4500,
    briefing: [
      { speaker: VARGA, text: 'We are going to Cinder, and their jets are in the way. They fly from an air base in the north-east called the Rookery.' },
      { speaker: VARGA, text: 'You have an airfield and your own wing now. Jets come home to rearm by themselves. Keep flak and rocket squads near anything you would like to keep, and burn that base down.' },
    ],
    buildings: [
      ...FULL_BASE, ...AIR_BASE, ...camp('enemyGate'), ...camp('north', 1),
      site(ENEMY, 'aerie', 'enemy', 0, 0, 'The Rookery'), site(ENEMY, 'aerie', 'enemy', -1, 7),
      site(ENEMY, 'spire', 'enemy', -7, 2), site(ENEMY, 'spire', 'enemyGate', 5, -4), site(ENEMY, 'sentinel', 'enemy', -8, 6), site(ENEMY, 'foundry', 'enemy', -8, -5),
    ],
    forces: [
      ours('home', [['tank', 6], ['rockets', 5], ['rifles', 4], ['medics', 2]], 8, -8), ours('home', [['harvester', 3]], 9, 4), ours('home', [['jet', 3], ['bomber', 1]]),
      guards('enemy', [['wasp', 6]]),
      guards('enemy', [['ravager', 6], ['zealots', 8], ['slingers', 5]], -5, 6),
      guards('enemyGate', [['ravager', 5], ['raider', 5], ['slingers', 4]], -4, 4),
      guards('north', [['ravager', 3], ['zealots', 6]], -3, 4),
    ],
    raids: [
      { cue: { at: 50 }, every: 70, grow: 0.12, from: 'enemy', units: [['wasp', 3]] },
      { cue: { at: 85 }, every: 75, grow: 0.18, from: 'enemyGate', units: [['raider', 5], ['zealots', 5], ['slingers', 2]] },
      { cue: { at: 170 }, every: 100, grow: 0.18, from: 'enemy', units: [['ravager', 5], ['slingers', 2]] },
    ],
    stages: [{ type: 'destroy', name: 'The Rookery', text: 'Destroy the air base called the Rookery' }],
    radio: [
      { cue: { at: 3 }, speaker: VARGA, text: 'Press J for your aircraft, then right-click a target. Needle spires shred jets, so send tanks for those.' },
      { cue: { at: 51 }, speaker: 'Kestrel Lead', text: 'Wasps in the air, low and fast from the north-east. Scramble, scramble.' },
      { cue: { at: 200 }, speaker: ORAS, text: 'We learned to fly in lava tubes. You learned in simulators. Do go on.' },
    ],
    victory: 'The last Wasp lands on your own airfield with its lights on and its hands, so to speak, up. Its pilot asks one question before the medics take her: is the old colony still there? The road to it is open now.',
  },
  {
    id: 'ground-7', title: 'What Cinder Remembers', world: 'Cinder', biome: 'ash', seed: 63, energy: 4000,
    briefing: [
      { speaker: RENN, text: 'Some of them want to talk. The garrison of Ashen Crown does not, and it is sitting on top of the old colony with guns on every road.' },
      { speaker: VARGA, text: 'Three roads in. Pick one, or make them think you have picked one. Take Ashen Crown and we find out whether there is a peace to be had.' },
    ],
    buildings: [
      ...FULL_BASE, ...FORTRESS.filter((s) => s.kind !== 'stronghold'), site(ENEMY, 'stronghold', 'enemy', 0, 0, 'Ashen Crown'), ...camp('enemyGate', 3),
      site(ENEMY, 'sentinel', 'north', 0, 0), site(ENEMY, 'sentinel', 'east', 0, 0), site(ENEMY, 'spire', 'enemy', -5, 6), site(ENEMY, 'spire', 'enemyGate', 5, -4), ...AIR_BASE,
    ],
    forces: [
      ours('home', [['tank', 8], ['scout', 4], ['rifles', 6], ['artillery', 3]], 8, -8), ours('home', [['harvester', 3]], 9, 4),
      guards('enemy', [['colossus', 1], ['ravager', 8], ['zealots', 12], ['slingers', 4], ['mortar', 3]], -6, 6),
      ours('home', [['jet', 2]]),
      guards('enemyGate', [['ravager', 7], ['zealots', 10], ['raider', 7]], -4, 4),
      guards('north', [['ravager', 3], ['zealots', 7]], -3, 0), guards('east', [['ravager', 3], ['zealots', 7]], 0, 3),
    ],
    raids: [
      { cue: { at: 90 }, every: 70, grow: 0.18, from: 'enemyGate', units: [['raider', 6], ['zealots', 7]] },
      { cue: { at: 200 }, every: 100, grow: 0.2, from: 'enemy', units: [['ravager', 6], ['mortar', 1]] },
    ],
    stages: [{ type: 'destroy', name: 'Ashen Crown', text: 'Destroy the stronghold Ashen Crown' }],
    radio: [
      { cue: { at: 3 }, speaker: 'Ashen Crown', text: 'The Union comes back to Cinder at last. Sixty years late, and armed.' },
      { cue: { at: 92 }, speaker: VARGA, text: 'They are not waiting for us. Get a second refinery up and keep that line standing.' },
    ],
    victory: 'Under the ash the first colony is intact, swept and lit, with a place laid at every table. Half the Ascendancy lays down its arms beside it. The other half follows Prelate Oras, who has waited too long for a different ending.',
  },
  {
    id: 'ground-8', title: 'Dominion', world: 'Aurelia', biome: 'green', seed: 77, energy: 5000,
    briefing: [
      { speaker: ORAS, text: 'You offer us names on a wall. I was promised a world.' },
      { speaker: VARGA, text: 'That is everything they have left, on the plain below Highport. Oras is walking with it, in a Colossus called Unbroken Vow.' },
      { speaker: RENN, text: 'Break the Vow and the rest will stop. I have talked to their captains. They are tired. So are we.' },
    ],
    buildings: [...FULL_BASE, site(PLAYER, 'factory', 'home', 2, 9), site(PLAYER, 'turret', 'home', 11, -3), site(PLAYER, 'flak', 'home', 6, -11), site(PLAYER, 'airfield', 'home', -8, 8), ...FORTRESS, site(ENEMY, 'aerie', 'enemy', -1, -9), site(ENEMY, 'spire', 'enemy', -5, 5), ...camp('centre', 3), ...camp('north'), ...camp('east')],
    forces: [
      ours('home', [['tank', 14], ['scout', 6], ['rifles', 10], ['rockets', 5], ['medics', 3], ['artillery', 5]], 8, -8), ours('home', [['jet', 3], ['bomber', 1]]), guards('enemy', [['wasp', 4]]), ours('home', [['harvester', 4]], 9, 4),
      guards('enemy', [['ravager', 10], ['zealots', 17], ['mortar', 5]], -6, 6),
      guards('centre', [['ravager', 8], ['zealots', 14], ['raider', 7]], -4, 4),
      guards('north', [['ravager', 5], ['zealots', 8]], -3, 5), guards('east', [['ravager', 5], ['zealots', 8]], -4, 4),
    ],
    raids: [
      { cue: { at: 50 }, every: 60, grow: 0.15, from: 'centre', units: [['raider', 7], ['zealots', 9]] },
      { cue: { at: 120 }, every: 90, grow: 0.15, from: 'enemy', units: [['ravager', 7], ['mortar', 1]] },
      { cue: { at: 100 }, every: 110, from: 'enemy', units: [['wasp', 3]] },
      { cue: { after: 0 }, from: 'enemy', units: [['colossus', 1]], name: 'Unbroken Vow' },
      { cue: { after: 0 }, from: 'enemy', units: [['colossus', 1], ['ravager', 14], ['zealots', 16], ['mortar', 4]] },
    ],
    stages: [
      { type: 'survive', seconds: 300, text: 'Hold Highport' },
      { type: 'destroy', name: 'Unbroken Vow', text: 'Destroy Unbroken Vow' },
    ],
    radio: [
      { cue: { at: 3 }, speaker: VARGA, text: 'Every unit is yours. Hold the plain and build everything you can afford.' },
      { cue: { after: 0 }, speaker: ORAS, text: 'I was born in a room with no windows, so that no child would see what had been taken. Look at it now.' },
      { cue: { lost: 'Unbroken Vow' }, speaker: RENN, text: 'All stations, cease fire. All stations. It is over.' },
    ],
    victory: 'One by one the Ascendancy crews climb out of their tanks and turn on their lights. In the spring the lanes to Cinder open again. The Union puts two thousand names on the relay, bolted on by the people who once cut it loose. Someone at Highport asks for a radio check, and this time Cinder answers.',
  },
];

/** Everything on one field: two bases, camps on every road and about two hundred units from the first minute. */
export const SKIRMISH: Mission = {
  id: 'open-battle', title: 'Open battle', world: 'Aurelia', biome: 'green', seed: 7, energy: 10000,
  briefing: [],
  buildings: [
    ...FULL_BASE, site(PLAYER, 'factory', 'home', 2, 9), site(PLAYER, 'refinery', 'home', -7, -4),
    site(PLAYER, 'airfield', 'home', -8, 8), site(PLAYER, 'flak', 'home', 6, -11),
    ...FORTRESS, ...camp('enemyGate'), ...camp('north'), ...camp('east'),
    site(ENEMY, 'aerie', 'enemy', -1, -9), site(ENEMY, 'spire', 'enemy', -5, 5), site(ENEMY, 'spire', 'enemyGate', 5, -4),
  ],
  forces: [
    ours('home', [['jet', 3], ['bomber', 1]]), guards('enemy', [['wasp', 4]]),
    ours('home', [['harvester', 5]], 9, 4),
    ours('homeGate', [['tank', 25], ['rifles', 22], ['rockets', 10], ['medics', 4], ['scout', 10], ['artillery', 8]], 2, -2),
    guards('centre', [['raider', 12], ['zealots', 13], ['slingers', 4], ['ravager', 9]]),
    guards('enemyGate', [['ravager', 11], ['zealots', 11], ['slingers', 4], ['mortar', 4]], -4, 4),
    guards('north', [['ravager', 7], ['zealots', 10]], -3, 5), guards('east', [['ravager', 7], ['zealots', 10]], -4, 4),
    guards('enemy', [['colossus', 1], ['ravager', 14], ['zealots', 17], ['mortar', 5]], -6, 6),
  ],
  raids: [
    { cue: { at: 75 }, every: 75, grow: 0.05, from: 'enemyGate', units: [['raider', 8], ['zealots', 10]] },
    { cue: { at: 110 }, every: 110, grow: 0.05, from: 'enemy', units: [['ravager', 8], ['mortar', 2]] },
    { cue: { at: 80 }, every: 130, from: 'enemy', units: [['wasp', 2]] },
  ],
  stages: [{ type: 'destroyAll', text: 'Drive the Ascendancy off the plain' }],
  victory: 'The plain is quiet from one end to the other.',
};

/** Two fleets of warships among islands, with submarines below them and jets above. */
export const SEA_SKIRMISH: Mission = {
  id: 'open-sea', title: 'Sea battle', world: 'Aurelia', biome: 'sea', seed: 27, energy: 8000,
  briefing: [],
  buildings: [
    ...HARBOUR, site(PLAYER, 'shipyard', 'home', 3, 10), site(PLAYER, 'airfield', 'home', -8, -5), site(PLAYER, 'flak', 'home', 11, 2),
    ...shipCamp('enemy', 3), site(ENEMY, 'slipway', 'enemy', 4, 9), site(ENEMY, 'aerie', 'enemy', 6, -6), site(ENEMY, 'spire', 'enemy', -6, 9),
    ...shipCamp('enemyGate'), ...shipCamp('north', 1), ...shipCamp('east', 1),
  ],
  forces: [
    ours('home', [['jet', 3], ['bomber', 1]]), guards('enemy', [['wasp', 4]]),
    ours('home', [['barge', 4]], 11, 5),
    ours('homeGate', [['battleship', 4], ['cruiser', 6], ['destroyer', 12], ['cutter', 6], ['barracuda', 4]], 2, -2),
    guards('centre', [['skiff', 9], ['corsair', 8], ['eel', 4]]),
    guards('enemyGate', [['corsair', 9], ['skiff', 6], ['bombard', 4], ['lurker', 3]], -5, 6),
    guards('north', [['corsair', 5], ['lurker', 4]], -4, 6), guards('east', [['corsair', 5], ['lurker', 4]], -6, 5),
    guards('enemy', [['leviathan', 1], ['corsair', 11], ['bombard', 6], ['lurker', 5]], -8, 8),
  ],
  raids: [
    { cue: { at: 75 }, every: 75, grow: 0.05, from: 'enemyGate', units: [['skiff', 5], ['corsair', 3]] },
    { cue: { at: 110 }, every: 110, grow: 0.05, from: 'enemy', units: [['corsair', 4], ['lurker', 3]] },
    { cue: { at: 90 }, every: 130, from: 'enemy', units: [['wasp', 2]] },
  ],
  stages: [{ type: 'destroyAll', text: 'Sink the Ascendancy fleet and its yards' }],
  victory: 'The smoke drifts off to the south. For the first time all day you can hear the sea.',
};

/** Two submarine fleets on the sea floor. */
export const DEEP_SKIRMISH: Mission = {
  id: 'open-deep', title: 'Underwater battle', world: 'Hale', biome: 'deep', seed: 17, energy: 6000,
  briefing: [],
  buildings: [
    ...SEA_BASE, site(PLAYER, 'dock', 'home', 2, 9), site(PLAYER, 'battery', 'home', 10, 1),
    ...seaCamp('enemy', 3), site(ENEMY, 'grotto', 'enemy', 5, 8), site(ENEMY, 'depot', 'enemy', 7, -2), ...seaCamp('enemyGate'), ...seaCamp('north', 1), ...seaCamp('east', 1),
  ],
  forces: [
    ours('home', [['harvester', 4]], 9, 4),
    ours('homeGate', [['manta', 8], ['barracuda', 18], ['seawolf', 5]], 2, -2),
    guards('centre', [['eel', 12], ['lurker', 8]]),
    guards('enemyGate', [['lurker', 9], ['eel', 8]], -4, 4),
    guards('north', [['lurker', 5], ['eel', 6]], -3, 5), guards('east', [['lurker', 5], ['eel', 6]], -4, 4),
    guards('enemy', [['kraken', 1], ['lurker', 12], ['eel', 8]], -6, 6),
  ],
  raids: [
    { cue: { at: 60 }, every: 60, grow: 0.08, from: 'enemyGate', units: [['eel', 8], ['lurker', 3]] },
    { cue: { at: 100 }, every: 95, grow: 0.08, from: 'enemy', units: [['lurker', 8]] },
  ],
  stages: [{ type: 'destroyAll', text: 'Sink the Ascendancy fleet and its yards' }],
  victory: 'The silt settles. Something small and curious swims through the wreck of the Kraken and decides to stay.',
};
