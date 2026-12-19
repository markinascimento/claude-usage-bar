export type Limit = { kind: string; percentUsed: number; resetsAt?: string }

export type Snapshot = {
  ctxTokens?: number
  ctxWindow: number
  ctxPercent?: number
  limits: Limit[]
}

export type Info = {
  model?: string
  costUsd?: number
  cacheHit?: number
  startedAt?: number
  cwd?: string
  branch?: string
}

declare module 'claude-code' {
  interface PluginState {
    'usage-bar': { snapshot: Shaped<Snapshot | null>; now: number; info: Shaped<Info> }
  }
}
