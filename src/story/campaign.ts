import { line } from '../fleet/formation';
import type { Mission } from '../fleet/mission';
import { HOSTILES, UNION } from '../fleet/scenario';

/** Indices into THEATRES. */
const AURELIA = 0;
const OSSIAN = 1;
const CINDER = 2;

const VARGA = 'Commodore Varga';
const MARSH = 'Highport Control';
const RENN = 'Captain Renn';
const ORAS = 'Prelate Oras';

const [FIRST, SECOND, THIRD, FOURTH, FIFTH, SIXTH, SEVENTH] = UNION;

/**
 * The Cinder War, in eight missions. Sixty years ago the Union sealed the lanes to a burning colony on
 * Cinder and recorded no survivors. The Ascendancy are the survivors' grandchildren.
 */
export const CAMPAIGN: Mission[] = [
  {
    id: 'no-answer',
    title: 'No Answer from Cinder',
    world: CINDER,
    briefing: [
      { speaker: MARSH, text: 'The relay at Cinder went quiet nineteen hours ago. No distress call, no debris, no carrier wave. Miners forget to report. Relays do not.' },
      { speaker: MARSH, text: 'You have the cruiser Evening Star and four frigates. Find out why nobody is answering.' },
    ],
    fleets: [{ station: CINDER, at: { x: 0, y: 0, z: 0 }, fleet: 0, ships: line(['cruiser', 'UNS Evening Star'], ['frigate', 'UNS Pike'], ['frigate', 'UNS Halberd'], ['frigate', 'UNS Glaive'], ['frigate', 'UNS Partisan']) }],
    wings: 5,
    arrivals: [
      { cue: { at: 6 }, owner: 'ascendancy', wings: 1, groups: [{ station: CINDER, at: { x: 1000, y: 40, z: 300 }, ships: line(['raider', 'Ember I'], ['raider', 'Ember II'], ['raider', 'Ember III']) }] },
      { cue: { at: 55 }, owner: 'ascendancy', wings: 2, groups: [{ station: CINDER, at: { x: 900, y: -60, z: -700 }, ships: line(['reaver', 'Hollow Crown'], ['raider', 'Ember IV'], ['raider', 'Ember V']) }] },
    ],
    stages: [{ type: 'destroyAll', text: 'Destroy the raiders at Cinder' }],
    radio: [
      { cue: { at: 1 }, speaker: MARSH, text: 'Press G to select your ships, then right-click where you want them, or right-click an enemy to attack it.' },
      { cue: { at: 9 }, speaker: 'UNS Pike', text: 'Contacts dropping out of jump. Those hulls are not in any registry.' },
      { cue: { at: 14 }, speaker: MARSH, text: 'They are arming. You are cleared to fire. Put every gun on one ship at a time.' },
      { cue: { at: 56 }, speaker: 'UNS Halberd', text: 'Another jump signature, and this one is a cruiser.' },
    ],
    victory: 'The relay was cut out of its housing, cleanly, by people who knew where every bolt was. In the wreck of the enemy cruiser your boarding team finds a word stencilled on the bulkhead: Ascendancy.',
  },
  {
    id: 'highport',
    title: 'Highport Under Fire',
    world: AURELIA,
    briefing: [
      { speaker: MARSH, text: 'They took the relay so we would not see them coming. Long-range arrays show a strike group inbound for Aurelia, and half the Union fleet is in dry dock at Highport.' },
      { speaker: VARGA, text: 'Second Fleet can be there in two minutes. Keep the carrier Long Meridian alive until then. Without her fighters the yard is open sky.' },
    ],
    fleets: [{ ...FIRST, ships: FIRST.ships.slice(0, 7) }],
    wings: 22,
    arrivals: [
      { cue: { at: 4 }, owner: 'ascendancy', wings: 8, groups: [{ station: AURELIA, at: { x: 1300, y: 60, z: 500 }, ships: line(['reaver', 'Red Inheritance'], ['reaver', 'Broken Oath'], ['raider', 'Cinder I'], ['raider', 'Cinder II'], ['raider', 'Cinder III']) }] },
      { cue: { at: 65 }, owner: 'ascendancy', wings: 8, groups: [{ station: AURELIA, at: { x: 1000, y: -80, z: -1000 }, ships: line(['reaver', 'Pale Verdict'], ['reaver', 'Iron Lament'], ['raider', 'Cinder IV'], ['raider', 'Ash I'], ['raider', 'Ash II']) }] },
      { cue: { after: 0 }, owner: 'union', wings: 12, groups: [{ ...SECOND, at: { x: 100, y: 60, z: 900 }, fleet: 1 }] },
      { cue: { after: 0 }, owner: 'ascendancy', wings: 6, groups: [{ station: AURELIA, at: { x: 1500, y: 40, z: 100 }, ships: line(['dreadnought', 'Tithe of Iron'], ['raider', 'Ash III'], ['raider', 'Ash IV']) }] },
    ],
    stages: [
      { type: 'survive', seconds: 120, text: 'Hold until Second Fleet arrives' },
      { type: 'destroyAll', text: 'Destroy the strike group' },
    ],
    protect: ['UNS Long Meridian'],
    radio: [
      { cue: { at: 6 }, speaker: MARSH, text: 'Here they come. Keep Long Meridian behind your battleship.' },
      { cue: { at: 67 }, speaker: MARSH, text: 'Second group, other side of the line. They want that carrier.' },
      { cue: { after: 0 }, speaker: VARGA, text: 'Second Fleet on station. Sorry about the wait. What is that thing behind them?' },
      { cue: { lost: 'Tithe of Iron' }, speaker: VARGA, text: 'Scratch one dreadnought. I did not enjoy finding out they had those.' },
    ],
    victory: 'Highport is burning in two places and still building ships in the other nine. The prisoners will say only one thing, all of them, in the same old mining dialect: we have come home.',
  },
  {
    id: 'convoy',
    title: 'The Last Convoy',
    world: CINDER,
    briefing: [
      { speaker: RENN, text: 'I have four thousand miners on Cinder and room for all of them if nobody is precious about personal space. I need two minutes to get them aboard Open Sky.' },
      { speaker: MARSH, text: 'You will not have the numbers to win there. Hold, load, and get Captain Renn to Aurelia. Nothing else matters today.' },
    ],
    fleets: [
      { ...SIXTH, at: { x: 0, y: 0, z: 130 }, fleet: 5 },
      { ...SEVENTH, at: { x: 0, y: -30, z: -230 }, fleet: 6, ships: SEVENTH.ships.slice(0, 5) },
    ],
    wings: 24,
    arrivals: [
      { cue: { at: 5 }, owner: 'ascendancy', wings: 8, groups: [{ station: CINDER, at: { x: 1300, y: 60, z: 700 }, ships: line(['reaver', 'Kindled Wrath'], ['reaver', 'Bitter Flame'], ['raider', 'Soot I'], ['raider', 'Soot II'], ['raider', 'Soot III']) }] },
      { cue: { at: 55 }, owner: 'ascendancy', wings: 8, groups: [{ station: CINDER, at: { x: 1200, y: -60, z: -800 }, ships: line(['reaver', 'Furnace Hymn'], ['raider', 'Slag I'], ['raider', 'Slag II']) }] },
      { cue: { after: 0 }, owner: 'ascendancy', wings: 10, groups: [{ station: CINDER, at: { x: 1300, y: 60, z: 0 }, ships: line(['dreadnought', 'Ashen Crown'], ['reaver', 'Last Kiln'], ['reaver', 'Ninth Ruin'], ['raider', 'Slag III'], ['raider', 'Slag IV']) }] },
    ],
    stages: [
      { type: 'survive', seconds: 110, text: 'Hold while the miners board' },
      { type: 'reach', ship: 'UNS Open Sky', world: AURELIA, text: 'Jump Open Sky to Aurelia' },
    ],
    protect: ['UNS Open Sky'],
    radio: [
      { cue: { at: 7 }, speaker: RENN, text: 'First shuttles are up. Please keep the shooting on that side of the ship.' },
      { cue: { at: 57 }, speaker: RENN, text: 'Halfway. One of the old miners keeps staring at their ships. She says she knows the welds.' },
      { cue: { after: 0 }, speaker: RENN, text: 'Everyone is aboard! Select Open Sky, press 1 for the system view, and right-click Aurelia.' },
      { cue: { after: 0 }, speaker: ORAS, text: 'You are leaving Cinder. Your grandparents did it faster.' },
    ],
    victory: 'Open Sky comes out of jump with four thousand passengers and eleven working decks. That night Captain Renn asks Highport for the colony records from sixty years ago. The request is refused.',
  },
  {
    id: 'rings',
    title: 'Shadow of the Rings',
    world: OSSIAN,
    briefing: [
      { speaker: VARGA, text: 'They are refuelling at Ossian, skimming gas on the far side of the rings. Take Fourth and Fifth Fleets and shut it down.' },
      { speaker: VARGA, text: 'The rings blind our arrays. If I wanted to hide a second battlegroup, that is where I would put it.' },
    ],
    fleets: [{ ...FOURTH, fleet: 3 }, { ...FIFTH, fleet: 4 }],
    wings: 30,
    arrivals: [
      { cue: { at: 3 }, owner: 'ascendancy', wings: 10, groups: [{ station: OSSIAN, at: { x: 1500, y: 100, z: 300 }, ships: line(['reaver', 'Drowned Choir'], ['reaver', 'Cold Liturgy'], ['reaver', 'Empty Throne'], ['raider', 'Rime I'], ['raider', 'Rime II'], ['raider', 'Rime III'], ['raider', 'Rime IV']) }] },
      { cue: { at: 60 }, owner: 'ascendancy', wings: 12, groups: [{ station: OSSIAN, at: { x: 300, y: 260, z: -1700 }, ships: line(['dreadnought', 'Silent Accord'], ['reaver', 'Grief Eternal'], ['raider', 'Frost I'], ['raider', 'Frost II'], ['raider', 'Frost III'], ['raider', 'Frost IV']) }] },
    ],
    stages: [{ type: 'destroyAll', text: 'Destroy both battlegroups at Ossian' }],
    radio: [
      { cue: { at: 6 }, speaker: 'UNS Indomitable', text: 'Tankers are running. Their escorts are not.' },
      { cue: { at: 61 }, speaker: VARGA, text: 'There it is. Second group, coming straight through the ring plane behind you.' },
      { cue: { lost: 'Silent Accord' }, speaker: 'UNS Clear Water', text: 'Dreadnought is breaking up. Lifeboats everywhere. A lot of them are children, Admiral.' },
    ],
    victory: 'You hold fire and take in the lifeboats. These were not warships with crews. They were homes with guns bolted on. A girl of nine tells the medics her family is from Cinder, and has been for four generations.',
  },
  {
    id: 'sermon',
    title: 'The Last Sermon',
    world: OSSIAN,
    briefing: [
      { speaker: MARSH, text: 'The dreadnought Last Sermon carries their jump charts, every lane they have opened into the Reach. It is charging to leave Ossian now.' },
      { speaker: VARGA, text: 'Three minutes, then it is gone and they can appear anywhere. Go through the escort. Do not stop to finish it.' },
    ],
    fleets: [{ ...FIRST, station: OSSIAN, at: { x: 0, y: 0, z: 350 }, fleet: 0 }, { ...SECOND, station: OSSIAN, at: { x: 0, y: 40, z: -350 }, fleet: 1 }],
    wings: 34,
    arrivals: [
      { cue: { at: 0 }, owner: 'ascendancy', wings: 20, groups: [
        { station: OSSIAN, waits: true, at: { x: 4300, y: 120, z: 0 }, ships: line(['dreadnought', 'Last Sermon'], ['reaver', 'Burning Psalm'], ['reaver', 'Winter Vigil'], ['raider', 'Rime V'], ['raider', 'Rime VI']) },
        { station: OSSIAN, at: { x: 1300, y: 60, z: 700 }, ships: line(['reaver', 'Quiet Penance'], ['reaver', 'Long Fast'], ['raider', 'Frost V'], ['raider', 'Frost VI']) },
        { station: OSSIAN, at: { x: 1300, y: -60, z: -700 }, ships: line(['reaver', 'Salt Covenant'], ['raider', 'Frost VII'], ['raider', 'Frost VIII'], ['raider', 'Frost IX']) },
      ] },
    ],
    stages: [{ type: 'destroy', ship: 'Last Sermon', within: 180, text: 'Destroy Last Sermon before it jumps' }],
    radio: [
      { cue: { at: 4 }, speaker: VARGA, text: 'Last Sermon is hanging back behind two screens. Clock is running.' },
      { cue: { at: 60 }, speaker: ORAS, text: 'Ask your archive about the fourteenth of Harrow, sixty years ago. Ask what order was given while Cinder burned.' },
      { cue: { at: 110 }, speaker: VARGA, text: 'Seventy seconds left. Everything you have, on that ship.' },
    ],
    victory: 'The charts are recovered, and so is the ship\'s log, copied by hand from an older one. When the volcanoes opened, nine thousand colonists were still on Cinder. The Union closed the jump lanes to save fuel for Aurelia. The archive says no survivors. The log lists two thousand names.',
  },
  {
    id: 'two-fires',
    title: 'Two Fires',
    world: AURELIA,
    briefing: [
      { speaker: MARSH, text: 'Two attacks, one hour. A battlegroup at Aurelia, and a larger one closing on Fifth Fleet, alone at Ossian with the hospital carrier Far Meridian.' },
      { speaker: VARGA, text: 'You cannot be in both places. Your fleets can. Send help to Ossian early, and do not send all of it.' },
    ],
    fleets: [
      { ...FIRST, fleet: 0 },
      { ...THIRD, at: { x: 100, y: -40, z: -800 }, fleet: 2 },
      { ...FIFTH, at: { x: 0, y: 0, z: 0 }, fleet: 4 },
    ],
    wings: 46,
    arrivals: [
      { cue: { at: 5 }, owner: 'ascendancy', wings: 10, groups: [{ station: AURELIA, at: { x: 1500, y: 60, z: 300 }, ships: line(['reaver', 'Hollow Saint'], ['reaver', 'Red Harvest'], ['reaver', 'Third Exile'], ['raider', 'Ember VI'], ['raider', 'Ember VII'], ['raider', 'Ember VIII']) }] },
      { cue: { at: 30 }, owner: 'ascendancy', wings: 16, groups: [
        { station: OSSIAN, at: { x: 1700, y: 80, z: 500 }, ships: line(['dreadnought', 'Unlit Lamp'], ['reaver', 'Orphan King'], ['raider', 'Rime VII'], ['raider', 'Rime VIII'], ['raider', 'Rime IX']) },
        { station: OSSIAN, at: { x: 1700, y: -60, z: -700 }, ships: line(['reaver', 'Closed Lane'], ['reaver', 'Paper Grave'], ['raider', 'Frost X'], ['raider', 'Frost XI']) },
      ] },
    ],
    stages: [{ type: 'destroyAll', text: 'Defeat both attacks' }],
    protect: ['UNS Far Meridian'],
    radio: [
      { cue: { at: 7 }, speaker: MARSH, text: 'Aurelia is under attack. Press 4 to move between battles.' },
      { cue: { at: 32 }, speaker: 'UNS Far Meridian', text: 'They have found us at Ossian. I have six hundred wounded and a third of them are theirs.' },
      { cue: { at: 48 }, speaker: VARGA, text: 'Pick a fleet at Aurelia, press 1 and right-click Ossian. Now would be good.' },
    ],
    victory: 'Both worlds hold. Captain Renn reads the two thousand names aloud on an open channel, to both fleets. It takes three hours. Nobody fires. Then the Prelate answers with a single line: come to Cinder and say it to our faces.',
  },
  {
    id: 'remembers',
    title: 'What Cinder Remembers',
    world: CINDER,
    briefing: [
      { speaker: RENN, text: 'Some of them want to talk. The crew of Ashen Crown do not, and they are sitting over the old colony with a lance pointed at anyone who tries.' },
      { speaker: VARGA, text: 'Assemble at Aurelia, jump in together, and take Ashen Crown out. After that we find out whether there is a peace to be had.' },
    ],
    fleets: [
      { ...FIRST, fleet: 0 },
      { ...SECOND, at: { x: 100, y: 40, z: 750 }, fleet: 1 },
      { ...THIRD, at: { x: 100, y: -40, z: -750 }, fleet: 2 },
    ],
    wings: 54,
    arrivals: [
      { cue: { at: 0 }, owner: 'ascendancy', wings: 28, groups: [
        { station: CINDER, waits: true, at: { x: 500, y: 40, z: 0 }, ships: line(['dreadnought', 'Ashen Crown'], ['reaver', 'Furnace Hymn II'], ['reaver', 'Molten Creed II'], ['raider', 'Slag V'], ['raider', 'Slag VI'], ['raider', 'Slag VII']) },
        { station: CINDER, waits: true, at: { x: 400, y: 100, z: 900 }, ships: line(['reaver', 'Old Grievance'], ['reaver', 'Grey Mercy'], ['raider', 'Soot IV'], ['raider', 'Soot V'], ['raider', 'Soot VI']) },
        { station: CINDER, waits: true, at: { x: 400, y: -60, z: -900 }, ships: line(['reaver', 'Shut Door'], ['reaver', 'Ninth Bell'], ['raider', 'Soot VII'], ['raider', 'Soot VIII'], ['raider', 'Soot IX']) },
      ] },
    ],
    stages: [
      { type: 'reach', ship: 'UNS Resolute', world: CINDER, text: 'Jump Resolute and your fleets to Cinder' },
      { type: 'destroy', ship: 'Ashen Crown', text: 'Destroy Ashen Crown' },
    ],
    protect: ['UNS Resolute'],
    radio: [
      { cue: { at: 2 }, speaker: VARGA, text: 'Press G to select everyone, 1 for the system view, then right-click Cinder. We go together or not at all.' },
      { cue: { after: 0 }, speaker: 'Ashen Crown', text: 'The Union comes back to Cinder at last. Sixty years late, and armed.' },
      { cue: { after: 1 }, speaker: RENN, text: 'The others are standing down. I am sending shuttles to the surface. Admiral, there are still lights on down there.' },
    ],
    victory: 'Under the ash the first colony is intact, swept and lit, with a place laid at every table. Half the Ascendancy lays down its arms beside it. The other half follows Prelate Oras, who has waited too long for a different ending.',
  },
  {
    id: 'dominion',
    title: 'Dominion',
    world: AURELIA,
    briefing: [
      { speaker: ORAS, text: 'You offer us names on a wall. I was promised a world.' },
      { speaker: VARGA, text: 'That is every ship they have left, at all three worlds. Oras will come for Aurelia in Unbroken Vow once we are stretched thin.' },
      { speaker: RENN, text: 'Break the Vow and the rest will stop. I have talked to their captains. They are tired, Admiral. So are we.' },
    ],
    fleets: UNION,
    wings: 110,
    arrivals: [
      { cue: { at: 0 }, owner: 'ascendancy', wings: 60, groups: HOSTILES.slice(1).filter((g) => g.ships[0][1] !== 'Ashen Crown') },
      { cue: { at: 80 }, owner: 'ascendancy', wings: 26, groups: [
        { station: AURELIA, at: { x: 1700, y: 60, z: 100 }, ships: line(['dreadnought', 'Unbroken Vow'], ['reaver', 'First Witness'], ['reaver', 'Second Witness'], ['raider', 'Ember IX'], ['raider', 'Ember X'], ['raider', 'Ember XI'], ['raider', 'Ember XII']) },
        { station: AURELIA, at: { x: 1500, y: 160, z: 1100 }, ships: line(['reaver', 'Third Witness'], ['reaver', 'Fourth Witness'], ['raider', 'Ember XIII'], ['raider', 'Ember XIV']) },
      ] },
    ],
    stages: [
      { type: 'survive', seconds: 80, text: 'Hold all three worlds' },
      { type: 'destroy', ship: 'Unbroken Vow', text: 'Destroy Unbroken Vow' },
    ],
    protect: ['UNS Resolute'],
    radio: [
      { cue: { at: 3 }, speaker: VARGA, text: 'All fleets engaged. Win where you can and send what is left to Aurelia.' },
      { cue: { at: 82 }, speaker: ORAS, text: 'I was born on a ship with no windows, so that no child would see what had been taken. Look at it now.' },
      { cue: { at: 95 }, speaker: RENN, text: 'That is the Vow. Bring everyone home.' },
      { cue: { after: 1 }, speaker: RENN, text: 'All stations, cease fire. All stations. It is over.' },
    ],
    victory: 'One by one the Ascendancy ships cut their drives and turn on their lights. In the spring the lanes to Cinder open again. The Union puts two thousand names on the relay, bolted on by the people who once cut it loose. Someone at Highport asks for a radio check, and this time Cinder answers.',
  },
];
