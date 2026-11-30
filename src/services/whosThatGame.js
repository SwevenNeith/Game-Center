import {
  COUNTDOWN_MS,
  compactRound,
  emptyStats,
  statsFromRounds,
  WHOS_THAT_KIND,
} from './whosThatPokemon.js'

function emptyPlayer() {
  return {
    playerName: '',
    ready: false,
    ...emptyStats(),
    rounds: [],
    finished: false,
  }
}

export function emptyWhosThatState() {
  return {
    kind: WHOS_THAT_KIND,
    status: 'naming',
    durationSeconds: 60,
    samePokemon: true,
    seed: '',
    countdownAt: null,
    startedAt: null,
    endsAt: null,
    matchSaved: false,
    rev: 0,
    host: emptyPlayer(),
    guest: emptyPlayer(),
  }
}

export function cloneWhosThatState(state) {
  return JSON.parse(JSON.stringify(state || emptyWhosThatState()))
}

export function parseWhosThatState(invite) {
  const raw = invite?.game_state
  const base = emptyWhosThatState()
  if (!raw || typeof raw !== 'object') return base
  return {
    ...base,
    status: raw.status || base.status,
    durationSeconds: Number(raw.durationSeconds) > 0 ? Number(raw.durationSeconds) : 60,
    samePokemon: raw.samePokemon !== false,
    seed: raw.seed || '',
    countdownAt: raw.countdownAt || null,
    startedAt: raw.startedAt || null,
    endsAt: raw.endsAt || null,
    matchSaved: Boolean(raw.matchSaved),
    rev: Number(raw.rev) || 0,
    host: { ...emptyPlayer(), ...(raw.host || {}) },
    guest: { ...emptyPlayer(), ...(raw.guest || {}) },
  }
}

export function whosThatStateKey(state) {
  const copy = cloneWhosThatState(state)
  delete copy.rev
  return JSON.stringify(copy)
}

export function nextCursor(rounds) {
  if (!rounds?.length) return 0
  let max = -1
  let hasIndex = false
  for (const round of rounds) {
    if (Number.isInteger(round?.index)) {
      hasIndex = true
      if (round.index > max) max = round.index
    }
  }
  return hasIndex ? max + 1 : rounds.length
}

function storedRound(round, position, previous) {
  const stored = compactRound(round, round)
  stored.index = Number.isInteger(round?.index) ? round.index : position
  if (round?.accepted || previous?.accepted) stored.accepted = true
  return stored
}

function priorRound(previous, round) {
  return (previous || []).find((item) => {
    if (Number.isInteger(round.index) && Number.isInteger(item?.index)) {
      return item.index === round.index && item.id === round.id
    }
    return item?.id && item.id === round.id && !Number.isInteger(round.index)
  })
}

export function syncPlayerRounds(state, role, localRounds) {
  const next = cloneWhosThatState(state)
  if (!next[role]) return next
  const previous = next[role].rounds || []
  const rounds = (localRounds || [])
    .map((round, position) => storedRound(round, position, priorRound(previous, round)))
    .sort((a, b) => a.index - b.index)
  next[role].rounds = rounds
  const totals = statsFromRounds(rounds)
  next[role].points = totals.points
  next[role].correct = totals.correct
  next[role].wrong = totals.wrong
  return next
}

export function isWhosThatEnded(state) {
  return state?.status === 'ended'
}

export function bothNamed(state) {
  return Boolean(state?.host?.playerName?.trim() && state?.guest?.playerName?.trim())
}

export function bothReady(state) {
  return Boolean(state?.host?.ready && state?.guest?.ready)
}

export function withPlayerName(state, role, name) {
  const next = cloneWhosThatState(state)
  if (!next[role]) return next
  next[role].playerName = String(name || '').trim()
  if (bothNamed(next) && next.status === 'naming') next.status = 'lobby'
  return next
}

export function withDuration(state, seconds) {
  const next = cloneWhosThatState(state)
  if (next.status !== 'naming' && next.status !== 'lobby') return next
  next.durationSeconds = Number(seconds) || 60
  next.host.ready = false
  next.guest.ready = false
  return next
}

