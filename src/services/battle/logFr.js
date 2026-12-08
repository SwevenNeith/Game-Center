import { toID } from './showdownIds.js'

function nameOf(sets, ident, fallback) {
  const nick = String(ident || '').split(': ').pop()
  const found =
    (sets || []).find((set) => set.species === nick || set.name === nick) ||
    (sets || []).find((set) => toID(set.species) === toID(nick) || toID(set.slug) === toID(nick) || toID(set.name) === toID(nick))
  return found?.name || fallback || nick
}

function moveName(sets, move, ident) {
  const set = (sets || []).find((item) => ident && String(ident).includes(item.species))
  const found = (set?.moves || []).find((entry) => entry.showdown === move || entry.name === move || toID(entry.slug) === toID(move))
  if (found) return found.name
  for (const item of sets || []) {
    const match = (item.moves || []).find((entry) => toID(entry.slug) === toID(move) || entry.showdown === move)
    if (match) return match.name
  }
  return move
}

function identKey(side, ident) {
  const nick = String(ident || '').split(': ').pop()
  return `${side}:${toID(nick)}`
}

function parseHpStatus(raw) {
  const text = String(raw || '').trim()
  if (!text) return null
  if (/^fnt\b/i.test(text) || /^0\b.*\bfnt\b/i.test(text)) {
    return { hp: 0, max: null, fainted: true }
  }
  const frac = text.match(/^(\d+)\s*\/\s*(\d+)/)
  if (frac) {
    const hp = Number(frac[1])
    const max = Number(frac[2])
    return { hp, max, fainted: hp <= 0 || /\bfnt\b/i.test(text) }
  }
  return null
}

function findSet(sets, ident, species) {
  const keys = [ident, species]
    .filter(Boolean)
    .map((value) => toID(String(value).split(': ').pop().split(',')[0]))
  return (
    (sets || []).find((set) => keys.includes(toID(set.species))) ||
    (sets || []).find((set) => keys.includes(toID(set.slug))) ||
    (sets || []).find((set) => keys.includes(toID(set.name))) ||
    null
  )
}

const STATUS_FR = {
  par: 'paralysé',
  brn: 'brûlé',
  psn: 'empoisonné',
  tox: 'gravement empoisonné',
  slp: 'endormi',
  frz: 'gelé',
}

function findStatRow(stats, ident, species) {
  const keys = [ident, species]
    .filter(Boolean)
    .map((value) => toID(String(value).split(': ').pop()))
  return (
    stats.find((item) => keys.includes(toID(item.species))) ||
    stats.find((item) => keys.includes(toID(item.slug))) ||
    stats.find((item) => keys.includes(toID(item.name))) ||
    null
  )
}

