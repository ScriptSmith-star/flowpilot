"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** Hydration-safe client detection without a cascading state update in an effect. */
export function useHydrated() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}
