export const MOT_DE_PASSE_KIND = 'mot-de-passe'

function emptyPlayer() {
  return { playerName: '' }
}

export function emptyMotDePasseState() {
  return {
    kind: MOT_DE_PASSE_KIND,
    status: 'naming',
    rev: 0,
    host: emptyPlayer(),
    guest: emptyPlayer(),
  }
}

export function cloneMotDePasseState(state) {
  return JSON.parse(JSON.stringify(state || emptyMotDePasseState()))
}

export function parseMotDePasseState(invite) {
  const raw = invite?.game_state
  const base = emptyMotDePasseState()
  if (!raw || typeof raw !== 'object') return base
  return {
    ...base,
    status: raw.status || base.status,
    rev: Number(raw.rev) || 0,
    host: { ...emptyPlayer(), playerName: String(raw.host?.playerName || '').trim() },
    guest: { ...emptyPlayer(), playerName: String(raw.guest?.playerName || '').trim() },
  }
}

export function motDePasseStateKey(state) {
  const copy = cloneMotDePasseState(state)
  delete copy.rev
  return JSON.stringify(copy)
}

export function bothNamed(state) {
  return Boolean(state?.host?.playerName?.trim() && state?.guest?.playerName?.trim())
}

export function withPlayerName(state, role, name) {
  const next = cloneMotDePasseState(state)
  if (role !== 'host' && role !== 'guest') return next
  next[role].playerName = String(name || '').trim()
  if (bothNamed(next) && next.status === 'naming') next.status = 'lobby'
  return next
}

export function endMotDePasseState(state) {
  const next = cloneMotDePasseState(state)
  next.status = 'ended'
  return next
}
