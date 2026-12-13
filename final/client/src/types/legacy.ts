// Shared loose types for UI code ported from the old React JS app (legacy/frontend-js).
// API payloads in the ported pages are still untyped objects; give them a real interface
// when a page is reworked. The `any` here is deliberate and limited to this alias.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type LooseRecord = Record<string, any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type LooseFn = (...args: any[]) => any;
