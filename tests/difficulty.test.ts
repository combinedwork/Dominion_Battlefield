import { describe, expect, it } from 'vitest';
import { parseProgress } from '../src/app/progress';
import { ENEMY, PLAYER, RULES } from '../src/config/definitions';
import { LEVELS } from '../src/config/difficulty';
import type { Difficulty } from '../src/config/difficulty';
import { World } from '../src/sim/World';
import { CAMPAIGN, SKIRMISH } from '../src/story/campaign';
import { FIELD, run } from './helpers';

const climbs = (list: number[]): void => list.slice(1).forEach((v, i) => expect(v).toBeGreaterThan(list[i]));
const each = <T>(fn: (l: Difficulty) => T): T[] => LEVELS.map(fn);
const open = (l: Difficulty, m = SKIRMISH): World => new World(m, RULES.mapSize, l);

describe('difficulty', () => {
  it('changes the enemy in the field and what the player starts with, never the player\'s own troops', () => {
    const worlds = each((l) => open(l));
    climbs(worlds.map((w) => w.units(ENEMY).length));
    climbs(worlds.map((w) => -w.money));
    climbs(worlds.map((w) => -w.supply.ammo));
    expect(new Set(worlds.map((w) => w.units(PLAYER).length)).size).toBe(1);
  });

  it('leaves Normal just as the missions are written, and is the default', () => {
    const w = new World(SKIRMISH);
    expect(w.difficulty).toBe('normal');
    expect(w.money).toBe(SKIRMISH.money);
    expect(w.units()).toHaveLength(SKIRMISH.forces.flatMap((f) => f.units).reduce((n, [, c]) => n + c, 0));
  });

  it('sends bigger raids more often', () => {
    const raids = each((l) => {
      const w = open(l, { ...FIELD, raids: [{ cue: { at: 1 }, every: 20, from: 'enemy', units: [['raider', 10]] }] });
      const sizes: number[] = [];
      w.events.on('raid', ({ size }) => sizes.push(size));
      const times: number[] = [];
      w.events.on('raid', () => times.push(w.time));
      run(w, 40, () => times.length > 1);
      return { size: sizes[0], gap: times[1] - times[0] };
    });
    climbs(raids.map((r) => r.size));
    climbs(raids.map((r) => -r.gap));
  });

  it('makes the enemy hit harder, but not the player', () => {
    const hits = each((l) => {
      const w = open(l, FIELD);
      const ours = w.addUnit('tank', PLAYER, 60, 60);
      const theirs = w.addUnit('ravager', ENEMY, 63, 60);
      ours.hp = ours.maxHp = theirs.hp = theirs.maxHp = 1e6;
      const got = { ours: 0, theirs: 0 };
      w.events.on('damaged', ({ entity, damage }) => {
        if (entity === ours) got.ours ||= damage;
        if (entity === theirs) got.theirs ||= damage;
      });
      run(w, 8, () => !!got.ours && !!got.theirs);
      return got;
    });
    climbs(hits.map((h) => h.ours));
    expect(new Set(hits.map((h) => h.theirs)).size).toBe(1);
  });

  it('goes easier where nothing can be rebuilt', () => {
    expect(open('brutal', CAMPAIGN[0]).level.damage).toBeLessThan(open('brutal').level.damage);
    expect(open('easy', CAMPAIGN[0]).level.damage).toBe(open('easy').level.damage);
  });

  it('keeps progress saved before there were levels, and ignores nonsense', () => {
    expect([...parseProgress(['ground-1', 4])]).toEqual([['ground-1', 'normal']]);
    expect([...parseProgress({ a: 'hard', b: 'silly' })]).toEqual([['a', 'hard']]);
    expect(parseProgress(null).size).toBe(0);
    expect(parseProgress('x').size).toBe(0);
  });
});
