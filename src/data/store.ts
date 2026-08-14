import type { AtlasState } from "../core/types";

const state: AtlasState = {
  status: "idle",
  tasks: [],
  events: [],
};

export function loadState(): AtlasState {
  return structuredClone(state);
}

export function saveState(nextState: AtlasState): void {
  state.status = nextState.status;
  state.tasks.length = 0;
  state.tasks.push(...nextState.tasks);
  state.events.length = 0;
  state.events.push(...nextState.events);
}

export function clearState(): void {
  state.status = "idle";
  state.tasks.length = 0;
  state.events.length = 0;
}
