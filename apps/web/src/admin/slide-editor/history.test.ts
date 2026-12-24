import { describe, expect, it } from 'vitest';

import { amend, record, redo, startHistory, undo } from './history.ts';

const typing = { name: 'typing', pause: 1000 };
const same = (a: string, b: string) => a === b;

describe('history', () => {
  it('goes back and forth, step by step', () => {
    const made = record(record(startHistory('a'), 'b', 0), 'c', 1);
    expect(undo(made).present).toBe('b');
    expect(undo(undo(undo(made))).present).toBe('a');
    expect(redo(undo(made)).present).toBe('c');
    expect(redo(made).present).toBe('c');
  });

  it('forgets what was undone once something else is made', () => {
    const made = record(undo(record(startHistory('a'), 'b', 0)), 'c', 1);
    expect(made.future).toEqual([]);
    expect(undo(made).present).toBe('a');
  });

  it('makes one step of a group, until a pause or another change', () => {
    const word = record(record(startHistory(''), 'x', 0, typing), 'xy', 900, typing);
    expect(undo(word).present).toBe('');
    expect(undo(record(word, 'xyz', 2000, typing)).present).toBe('xy');
    expect(undo(record(word, 'XY', 950)).present).toBe('xy');
  });

  it('starts a new step after an undo, even within the group', () => {
    const undone = undo(record(startHistory('a'), 'b', 0, typing));
    expect(undo(record(undone, 'c', 1, typing)).present).toBe('a');
  });

  it('drops a step that an amendment cancels', () => {
    const cancelled = amend(record(startHistory('a'), 'a+blank', 0), 'a', same);
    expect(cancelled.past).toEqual([]);
    const kept = amend(record(startHistory('a'), 'b+blank', 0), 'b', same);
    expect(undo(kept).present).toBe('a');
  });

  it('keeps no step for a change that changes nothing', () => {
    expect(record(startHistory('a'), 'a', 0).past).toEqual([]);
  });
});
