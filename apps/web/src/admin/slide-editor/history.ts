/** What was made, step by step, to go back and forth in it. */
export interface History<T> {
  past: readonly T[];
  present: T;
  future: readonly T[];
  /** The step still being made: changes of the same group join it. */
  open?: { group: string; at: number };
}

/** Steps kept, at most. */
const MAX_STEPS = 100;

/** Changes that make one step, like the letters of a word or the moves of one drag. */
export interface StepGroup {
  name: string;
  /** The pause, in milliseconds, after which the next change starts a new step. */
  pause: number;
}

export function startHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}

/** A change made at `at` (milliseconds), as a new step unless it continues the last one. */
export function record<T>(history: History<T>, next: T, at: number, group?: StepGroup): History<T> {
  if (next === history.present) {
    return history;
  }
  const continues =
    group !== undefined &&
    history.open?.group === group.name &&
    at - history.open.at <= group.pause;
  return {
    past: continues ? history.past : [...history.past, history.present].slice(-MAX_STEPS),
    present: next,
    future: [],
    ...(group !== undefined && { open: { group: group.name, at } }),
  };
}

/**
 * A change that is no step of its own, such as dropping a text left blank. When it brings back
 * the step before, that step goes: undoing it would seem to do nothing.
 */
export function amend<T>(
  history: History<T>,
  next: T,
  isSame: (a: T, b: T) => boolean,
): History<T> {
  const previous = history.past.at(-1);
  return {
    ...history,
    present: next,
    past:
      previous !== undefined && isSame(previous, next) ? history.past.slice(0, -1) : history.past,
  };
}

export function undo<T>({ past, present, future }: History<T>): History<T> {
  const previous = past.at(-1);
  return previous === undefined
    ? { past, present, future }
    : { past: past.slice(0, -1), present: previous, future: [present, ...future] };
}

export function redo<T>({ past, present, future }: History<T>): History<T> {
  const [next, ...later] = future;
  return next === undefined
    ? { past, present, future }
    : { past: [...past, present], present: next, future: later };
}
