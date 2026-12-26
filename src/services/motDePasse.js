export const MOT_DE_PASSE_KIND = 'mot-de-passe'
export const ROUND_MS = 90_000
export const ROUNDS = [
  { need: 5, total: 9 },
  { need: 5, total: 8 },
  { need: 5, total: 7 },
  { need: 5, total: 6 },
  { need: 5, total: 5 },
]

const STATUSES = ['naming', 'lobby', 'word', 'playing', 'recap', 'finished', 'ended']

function emptyPlayer() {
  return { playerName: '', ready: false }
}

export function emptyMotDePasseState() {
  return {
    kind: MOT_DE_PASSE_KIND,
    status: 'naming',
    rev: 0,
    host: emptyPlayer(),
    guest: emptyPlayer(),
    clueGiver: '',
    roundIndex: 0,
    words: [],
    cursor: 0,
    endsAt: null,
    startedAt: null,
    roundEnd: '',
    usedWords: [],
    passes: 0,
    turns: [],
  }
}

export function cloneMotDePasseState(state) {
  return JSON.parse(JSON.stringify(state || emptyMotDePasseState()))
}

function parseWord(word) {
  const text = String(word?.text || '').trim()
  if (!text) return null
  const result = ['ok', 'fail', 'pass'].includes(word?.result) ? word.result : ''
  return { text, result }
}

export function parseMotDePasseState(invite) {
  const raw = invite?.game_state
  const base = emptyMotDePasseState()
  if (!raw || typeof raw !== 'object') return base
  const roundIndex = Number.isInteger(raw.roundIndex)
    ? Math.min(Math.max(raw.roundIndex, 0), ROUNDS.length - 1)
    : 0
  return {
    ...base,
    status: STATUSES.includes(raw.status) ? raw.status : base.status,
    rev: Number(raw.rev) || 0,
    host: {
      playerName: String(raw.host?.playerName || '').trim(),
      ready: Boolean(raw.host?.ready),
    },
    guest: {
      playerName: String(raw.guest?.playerName || '').trim(),
      ready: Boolean(raw.guest?.ready),
    },
    clueGiver: raw.clueGiver === 'host' || raw.clueGiver === 'guest' ? raw.clueGiver : '',
    roundIndex,
    words: (Array.isArray(raw.words) ? raw.words : []).map(parseWord).filter(Boolean),
    cursor: Math.max(0, Number(raw.cursor) || 0),
    endsAt: raw.endsAt || null,
    startedAt: raw.startedAt || null,
    roundEnd: ['success', 'impossible', 'time'].includes(raw.roundEnd) ? raw.roundEnd : '',
    usedWords: Array.isArray(raw.usedWords) ? raw.usedWords.map((word) => String(word)) : [],
    passes: Number(raw.passes) === 1 ? 1 : 0,
    turns: parseTurns(raw.turns),
  }
}

function parseTurns(turns) {
  if (!Array.isArray(turns)) return []
  return turns
    .map((turn) => {
      const role = turn?.role === 'host' || turn?.role === 'guest' ? turn.role : ''
      if (!role) return null
      const roundIndex = Number.isInteger(turn.roundIndex)
        ? Math.min(Math.max(turn.roundIndex, 0), ROUNDS.length - 1)
        : 0
      return { role, roundIndex, completed: Boolean(turn.completed) }
    })
    .filter(Boolean)
    .slice(0, 2)
}

export function motDePasseStateKey(state) {
  const copy = cloneMotDePasseState(state)
  delete copy.rev
  return JSON.stringify(copy)
}

export function roundRule(state) {
  const index = Math.min(Math.max(Number(state?.roundIndex) || 0, 0), ROUNDS.length - 1)
  return ROUNDS[index]
}

export function tally(words) {
  const counts = { ok: 0, fail: 0, pass: 0, judged: 0, missed: 0 }
  for (const word of words || []) {
    if (word?.result === 'ok') counts.ok += 1
    else if (word?.result === 'fail') counts.fail += 1
    else if (word?.result === 'pass') counts.pass += 1
  }
  counts.judged = counts.ok + counts.fail + counts.pass
  counts.missed = counts.fail + counts.pass
  return counts
}

