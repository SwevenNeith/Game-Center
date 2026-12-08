<script setup>
import { computed, onUnmounted, ref, watch } from 'vue'
import { getFrenchPokemonName } from '../services/battle/pokeCache.js'
import { starterArtworkUrl } from '../services/pokeapi.js'

const props = defineProps({
  frames: { type: Array, default: () => [] },
  title: { type: String, default: 'Combat' },
  hostName: { type: String, default: 'Hôte' },
  guestName: { type: String, default: 'Invité' },
  hostRoster: { type: Array, default: () => [] },
  guestRoster: { type: Array, default: () => [] },
})

const index = ref(0)
const playing = ref(false)
const namesById = ref({})
let timer = 0
let nameTicket = 0

function toID(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '')
}

function rowsOf(side) {
  const list = side === 'host' ? props.hostRoster : props.guestRoster
  return (list || []).map((row) => (typeof row === 'string' ? { name: row } : row)).filter((row) => row?.name)
}

function monName(mon, side) {
  if (!mon?.name) return ''
  const fetched = mon.id ? namesById.value[mon.id] : ''
  if (fetched) return fetched
  const key = toID(mon.name)
  const row = rowsOf(side).find((item) =>
    [item.name, item.species, item.slug].some((value) => value && toID(value) === key),
  )
  return row?.name || mon.name
}

function replaySignature(frames) {
  const list = Array.isArray(frames) ? frames : []
  const first = list[0]
  const middle = list[Math.floor(list.length / 2)]
  const last = list[list.length - 1]
  return `${props.title}|${list.length}|${first?.text || ''}|${middle?.text || ''}|${last?.text || ''}`
}

const playable = computed(() => {
  const frames = Array.isArray(props.frames) ? props.frames : []
  const both = frames.findIndex((item) => item?.host?.name && item?.guest?.name)
  if (both > 0) return frames.slice(both)
  const any = frames.findIndex((item) => item?.host?.name || item?.guest?.name)
  if (any > 0) return frames.slice(any)
  return frames
})

const frame = computed(() => playable.value[index.value] || null)
const previous = computed(() => (index.value > 0 ? playable.value[index.value - 1] : null))

function stop() {
  playing.value = false
  if (timer) window.clearInterval(timer)
  timer = 0
}

function step(delta) {
  stop()
  const next = index.value + delta
  if (next < 0 || next >= playable.value.length) return
  index.value = next
}

function advance() {
  if (index.value >= playable.value.length - 1) {
    stop()
    return
  }
  index.value += 1
}

function toggle() {
  if (playing.value) {
    stop()
    return
  }
  if (playable.value.length < 2) return
  if (index.value >= playable.value.length - 1) index.value = 0
  playing.value = true
  advance()
  if (!playing.value) return
  timer = window.setInterval(advance, 1100)
}

function hpRatio(mon) {
  if (!mon?.max) return 0
  return Math.max(0, Math.min(1, mon.hp / mon.max))
}

function hpLabel(mon) {
  if (!mon) return ''
  if (!mon.max || mon.hp <= 0) return 'K.O.'
  return `${Math.round(hpRatio(mon) * 100)} %`
}

function hpClass(mon) {
  const ratio = hpRatio(mon)
  if (ratio <= 0) return 'hp--ko'
  if (ratio <= 0.2) return 'hp--low'
  if (ratio <= 0.5) return 'hp--mid'
  return 'hp--ok'
}

function art(mon) {
  if (mon?.art) return mon.art
  return mon?.id ? starterArtworkUrl(mon.id) : ''
}

function ko(mon) {
  return Boolean(mon?.name && mon.hp <= 0)
}

function hit(side) {
  const now = frame.value?.[side]
  const before = previous.value?.[side]
  if (!now?.name || !before?.name) return false
  return now.hp < before.hp
}

function samePokemon(row, mon) {
  const key = toID(mon?.name)
  if (!key) return false
  return [row?.name, row?.species, row?.slug].some((value) => value && toID(value) === key)
}

