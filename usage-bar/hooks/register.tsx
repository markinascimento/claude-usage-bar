import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { Info, Limit, Snapshot } from '../types'

const snapshot = atom({ plugin: 'usage-bar', key: 'snapshot' } as const, null, {
  shape: 'snapshot-1',
})
const nowAtom = atom({ plugin: 'usage-bar', key: 'now' } as const, 0)
const infoAtom = atom({ plugin: 'usage-bar', key: 'info' } as const, {}, { shape: 'info-1' })

const BAR = 8

const STRINGS = {
  en: {
    day: 'day',
    week: 'week',
    waiting: 'waiting for data…',
    now: 'now',
    runsOut: '⚠ out in ~',
    dayName: '5-hour',
    weekName: 'weekly',
    limitAt: (name: string, p: number) => `${name} limit at ${p}%`,
    money: (usd: number) => `~$${usd.toFixed(2)}`,
  },
  pt: {
    day: 'dia',
    week: 'sem',
    waiting: 'aguardando dados…',
    now: 'agora',
    runsOut: '⚠ esgota ~',
    dayName: 'diário (5h)',
    weekName: 'semanal',
    limitAt: (name: string, p: number) => `Limite ${name} em ${p}%`,
    money: (usd: number) => `~US$ ${usd.toFixed(2).replace('.', ',')}`,
  },
}
type Strings = (typeof STRINGS)['en']
const WARN_AT = 90
const WINDOW_MS: Record<string, number> = {
  five_hour: 5 * 3_600_000,
  seven_day: 7 * 86_400_000,
}

function bar(percent: number): string {
  const filled = Math.max(0, Math.min(BAR, Math.round((percent / 100) * BAR)))
  return '▰'.repeat(filled) + '▱'.repeat(BAR - filled)
}

function level(percent: number) {
  if (percent >= 85) return 'error' as const
  if (percent >= 60) return 'warning' as const
  return 'success' as const
}

function tokens(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`
  if (n >= 1000) return `${Math.round(n / 1000)}k`
  return `${n}`
}

function duration(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60_000))
  const d = Math.floor(min / 1440)
  const h = Math.floor((min % 1440) / 60)
  const m = min % 60
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h${String(m).padStart(2, '0')}m`
  return `${m}m`
}

function countdown(resetsAt: string | undefined, now: number, t: Strings): string {
  if (!resetsAt) return ''
  const ms = Date.parse(resetsAt) - now
  if (!Number.isFinite(ms)) return ''
  if (ms <= 0) return `↻ ${t.now}`
  return `↻ ${duration(ms)}`
}

// Ritmo: projeta o uso no fim da janela mantendo a taxa atual.
// Retorna null quando ainda é cedo demais para projetar.
function pace(l: Limit, now: number, t: Strings): { ok: boolean; text: string } | null {
  const windowMs = WINDOW_MS[l.kind]
  if (!windowMs || !l.resetsAt) return null
  const remaining = Date.parse(l.resetsAt) - now
  if (!Number.isFinite(remaining) || remaining <= 0) return null
  const elapsed = windowMs - remaining
  if (elapsed < windowMs * 0.05 || l.percentUsed <= 0) return { ok: true, text: '✓' }
  const rate = l.percentUsed / elapsed // % por ms
  const toFull = (100 - l.percentUsed) / rate
  if (toFull >= remaining) return { ok: true, text: '✓' }
  return { ok: false, text: `${t.runsOut}${duration(toFull)}` }
}

function shortModel(m: string): string {
  return m
    .replace(/\[.*\]$/, '')
    .replace(/^claude-/, '')
    .replace(/-(\d+)-(\d+)$/, ' $1.$2')
    .replace(/-(\d+)$/, ' $1')
}

function shortPath(p: string): string {
  return p.replace(/^\/(home|Users)\/[^/]+/, '~')
}

function toSnapshot(context: SessionContextUsage, rateLimits: SessionRateLimit[]): Snapshot {
  return {
    ctxTokens: context.tokens,
    ctxWindow: context.window,
    ctxPercent: context.percent,
    limits: rateLimits.map(r => ({ kind: r.kind, percentUsed: r.percentUsed, resetsAt: r.resetsAt })),
  }
}

async function refreshInfo($: EngineInterface) {
  const usage = await $.session.usage()
  const model = await $.session.model()
  const cwd = await $.session.cwd()
  let branch: string | undefined
  try {
    const r = await $.process.run(['git', 'rev-parse', '--abbrev-ref', 'HEAD'], { cwd, timeoutMs: 3000 })
    if (r.exitCode === 0) branch = r.stdout.trim() || undefined
  } catch {
    branch = undefined
  }
  await update($, infoAtom, prev => ({
    ...prev,
    model,
    cwd,
    branch,
    startedAt: usage.startedAt,
    costUsd: usage.cost?.usd,
  }))
}