export function bothNamed(state) {
  return Boolean(state?.host?.playerName?.trim() && state?.guest?.playerName?.trim())
}

export function bothReady(state) {
  return Boolean(state?.host?.ready && state?.guest?.ready)
}

export function otherRole(role) {
  return role === 'host' ? 'guest' : 'host'
}

export function withPlayerName(state, role, name) {
  const next = cloneMotDePasseState(state)
  if (role !== 'host' && role !== 'guest') return next
  next[role].playerName = String(name || '').trim()
  if (bothNamed(next) && next.status === 'naming') next.status = 'lobby'
  return next
}

export function withReady(state, role, ready) {
  const next = cloneMotDePasseState(state)
  if (next.status !== 'lobby' || (role !== 'host' && role !== 'guest')) return next
  next[role].ready = Boolean(ready)
  return next
}

export function dealRound(state, words) {
  const next = cloneMotDePasseState(state)
  next.status = 'word'
  next.words = (words || []).filter(Boolean).map((text) => ({ text: String(text), result: '' }))
  next.cursor = 0
  next.endsAt = null
  next.startedAt = null
  next.roundEnd = ''
  next.host.ready = false
  next.guest.ready = false
  const known = new Set(next.usedWords || [])
  for (const word of next.words) known.add(word.text)
  next.usedWords = [...known]
  return next
}

export function startRoundTimer(state, now = Date.now()) {
  const next = cloneMotDePasseState(state)
  if (next.status !== 'word') return next
  next.status = 'playing'
  next.startedAt = new Date(now).toISOString()
  next.endsAt = new Date(now + ROUND_MS).toISOString()
  return next
}

function closeRound(state, roundEnd) {
  const next = state
  next.status = 'recap'
  next.roundEnd = roundEnd
  next.endsAt = null
  return next
}

export function judgeWord(state, result) {
  const next = cloneMotDePasseState(state)
  if (next.status !== 'playing') return next
  if (!['ok', 'fail', 'pass'].includes(result)) return next
  const word = next.words[next.cursor]
  if (!word || word.result) return next
  word.result = result
  const { need, total } = roundRule(next)
  const counts = tally(next.words)
  if (counts.ok >= need) return closeRound(next, 'success')
  if (counts.ok + (total - counts.judged) < need) return closeRound(next, 'impossible')
  if (next.cursor + 1 >= next.words.length) return closeRound(next, 'impossible')
  next.cursor += 1
  return next
}

export function expireRound(state, now = Date.now()) {
  const next = cloneMotDePasseState(state)
  if (next.status !== 'playing' || !next.endsAt) return next
  if (new Date(next.endsAt).getTime() > now) return next
  return closeRound(next, 'time')
}

export function advanceAfterRecap(state, words) {
  if (state?.status !== 'recap') return cloneMotDePasseState(state)
  const next = cloneMotDePasseState(state)
  const last = next.roundIndex >= ROUNDS.length - 1
  const turnOver = next.roundEnd !== 'success' || last
  if (turnOver) {
    next.turns = [
      ...(next.turns || []),
      {
        role: next.clueGiver,
        roundIndex: next.roundIndex,
        completed: next.roundEnd === 'success' && last,
      },
    ].slice(0, 2)
  }
  if (turnOver && next.passes >= 1) {
    next.status = 'finished'
    next.endsAt = null
    next.startedAt = null
    return next
  }
  if (!turnOver) {
    next.roundIndex += 1
  } else {
    next.clueGiver = otherRole(next.clueGiver)
    next.roundIndex = 0
    next.passes = 1
  }
  return dealRound(next, words)
}

export function restartMotDePasse(state) {
  const next = emptyMotDePasseState()
  next.status = bothNamed(state) ? 'lobby' : 'naming'
  next.host.playerName = state?.host?.playerName || ''
  next.guest.playerName = state?.guest?.playerName || ''
  return next
}

export function endMotDePasseState(state) {
  const next = cloneMotDePasseState(state)
  next.status = 'ended'
  next.host.ready = false
  next.guest.ready = false
  return next
}