function ballsFor(side) {
  const listed = frame.value?.[side === 'host' ? 'hostParty' : 'guestParty']
  if (Array.isArray(listed) && listed.length) return listed.map((fainted) => Boolean(fainted))

  const rows = rowsOf(side)
  if (!rows.length) return []
  const flags = rows.map(() => false)
  const frames = playable.value
  const end = Math.min(index.value, frames.length - 1)
  for (let i = 0; i <= end; i += 1) {
    const item = frames[i]
    if (item?.kind !== 'faint') continue
    const mon = item[side]
    if (!mon?.name || mon.hp > 0) continue
    if (!String(item.text || '').startsWith(`${mon.name} `)) continue
    const slot = flags.findIndex((down, at) => !down && samePokemon(rows[at], mon))
    if (slot >= 0) flags[slot] = true
  }
  return flags
}

const caption = computed(() => {
  const text = frame.value?.text || 'Le combat va commencer.'
  const swaps = [
    [frame.value?.host, monName(frame.value?.host, 'host')],
    [frame.value?.guest, monName(frame.value?.guest, 'guest')],
  ]
    .filter(([mon, label]) => mon?.name && label && label !== mon.name)
    .sort((a, b) => b[0].name.length - a[0].name.length)
  return swaps.reduce((line, [mon, label]) => line.split(mon.name).join(label), text)
})

const hostBalls = computed(() => ballsFor('host'))
const guestBalls = computed(() => ballsFor('guest'))

function ballLabel(flags, name) {
  const left = flags.filter((fainted) => !fainted).length
  return `${name} : ${left} Pokémon restants sur ${flags.length}`
}

watch(
  () => {
    const ids = []
    for (const item of props.frames || []) {
      if (item?.host?.id) ids.push(item.host.id)
      if (item?.guest?.id) ids.push(item.guest.id)
    }
    return [...new Set(ids)].join(',')
  },
  async (key) => {
    const ids = key ? key.split(',') : []
    const ticket = ++nameTicket
    const found = {}
    await Promise.all(
      ids.map(async (id) => {
        if (namesById.value[id]) return
        try {
          const name = await getFrenchPokemonName(id)
          if (name) found[id] = name
        } catch {
          // Le nom déjà enregistré reste affiché.
        }
      }),
    )
    if (ticket !== nameTicket || !Object.keys(found).length) return
    namesById.value = { ...namesById.value, ...found }
  },
  { immediate: true },
)

watch(
  () => replaySignature(props.frames),
  (next, previous) => {
    if (previous == null || next === previous) return
    stop()
    index.value = 0
  },
)

onUnmounted(stop)
</script>