export const register: Register = (on, options) => {
  const t: Strings = options.language === 'pt' ? STRINGS.pt : STRINGS.en
  const warned = new Set<string>()

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    const usage = await $.session.usage()
    await update($, snapshot, () => toSnapshot(usage.context, usage.rateLimits))
    const ts = await $.clock.now()
    await update($, nowAtom, () => ts)
    await refreshInfo($)
    $.clock.every(60_000, () => {
      void $.clock.now().then(n => update($, nowAtom, () => n))
    })
    return result
  })

  on('session.measure', async ($, e, next) => {
    const snap = toSnapshot(e.context, e.rateLimits)
    await update($, snapshot, () => snap)
    const ts = await $.clock.now()
    await update($, nowAtom, () => ts)
    const cost = e.cost?.usd
    if (cost !== undefined) await update($, infoAtom, prev => ({ ...prev, costUsd: cost }))
    for (const l of snap.limits) {
      const id = `${l.kind}@${l.resetsAt ?? ''}`
      if (l.percentUsed >= WARN_AT && !warned.has(id)) {
        warned.add(id)
        const name = l.kind === 'five_hour' ? t.dayName : l.kind === 'seven_day' ? t.weekName : l.kind
        $.ui.toast(t.limitAt(name, Math.round(l.percentUsed)))
      }
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const u = e.usage
    if (u) {
      const total = u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens
      if (total > 0) {
        const hit = Math.round((u.cache_read_input_tokens / total) * 100)
        await update($, infoAtom, prev => ({ ...prev, cacheHit: hit }))
      }
    }
    await refreshInfo($)
    return next(e)
  })

  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    if (e.props.maxRows < 1 || e.props.isManaged) return next(e)

    const { Box, Text } = $.ui.resolve(e)
    const snap = await read($, snapshot)
    const info = await read($, infoAtom)
    const now = (await read($, nowAtom)) || (await $.clock.now())

    const sep = <Text dimColor>   │   </Text>

    const ctx = (() => {
      if (!snap || snap.ctxPercent === undefined) {
        return <Text dimColor>◔ ctx {t.waiting}</Text>
      }
      const p = snap.ctxPercent
      return (
        <Text>
          <Text dimColor>◔ ctx </Text>
          <Text color={level(p)}>{bar(p)} {p}%</Text>
          <Text dimColor> {tokens(snap.ctxTokens ?? 0)}/{tokens(snap.ctxWindow)}</Text>
        </Text>
      )
    })()

    const limit = (kind: string, icon: string, label: string) => {
      const l = snap?.limits.find(x => x.kind === kind)
      if (!l) return <Text dimColor>{icon} {label} {t.waiting}</Text>
      const p = Math.round(l.percentUsed)
      const cd = countdown(l.resetsAt, now, t)
      const pc = pace(l, now, t)
      return (
        <Text>
          <Text dimColor>{icon} {label} </Text>
          <Text color={level(p)}>{bar(p)} {p}%</Text>
          {cd && <Text dimColor> {cd}</Text>}
          {pc && <Text color={pc.ok ? 'success' : 'warning'}> {pc.text}</Text>}
        </Text>
      )
    }

    const parts: string[] = []
    if (info.model) parts.push(shortModel(info.model))
    if (info.costUsd !== undefined) parts.push(t.money(info.costUsd))
    if (info.cacheHit !== undefined) parts.push(`cache ${info.cacheHit}%`)
    if (info.startedAt) parts.push(`⏲ ${duration(now - info.startedAt)}`)
    if (info.cwd) parts.push(info.branch ? `${shortPath(info.cwd)} ⎇ ${info.branch}` : shortPath(info.cwd))

    const room = e.props.maxRows
    const extra = e.props.text && room > 2

    return (
      <Box flexDirection="column">
        {extra && <Text wrap="truncate-end">{e.props.text}</Text>}
        <Text wrap="truncate-end">
          <Text> </Text>
          {ctx}
          {sep}
          {limit('five_hour', '⏱', t.day)}
          {sep}
          {limit('seven_day', '◷', t.week)}
        </Text>
        {room > 1 && parts.length > 0 && (
          <Text dimColor wrap="truncate-end"> {parts.join(' · ')}</Text>
        )}
      </Box>
    )
  })
}