export function withSamePokemon(state, enabled) {
  const next = cloneWhosThatState(state)
  if (next.status !== 'naming' && next.status !== 'lobby') return next
  next.samePokemon = Boolean(enabled)
  next.host.ready = false
  next.guest.ready = false
  return next
}

export function withReady(state, role, ready) {
  const next = cloneWhosThatState(state)
  if (next.status !== 'lobby' || !next[role]) return next
  next[role].ready = Boolean(ready)
  return next
}

export function beginCountdown(state, now = Date.now()) {
  const next = cloneWhosThatState(state)
  if (next.status !== 'lobby' || !bothReady(next) || !bothNamed(next)) return next
  next.status = 'countdown'
  next.countdownAt = new Date(now).toISOString()
  next.seed = next.seed || crypto.randomUUID()
  return next
}

export function countdownLeft(state, now = Date.now()) {
  if (state?.status !== 'countdown' || !state.countdownAt) return 0
  const elapsed = now - new Date(state.countdownAt).getTime()
  return Math.max(0, COUNTDOWN_MS - elapsed)
}

export function countdownDigit(state, now = Date.now()) {
  const left = countdownLeft(state, now)
  if (left <= 0) return 0
  return Math.max(1, Math.ceil(left / 1000))
}

export function beginPlaying(state, now = Date.now()) {
  const next = cloneWhosThatState(state)
  if (next.status !== 'countdown') return next
  const start = now
  next.status = 'playing'
  next.startedAt = new Date(start).toISOString()
  next.endsAt = new Date(start + next.durationSeconds * 1000).toISOString()
  next.host.ready = true
  next.guest.ready = true
  return next
}

export function remainingMsFromState(state, now = Date.now()) {
  if (!state?.endsAt) return 0
  return Math.max(0, new Date(state.endsAt).getTime() - now)
}

export function setRoundAccepted(state, role, key, accepted) {
  const next = cloneWhosThatState(state)
  const player = next[role]
  if (!player) return next
  const rounds = [...(player.rounds || [])]
  const at = rounds.findIndex((round) => {
    if (!round || round.ok) return false
    if (Number.isInteger(key?.index) && Number.isInteger(round.index)) {
      return round.index === key.index && round.id === Number(key.id)
    }
    return round.id === Number(key.id)
  })
  if (at < 0) return next
  const round = { ...rounds[at], accepted: Boolean(accepted) }
  if (!round.accepted) delete round.accepted
  rounds[at] = round
  player.rounds = rounds
  const totals = statsFromRounds(rounds)
  player.points = totals.points
  player.correct = totals.correct
  player.wrong = totals.wrong
  return next
}

export function recordPlayerRound(state, role, round) {
  const existing = state?.[role]?.rounds || []
  const index = Number.isInteger(round?.index) ? round.index : existing.length
  const without = existing.filter((item) => item?.index !== index)
  return syncPlayerRounds(state, role, [...without, { ...round, index }])
}

export function markPlayerFinished(state, role) {
  const next = cloneWhosThatState(state)
  if (!next[role] || next.status === 'ended') return next
  next[role].finished = true
  if (next.host.finished && next.guest.finished && next.status === 'playing') {
    next.status = 'done'
  }
  return next
}

export function finishWhosThatState(state) {
  const next = cloneWhosThatState(state)
  next.status = 'done'
  next.host.finished = true
  next.guest.finished = true
  return next
}

export function markMatchSaved(state) {
  const next = cloneWhosThatState(state)
  next.matchSaved = true
  return next
}

export function restartWhosThatState(state) {
  const next = emptyWhosThatState()
  next.status = 'lobby'
  next.durationSeconds = state?.durationSeconds || 60
  next.samePokemon = state?.samePokemon !== false
  next.host.playerName = state?.host?.playerName || ''
  next.guest.playerName = state?.guest?.playerName || ''
  return next
}

export function endWhosThatState(state) {
  const next = cloneWhosThatState(state)
  next.status = 'ended'
  next.host.ready = false
  next.guest.ready = false
  return next
}