<template>
  <section class="watch" aria-label="Visionnage du combat">
    <header class="watch-head">
      <h4>{{ title }}</h4>
      <p v-if="frame">Tour {{ frame.turn || 0 }}</p>
    </header>

    <div class="arena">
      <div class="ground ground--foe" aria-hidden="true"></div>
      <div class="ground ground--ally" aria-hidden="true"></div>

      <div
        class="slot slot--foe"
        :class="{ 'slot--hit': hit('guest'), 'slot--ko': ko(frame?.guest) }"
      >
        <img
          v-if="art(frame?.guest)"
          class="sprite"
          :src="art(frame?.guest)"
          :alt="monName(frame.guest, 'guest')"
        />
        <p v-else-if="frame?.guest?.name" class="fallback">{{ monName(frame.guest, 'guest') }}</p>
      </div>

      <div
        class="slot slot--ally"
        :class="{ 'slot--hit': hit('host'), 'slot--ko': ko(frame?.host) }"
      >
        <img
          v-if="art(frame?.host)"
          class="sprite sprite--ally"
          :src="art(frame?.host)"
          :alt="monName(frame.host, 'host')"
        />
        <p v-else-if="frame?.host?.name" class="fallback">{{ monName(frame.host, 'host') }}</p>
      </div>

      <div v-if="frame?.guest?.name" class="plate plate--foe">
        <p class="who">{{ guestName }}</p>
        <p class="mon">{{ monName(frame.guest, 'guest') }}</p>
        <div class="hp-track" :aria-label="`PV de ${monName(frame.guest, 'guest')}`">
          <i :class="hpClass(frame.guest)" :style="{ width: `${hpRatio(frame.guest) * 100}%` }"></i>
        </div>
        <span class="hp-label">{{ hpLabel(frame.guest) }}</span>
        <div v-if="guestBalls.length" class="balls" role="img" :aria-label="ballLabel(guestBalls, guestName)">
          <span v-for="(fainted, i) in guestBalls" :key="`guest-ball-${i}`" class="ball" :class="{ 'ball--ko': fainted }"></span>
        </div>
      </div>

      <div v-if="frame?.host?.name" class="plate plate--ally">
        <p class="who">{{ hostName }}</p>
        <p class="mon">{{ monName(frame.host, 'host') }}</p>
        <div class="hp-track" :aria-label="`PV de ${monName(frame.host, 'host')}`">
          <i :class="hpClass(frame.host)" :style="{ width: `${hpRatio(frame.host) * 100}%` }"></i>
        </div>
        <span class="hp-label">{{ hpLabel(frame.host) }}</span>
        <div v-if="hostBalls.length" class="balls" role="img" :aria-label="ballLabel(hostBalls, hostName)">
          <span v-for="(fainted, i) in hostBalls" :key="`host-ball-${i}`" class="ball" :class="{ 'ball--ko': fainted }"></span>
        </div>
      </div>
    </div>

    <p class="message" role="status">{{ caption }}</p>

    <div class="controls">
      <button type="button" :disabled="index <= 0" @click="step(-1)">Précédent</button>
      <button type="button" class="play" :disabled="!playable.length" @click="toggle">
        {{ playing ? 'Pause' : 'Lecture' }}
      </button>
      <button type="button" :disabled="index >= playable.length - 1" @click="step(1)">Suivant</button>
      <span class="count">{{ playable.length ? index + 1 : 0 }} / {{ playable.length }}</span>
    </div>
  </section>
</template>

<style scoped>
.watch {
  margin-top: 0.9rem;
  display: grid;
  gap: 0.55rem;
}

.watch-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.6rem;
}

.watch-head h4,
.watch-head p,
.who,
.mon,
.message,
.hp-label,
.count {
  margin: 0;
}

.watch-head h4 {
  min-width: 0;
  overflow-wrap: anywhere;
}

.watch-head p,
.who,
.hp-label,
.count {
  color: var(--text-soft);
  font-size: 0.82rem;
}

