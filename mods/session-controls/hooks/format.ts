/** 160000 -> `160k`, 1000000 -> `1M`. */
export const formatTokens = (tokens: number): string =>
  tokens >= 1_000_000 && tokens % 100_000 === 0
    ? `${tokens / 1_000_000}M`
    : `${Math.round(tokens / 1000)}k`

/**
 * The Compact threshold as `<tokens> (compacts at ~<tokens - buffer>)`, e.g.
 * `400k (compacts at ~367k)`. The buffer is Claude Code's own, read from the
 * window in force, and applied to unpicked options as an estimate. Without a
 * buffer (Autocompact off, or none reported) it is just `<tokens>`.
 */
export const formatThreshold = (tokens: number, buffer?: number): string =>
  buffer !== undefined && tokens - buffer > 0
    ? `${formatTokens(tokens)} (compacts at ~${formatTokens(tokens - buffer)})`
    : formatTokens(tokens)

export const formatOnOff = (isOn: boolean): string => (isOn ? 'ON' : 'OFF')

/** A Locked control: its label, a lock and the reason, as one line. */
export const formatLocked = (label: string, reason: string): string =>
  `${label} 🔒 ${reason}`