export function parseBattleLog(rawLog, { hostSets, guestSets, keepEvents = true } = {}) {
  const lines = String(rawLog || '').split('\n')
  const events = []
  const hostStats = (hostSets || []).map((set) => ({
    species: set.species,
    name: set.name,
    slug: set.slug,
    kos: 0,
    sent: 0,
    damage: 0,
  }))
  const guestStats = (guestSets || []).map((set) => ({
    species: set.species,
    name: set.name,
    slug: set.slug,
    kos: 0,
    sent: 0,
    damage: 0,
  }))
  const hp = {}
  const maxHp = {}
  const active = { p1: null, p2: null }
  const partySlot = (set) => ({
    keys: [...new Set([set?.species, set?.slug, set?.name].map((value) => toID(value)).filter(Boolean))],
    fainted: false,
  })
  const party = {
    p1: (hostSets || []).map(partySlot),
    p2: (guestSets || []).map(partySlot),
  }
  let winner = 'tie'
  let turns = 0
  let lastAttacker = null
  let notes = []

  const snapMon = (mon) =>
    mon
      ? {
          name: mon.name,
          id: mon.id ?? null,
          art: mon.art || '',
          hp: mon.hp ?? 0,
          max: mon.max || 1,
        }
      : null
  const snapshot = () => ({
    host: snapMon(active.p1),
    guest: snapMon(active.p2),
    hostParty: party.p1.map((slot) => slot.fainted),
    guestParty: party.p2.map((slot) => slot.fainted),
  })
  const markFainted = (side, ident, species) => {
    const keys = [ident, species]
      .filter(Boolean)
      .map((value) => toID(String(value).split(': ').pop().split(',')[0]))
    const slots = party[side] || []
    const slot = slots.find((item) => !item.fainted && item.keys.some((key) => keys.includes(key)))
    if (slot) {
      slot.fainted = true
      return
    }
    const blank = slots.find((item) => !item.fainted && !item.keys.length)
    if (blank) blank.fainted = true
  }
  const pushEvent = (kind, text) => {
    if (!keepEvents) return
    events.push({ kind, text, turn: turns, ...snapshot() })
  }
  const remember = (text) => {
    if (keepEvents) notes.push(text)
  }
  const flushNotes = () => {
    if (!notes.length) return
    const text = notes.join(' ')
    notes = []
    pushEvent('effect', text)
  }
  const withNotes = (text) => {
    if (!notes.length) return text
    const prefix = notes.join(' ')
    notes = []
    return `${prefix} ${text}`
  }
  const place = (side, ident, species, parsed) => {
    const sets = side === 'p1' ? hostSets : guestSets
    const found = findSet(sets, ident, species)
    const max = parsed?.max || parsed?.hp || active[side]?.max || 1
    active[side] = {
      name: nameOf(sets, ident, species),
      id: found?.pokemonId || found?.id || null,
      art: found?.artwork || '',
      hp: parsed?.fainted ? 0 : (parsed?.hp ?? max),
      max,
    }
  }

  const statsOf = (side) => (side === 'p1' ? hostStats : guestStats)
  const bump = (side, ident, field, amount = 1, species = '') => {
    const row = findStatRow(statsOf(side), ident, species)
    if (row) row[field] += amount
  }

  for (const line of lines) {
    const poke = line.match(/\|poke\|(p[12])\|([^|,]+)/)
    if (poke && !party[poke[1]].some((slot) => slot.keys.includes(toID(poke[2])))) {
      party[poke[1]].push({ keys: [toID(poke[2])], fainted: false })
      continue
    }
    if (line.startsWith('|turn|')) {
      turns = Number(line.slice(6)) || turns + 1
      continue
    }
    const switchMatch = line.match(/\|(?:switch|drag)\|(p[12])a: ([^|]+)\|([^|]+)\|([^|]*)/)
    if (switchMatch) {
      flushNotes()
      const side = switchMatch[1]
      const ident = switchMatch[2]
      const species = switchMatch[3].split(',')[0].trim()
      const parsed = parseHpStatus(switchMatch[4])
      const key = identKey(side, ident)
      if (parsed?.max) maxHp[key] = parsed.max
      hp[key] = parsed?.hp ?? parsed?.max ?? hp[key] ?? 0
      bump(side, ident, 'sent', 1, species)
      place(side, ident, species, parsed)
      pushEvent('switch', `${active[side].name} entre en combat.`)
      continue
    }
    const moveMatch = line.match(/\|move\|(p[12])a: ([^|]+)\|([^|]+)\|?(.*)?/)
    if (moveMatch) {
      flushNotes()
      lastAttacker = { side: moveMatch[1], ident: moveMatch[2], move: moveMatch[3] }
      const sets = moveMatch[1] === 'p1' ? hostSets : guestSets
      pushEvent('move', `${nameOf(sets, moveMatch[2])} utilise ${moveName(sets, moveMatch[3], moveMatch[2])}.`)
      continue
    }
    const dmg = line.match(/\|-damage\|(p[12])a: ([^|]+)\|([^|]+)/)
    if (dmg) {
      const side = dmg[1]
      const ident = dmg[2]
      const key = identKey(side, ident)
      const parsed = parseHpStatus(dmg[3])
      if (parsed) {
        const knownMax = parsed.max || maxHp[key] || active[side]?.max || 0
        const prev = hp[key] ?? knownMax ?? 0
        const nextHp = parsed.fainted ? 0 : parsed.hp
        const lost = Math.max(0, prev - nextHp)
        if (knownMax) maxHp[key] = knownMax
        hp[key] = nextHp
        if (active[side]) {
          active[side].hp = nextHp
          if (knownMax) active[side].max = knownMax
        }
        if (lastAttacker && lastAttacker.side !== side && lost > 0) {
          bump(lastAttacker.side, lastAttacker.ident, 'damage', lost)
        }
        if (knownMax && lost > 0) {
          const sets = side === 'p1' ? hostSets : guestSets
          pushEvent(
            'damage',
            withNotes(`${nameOf(sets, ident)} perd ${Math.round((lost / knownMax) * 100)} % de ses PV.`),
          )
        } else {
          flushNotes()
        }
      }
      continue
    }
    const heal = line.match(/\|-heal\|(p[12])a: ([^|]+)\|([^|]+)/)
    if (heal) {
      const side = heal[1]
      const parsed = parseHpStatus(heal[3])
      if (parsed && active[side]) {
        active[side].hp = parsed.hp
        if (parsed.max) active[side].max = parsed.max
      }
      const sets = side === 'p1' ? hostSets : guestSets
      pushEvent('heal', withNotes(`${nameOf(sets, heal[2])} récupère des PV.`))
      continue
    }
    if (line.startsWith('|-crit|')) {
      remember('Coup critique !')
      continue
    }
    if (line.startsWith('|-supereffective|')) {
      remember('C’est super efficace !')
      continue
    }
    if (line.startsWith('|-resisted|')) {
      remember('Ce n’est pas très efficace…')
      continue
    }
    const immune = line.match(/\|-immune\|(p[12])a: ([^|]+)/)
    if (immune) {
      const sets = immune[1] === 'p1' ? hostSets : guestSets
      pushEvent('effect', withNotes(`Ça n’affecte pas ${nameOf(sets, immune[2])}…`))
      continue
    }
    const miss = line.match(/\|-miss\|(p[12])a: ([^|]+)/)
    if (miss) {
      const sets = miss[1] === 'p1' ? hostSets : guestSets
      pushEvent('miss', withNotes(`${nameOf(sets, miss[2])} rate son attaque.`))
      continue
    }
    const fail = line.match(/\|-fail\|(p[12])a: ([^|]+)/)
    if (fail) {
      const sets = fail[1] === 'p1' ? hostSets : guestSets
      pushEvent('fail', withNotes(`L’action de ${nameOf(sets, fail[2])} échoue.`))
      continue
    }
    const status = line.match(/\|-status\|(p[12])a: ([^|]+)\|([^|]+)/)
    if (status) {
      const sets = status[1] === 'p1' ? hostSets : guestSets
      const label = STATUS_FR[status[3]] || status[3]
      pushEvent('status', withNotes(`${nameOf(sets, status[2])} est ${label}.`))
      continue
    }
    const faint = line.match(/\|faint\|(p[12])a: ([^|]+)/)
    if (faint) {
      flushNotes()
      const side = faint[1]
      const ident = faint[2]
      const key = identKey(side, ident)
      const remaining = hp[key] ?? 0
      if (remaining > 0 && lastAttacker && lastAttacker.side !== side) {
        bump(lastAttacker.side, lastAttacker.ident, 'damage', remaining)
      }
      hp[key] = 0
      if (active[side]) active[side].hp = 0
      markFainted(side, ident)
      const sets = side === 'p1' ? hostSets : guestSets
      pushEvent('faint', `${nameOf(sets, ident)} est K.O.`)
      if (lastAttacker && lastAttacker.side !== side) {
        bump(lastAttacker.side, lastAttacker.ident, 'kos')
      }
      continue
    }
    const win = line.match(/\|win\|(.+)/)
    if (win) {
      flushNotes()
      const name = win[1].trim()
      winner = name === 'host' || /hôte|hote/i.test(name) ? 'host' : name === 'guest' || /invit/i.test(name) ? 'guest' : name
      pushEvent('win', `Vainqueur : ${name}.`)
      continue
    }
    // `|tier|` est le format du combat, pas une égalité.
    if (line.split('|')[1]?.trim() === 'tie') {
      flushNotes()
      winner = 'tie'
      pushEvent('win', 'Match nul.')
    }
  }
  flushNotes()

  let remainingHpHost = 0
  let remainingHpGuest = 0
  for (const [ident, value] of Object.entries(hp)) {
    if (ident.startsWith('p1')) remainingHpHost += value
    if (ident.startsWith('p2')) remainingHpGuest += value
  }

  return {
    winner,
    turns,
    events,
    hostStats,
    guestStats,
    remainingHpHost,
    remainingHpGuest,
  }
}

export function frenchRecap(parsed) {
  return (parsed.events || []).map((event) => event.text)
}