.arena {
  position: relative;
  height: 300px;
  border-radius: 18px;
  overflow: hidden;
  background:
    radial-gradient(ellipse at 70% 18%, color-mix(in srgb, #fff 70%, transparent), transparent 36%),
    linear-gradient(#8ecae6 0 46%, #95d5a2 46% 58%, #52b788 58% 100%);
}

.ground {
  position: absolute;
  border-radius: 50%;
  background: color-mix(in srgb, #1b4332 28%, transparent);
}

.ground--foe {
  width: 150px;
  height: 28px;
  top: 148px;
  right: 14%;
}

.ground--ally {
  width: 190px;
  height: 34px;
  left: 8%;
  bottom: 18px;
}

.slot {
  position: absolute;
  display: grid;
  place-items: center;
  z-index: 1;
}

.slot--foe {
  top: 28px;
  right: 12%;
  width: 132px;
  height: 132px;
}

.slot--ally {
  left: 8%;
  bottom: 18px;
  width: 176px;
  height: 176px;
  z-index: 2;
}

.slot--ko {
  translate: 0 16px;
  filter: grayscale(1);
  opacity: 0.55;
}

.slot--hit {
  animation: hit 0.45s ease;
}

.sprite {
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: drop-shadow(0 8px 0 color-mix(in srgb, #1b4332 22%, transparent));
}

.sprite--ally {
  transform: scaleX(-1);
}

.fallback {
  margin: 0;
  font-weight: 800;
  text-align: center;
}

.plate {
  position: absolute;
  z-index: 3;
  display: grid;
  gap: 0.12rem;
  min-width: 0;
  max-width: min(200px, 52%);
  padding: 0.4rem 0.55rem 0.45rem;
  border: 2px solid color-mix(in srgb, #1b2838 55%, #fff);
  border-radius: 12px;
  background: color-mix(in srgb, #fff 88%, #d8f3dc);
}

.plate--foe {
  top: 12px;
  left: 12px;
}

.plate--ally {
  right: 12px;
  bottom: 12px;
  justify-items: end;
  text-align: right;
}

.who,
.mon {
  overflow-wrap: anywhere;
  line-height: 1.15;
}

.mon {
  font-weight: 800;
}

.hp-track {
  width: 100%;
  max-width: 148px;
  height: 9px;
  border-radius: 999px;
  background: color-mix(in srgb, #1b2838 35%, #fff);
  overflow: hidden;
}

.hp-track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  transition: width 0.45s ease;
}

.hp--ok {
  background: #3dae5a;
}

.hp--mid {
  background: #e0a106;
}

.hp--low,
.hp--ko {
  background: #d4534a;
}

.balls {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  margin-top: 0.2rem;
}

.plate--ally .balls {
  justify-content: flex-end;
}

.ball {
  width: 13px;
  height: 13px;
  flex: none;
  border-radius: 50%;
  border: 1px solid #243044;
  background: linear-gradient(#e23d3d 0 44%, #243044 44% 56%, #f7f7f7 56% 100%);
  position: relative;
}

.ball::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: 4px;
  height: 4px;
  border: 1px solid #243044;
  border-radius: 50%;
  background: #fff;
  transform: translate(-50%, -50%);
}

.ball--ko {
  filter: grayscale(1);
  opacity: 0.45;
}

.message {
  min-height: 2.8rem;
  padding: 0.7rem 0.85rem;
  border: 2px solid color-mix(in srgb, var(--ink) 55%, var(--border));
  border-radius: 14px;
  background: var(--surface);
  font-weight: 700;
  overflow-wrap: anywhere;
}

.controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
}

.controls button {
  min-height: 36px;
  padding: 0.25rem 0.75rem;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--ink);
  font-weight: 800;
}

.controls button:disabled {
  opacity: 0.45;
}

.play {
  background: color-mix(in srgb, var(--teal) 18%, var(--surface));
}

@keyframes hit {
  20% {
    translate: -8px 0;
  }

  40% {
    translate: 7px 0;
  }

  60% {
    translate: -4px 0;
  }

  100% {
    translate: 0 0;
  }
}

@media (max-width: 720px) {
  .arena {
    height: 272px;
  }

  .plate {
    max-width: min(168px, 48%);
    padding: 0.32rem 0.42rem 0.36rem;
  }

  .mon {
    font-size: 0.92rem;
  }

  .slot--foe {
    top: 42px;
    right: 3%;
    width: 96px;
    height: 96px;
  }

  .slot--ally {
    left: 3%;
    bottom: 8px;
    width: 124px;
    height: 124px;
  }

  .ground--foe {
    width: 118px;
    height: 22px;
    top: 122px;
    right: 2%;
  }

  .ground--ally {
    width: 146px;
    height: 28px;
    left: 2%;
    bottom: 6px;
  }

  .balls {
    flex-wrap: nowrap;
    gap: 2px;
  }

  .ball {
    width: 11px;
    height: 11px;
  }

  .ball::after {
    width: 3px;
    height: 3px;
  }

  .message {
    font-size: 0.95rem;
    padding: 0.6rem 0.7rem;
  }

  .controls button {
    min-height: 42px;
  }
}

@media (max-width: 420px) {
  .arena {
    height: 246px;
  }

  .plate {
    max-width: 46%;
  }

  .plate--foe {
    top: 6px;
    left: 6px;
  }

  .plate--ally {
    right: 6px;
    bottom: 6px;
  }

  .slot--foe {
    top: 58px;
    right: 2%;
    width: 78px;
    height: 78px;
  }

  .slot--ally {
    left: 2%;
    bottom: 4px;
    width: 102px;
    height: 102px;
  }

  .ground--foe {
    width: 96px;
    top: 122px;
    right: 1%;
  }

  .ground--ally {
    width: 120px;
    left: 1%;
    bottom: 2px;
  }

  .ball {
    width: 10px;
    height: 10px;
  }
}
</style>
