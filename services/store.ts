import { useSyncExternalStore } from "react";

// A value shared between screens. Components re-render only when what they read changes.
export function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  return {
    get: () => value,
    set(next: T) {
      if (Object.is(next, value)) return;
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe,
    // read must return a primitive or something that keeps its identity.
    use<R>(read: (value: T) => R): R {
      const snapshot = () => read(value);
      return useSyncExternalStore(subscribe, snapshot, snapshot);
    },
  };
}
