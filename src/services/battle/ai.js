import { BattleStreams } from '@pkmn/sim'
import { RANDOM_SWITCH_CHANCE } from './config.js'
import { toID } from './showdownIds.js'

function parseHp(condition) {
  if (!condition || String(condition).includes('fnt')) return { hp: 0, max: 1, fainted: true }
  const match = String(condition).match(/(\d+)(?:\/(\d+))?/)
  if (!match) return { hp: 1, max: 1, fainted: false }
  const hp = Number(match[1])
  const max = Number(match[2] || match[1]) || 1
  return { hp, max, fainted: hp <= 0 }
}

function rngOf(ctx) {
  return typeof ctx?.random === 'function' ? ctx.random : Math.random
}

function sample(list, random) {
  const index = Math.min(list.length - 1, Math.floor(random() * list.length))
  return list[index]
}

export function makeChoiceRng(seed, salt = 1) {
  const parts = Array.isArray(seed) ? seed.map((part) => Number(part) || 0) : [Number(seed) || 1]
  let state = (Number(salt) || 1) >>> 0
  for (const part of parts) {
    state = Math.imul(state ^ (part >>> 0), 0x9e3779b1)
  }
  state = (state || 1) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function legalSwitches(request) {
  const pokemon = request.side?.pokemon || []
  const activeIndex = pokemon.findIndex((mon) => mon.active)
  return pokemon
    .map((mon, index) => ({ mon, slot: index + 1 }))
    .filter(({ mon, slot }) => {
      if (!mon) return false
      if (parseHp(mon.condition).fainted) return false
      if (mon.active && slot === activeIndex + 1) return false
      return !mon.active
    })
}

export function pickLead(request, ctx) {
  const pokemon = request.side?.pokemon || []
  const slots = pokemon.map((_, index) => index + 1)
  const random = rngOf(ctx)
  for (let i = slots.length - 1; i > 0; i -= 1) {
    const j = Math.min(i, Math.floor(random() * (i + 1)))
    const swap = slots[i]
    slots[i] = slots[j]
    slots[j] = swap
  }
  if (!slots.length || slots.every((slot, index) => slot === index + 1)) return 'default'
  return `team ${slots.join('')}`
}

export function pickForceSwitch(request, ctx) {
  const random = rngOf(ctx)
  const chosen = []
  const choices = (request.forceSwitch || []).map((mustSwitch) => {
    if (!mustSwitch) return 'pass'
    const options = legalSwitches(request).filter((entry) => !chosen.includes(entry.slot))
    if (!options.length) return 'pass'
    const pick = sample(options, random)
    chosen.push(pick.slot)
    return `switch ${pick.slot}`
  })
  return choices.join(', ')
}

export function pickMoveOrSwitch(request, ctx) {
  const active = request.active?.[0]
  const pokemon = request.side?.pokemon || []
  const self = pokemon.find((mon) => mon.active) || pokemon[0]
  if (!active || !self || parseHp(self.condition).fainted) return 'pass'

  const legalMoves = (active.moves || [])
    .map((entry, index) => ({ ...entry, slot: index + 1, disabled: Boolean(entry.disabled) }))
    .filter((entry) => !entry.disabled)
  const switches = active.trapped ? [] : legalSwitches(request)
  const random = rngOf(ctx)
  const canPivot = switches.length > 0 && (ctx.switchesInRow || 0) < 2

  if (switches.length && !legalMoves.length) return `switch ${sample(switches, random).slot}`
  if (canPivot && random() < RANDOM_SWITCH_CHANCE) return `switch ${sample(switches, random).slot}`
  if (legalMoves.length) return `move ${sample(legalMoves, random).slot}`
  return 'move 1'
}

export function pickAction(request, ctx) {
  if (!request || request.wait) return null
  if (request.teamPreview) return pickLead(request, ctx)
  if (request.forceSwitch) return pickForceSwitch(request, ctx)
  if (request.active) return pickMoveOrSwitch(request, ctx)
  return null
}

export class SmartPlayer extends BattleStreams.BattlePlayer {
  constructor(playerStream, options = {}) {
    super(playerStream, Boolean(options.debug))
    this.mySets = options.mySets || []
    this.theirSets = options.theirSets || []
    this.typeChart = options.typeChart || {}
    this.sideId = options.sideId || 'p1'
    this.random = options.random || makeChoiceRng(options.seed || 1, this.sideId === 'p2' ? 2 : 1)
    this.foe = { species: '', hp: 1, max: 1, status: '' }
    this.foeSet = options.theirSets?.[0] || null
    this.switchesInRow = 0
    this.lastProtectTurn = -1
    this.turn = 0
    this.lastRequest = null
    this.lastChoice = ''
  }

  receiveError(error) {
    if (String(error.message || '').startsWith('[Unavailable choice]') && this.lastRequest) {
      const fallback = this.safeFallback(this.lastRequest)
      if (fallback) this.choose(fallback)
      return
    }
    if (this.lastRequest) {
      const fallback = this.safeFallback(this.lastRequest)
      if (fallback) this.choose(fallback)
    }
  }

  receiveLine(line) {
    if (line.startsWith('|turn|')) this.turn = Number(line.slice(6)) || this.turn + 1
    const switchMatch = line.match(/\|switch\|(p[12])a: ([^|]+)\|([^,|]+)/)
    if (switchMatch) {
      const side = switchMatch[1]
      const species = switchMatch[3].trim()
      if (side !== this.sideId) {
        this.foe.species = species
        this.foeSet =
          this.theirSets.find((set) => toID(set.species) === toID(species)) ||
          this.theirSets.find((set) => toID(set.slug) === toID(species)) ||
          this.foeSet
      }
    }
    const hpMatch = line.match(/\|(?:-damage|-heal)\|(p[12])a: [^|]+\|(\d+)\/(\d+)/)
    if (hpMatch && hpMatch[1] !== this.sideId) {
      this.foe.hp = Number(hpMatch[2])
      this.foe.max = Number(hpMatch[3])
    }
    const startHp = line.match(/\|switch\|(p[12])a: [^|]+\|[^|]+\|(\d+)\/(\d+)/)
    if (startHp && startHp[1] !== this.sideId) {
      this.foe.hp = Number(startHp[2])
      this.foe.max = Number(startHp[3])
    }
    const status = line.match(/\|-status\|(p[12])a: [^|]+\|([^|]+)/)
    if (status && status[1] !== this.sideId) this.foe.status = status[2]
    const cure = line.match(/\|-curestatus\|(p[12])a: /)
    if (cure && line.includes(`${this.sideId === 'p1' ? 'p2' : 'p1'}a:`)) this.foe.status = ''
    super.receiveLine(line)
  }

  receiveRequest(request) {
    this.lastRequest = request
    const choice = pickAction(request, {
      mySets: this.mySets,
      theirSets: this.theirSets,
      typeChart: this.typeChart,
      foe: this.foe,
      foeSet: this.foeSet,
      switchesInRow: this.switchesInRow,
      lastProtectTurn: this.lastProtectTurn,
      turn: this.turn,
      random: this.random,
    })
    if (!choice) return
    if (choice.startsWith('switch')) this.switchesInRow += 1
    else this.switchesInRow = 0
    const moveName = request.active?.[0]?.moves?.[Number(choice.replace(/\D/g, '')) - 1]
    if (moveName && ['protect', 'detect'].includes(toID(moveName.id || moveName.move))) {
      this.lastProtectTurn = this.turn
    }
    this.lastChoice = choice
    this.choose(choice)
  }

  safeFallback(request) {
    if (request.forceSwitch) {
      const option = legalSwitches(request)[0]
      return option ? `switch ${option.slot}` : 'pass'
    }
    if (request.teamPreview) return 'default'
    const move = request.active?.[0]?.moves?.findIndex((entry) => !entry.disabled)
    if (move >= 0) return `move ${move + 1}`
    const option = legalSwitches(request)[0]
    return option ? `switch ${option.slot}` : 'move 1'
  }
}
