<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import InviteFriendMenu from '../components/InviteFriendMenu.vue'
import { pickWords } from '../services/frenchWords.js'
import { bannedReportWords, deleteWordReport, listWordReports, saveWordReport } from '../services/motDePasseReports.js'
import { lookupDefinition } from '../services/wordDefinition.js'
import {
  endInvite,
  fetchActiveInviteForDevice,
  fetchInviteByCode,
  fetchInviteById,
  forgetGameSession,
  isInviteExpired,
  joinInvite,
  localPlayerName,
  localPlayerRole,
  otherPlayerName,
  purgeExpiredInvites,
  rememberGameSession,
  updateWhosThatState,
  MOT_DE_PASSE_GAME_ID,
} from '../services/invites.js'
import {
  advanceAfterRecap,
  bothNamed,
  bothReady,
  cloneMotDePasseState,
  dealRound,
  emptyMotDePasseState,
  expireRound,
  judgeWord,
  motDePasseStateKey,
  parseMotDePasseState,
  restartMotDePasse,
  ROUND_MS,
  ROUNDS,
  roundRule,
  startRoundTimer,
  tally,
  withPlayerName,
  withReady,
} from '../services/motDePasse.js'
import { GAME_DURATION_MS } from '../services/starterAveugle.js'

const route = useRoute()
const router = useRouter()

const invite = ref(null)
const inviteError = ref('')
const endedNotice = ref('')
const nameDraft = ref('')
const enteredName = ref('')
const savingName = ref(false)
const saving = ref(false)
const now = ref(Date.now())
const confirmAction = ref('')
const reports = ref([])
const reportsOpen = ref(false)
const reportsError = ref('')
const reportsLoading = ref(false)
const definitionFor = ref('')
const definitionText = ref('')
const reportingWord = ref('')
const reportedNotice = ref('')
let opening = false
let expiring = false
let tick = 0

const gameState = computed(() => parseMotDePasseState(invite.value))
const myRole = computed(() => localPlayerRole(invite.value))
const mySavedName = computed(() =>
  invite.value ? localPlayerName(invite.value) || '' : enteredName.value,
)
const friendName = computed(() => otherPlayerName(invite.value))
const guestJoined = computed(() => Boolean(invite.value?.guest_device_id))
const namesReady = computed(() => bothNamed(gameState.value))
const waitingForFriend = computed(
  () => Boolean(invite.value && !guestJoined.value && !isInviteExpired(invite.value)),
)
const waitingForFriendName = computed(
  () => Boolean(invite.value && guestJoined.value && mySavedName.value && !namesReady.value),
)
const isClueGiver = computed(() => Boolean(myRole.value) && myRole.value === gameState.value.clueGiver)
const rule = computed(() => roundRule(gameState.value))
const counts = computed(() => tally(gameState.value.words))
const currentWord = computed(() => gameState.value.words[gameState.value.cursor] || null)
const playedWords = computed(() => gameState.value.words.filter((word) => word.result))
const remainingMs = computed(() => {
  if (gameState.value.status !== 'playing' || !gameState.value.endsAt) return ROUND_MS
  return Math.max(0, new Date(gameState.value.endsAt).getTime() - now.value)
})
const clock = computed(() => {
  const total = Math.ceil(remainingMs.value / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = String(total % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
})
const dots = computed(() => {
  const words = gameState.value.words
  return Array.from({ length: rule.value.total }, (_, index) => {
    const result = words[index]?.result
    if (result === 'ok') return 'ok'
    if (result === 'fail' || result === 'pass') return 'bad'
    return 'pending'
  })
})
const dotsLabel = computed(() => {
  const left = rule.value.total - counts.value.judged
  return `${counts.value.ok} validés, ${counts.value.missed} ratés, ${left} restants`
})
const clueName = computed(() => gameState.value[gameState.value.clueGiver]?.playerName || 'Ton ami')
const iAmReady = computed(() => Boolean(myRole.value && gameState.value[myRole.value]?.ready))
const turnOver = computed(
  () => gameState.value.roundEnd !== 'success' || gameState.value.roundIndex >= ROUNDS.length - 1,
)
const endsMatch = computed(() => turnOver.value && gameState.value.passes >= 1)
const nextLabel = computed(() => {
  if (endsMatch.value) return 'Terminer'
  if (turnOver.value) return 'Inverser les rôles'
  return 'Suivant'
})
const recapText = computed(() => {
  const state = gameState.value
  const last = state.roundIndex >= ROUNDS.length - 1
  const failed = state.roundEnd !== 'success'
  const reason =
    state.roundEnd === 'success'
      ? '5 mots validés.'
      : state.roundEnd === 'time'
        ? 'Temps écoulé avant 5 mots validés.'
        : 'Plus possible d’atteindre 5 mots validés.'
  if ((failed || last) && state.passes >= 1) {
    return `${reason} Vous avez tous les deux fait deviner.`
  }
  if (failed || last) {
    const role = state.clueGiver === 'host' ? 'guest' : 'host'
    const name = state[role]?.playerName || 'L’autre joueur'
    return `${reason} ${name} fait deviner à son tour, à partir de 5 sur 9.`
  }
  return reason
})
const bannedWords = computed(() => bannedReportWords(reports.value))
const finishLines = computed(() =>
  (gameState.value.turns || []).map((turn) => {
    const name = gameState.value[turn.role]?.playerName || 'Joueur'
    const total = ROUNDS[turn.roundIndex]?.total || 9
    return `${name} est arrivé à 5/${total}`
  }),
)

const inviteExtra = computed(() => {
  const state = emptyMotDePasseState()
  state.host.playerName = mySavedName.value
  return {
    host_name: mySavedName.value || 'Hôte',
    game_state: state,
  }
})

function syncInviteQuery(next) {
  const code = next?.code
  if (code && route.query.code !== code) {
    router.replace({ query: { ...route.query, code } })
    return
  }
  if (!code && route.query.code) {
    const nextQuery = { ...route.query }
    delete nextQuery.code
    router.replace({ query: nextQuery })
  }
}

function applyInvite(next) {
  if (!next || parseMotDePasseState(next).status === 'ended') {
    if (invite.value) {
      forgetGameSession(MOT_DE_PASSE_GAME_ID)
      endedNotice.value = 'La partie a été terminée. Les deux appareils sont déconnectés.'
    }
    invite.value = null
    syncInviteQuery(null)
    return
  }

  endedNotice.value = ''
  rememberGameSession(MOT_DE_PASSE_GAME_ID, next)
  invite.value = next
  syncInviteQuery(next)
  const saved = localPlayerName(next)
  if (saved) {
    enteredName.value = saved
    nameDraft.value = saved
  }
  maybeOpenRound(next)
}

async function latestInvite(fallback) {
  if (!fallback?.id) return fallback
  const latest = await fetchInviteById(fallback.id)
  return latest.success ? latest.invite : fallback
}

async function patchState(mutator, extraFields = {}) {
  if (!invite.value?.id) return { success: false, message: 'Aucune partie.' }
  const fields = {
    ...extraFields,
    expires_at: new Date(Date.now() + GAME_DURATION_MS).toISOString(),
  }
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const current = await latestInvite(invite.value)
    if (!current?.id) return { success: false, message: 'Invitation introuvable.' }
    const base = parseMotDePasseState(current)
    const next = mutator(cloneMotDePasseState(base))
    if (motDePasseStateKey(base) === motDePasseStateKey(next)) return { success: true, invite: current }
    next.rev = (Number(base.rev) || 0) + 1
    const result = await updateWhosThatState(current.id, next, Number(base.rev) || 0, fields)
    if (result.conflict) continue
    if (result.success) applyInvite(result.invite)
    else inviteError.value = result.message
    return result
  }
  inviteError.value = 'La partie a été mise à jour en même temps. Réessaie.'
  return { success: false, message: inviteError.value }
}

async function maybeOpenRound(source = invite.value) {
  if (opening || localPlayerRole(source) !== 'host') return
  const state = parseMotDePasseState(source)
  if (state.status !== 'lobby' || !bothReady(state) || !bothNamed(state)) return
  opening = true
  const giver = Math.random() < 0.5 ? 'host' : 'guest'
  await reloadReports()
  const words = drawWords(ROUNDS[0].total, state.usedWords)
  await patchState((latest) => {
    if (latest.status !== 'lobby' || !bothReady(latest)) return latest
    return dealRound({ ...latest, clueGiver: giver, roundIndex: 0 }, words)
  })
  opening = false
}

async function maybeExpire() {
  const state = gameState.value
  if (expiring || saving.value || state.status !== 'playing' || !state.endsAt) return
  if (new Date(state.endsAt).getTime() > Date.now()) return
  if (myRole.value !== 'host' && myRole.value !== 'guest') return
  expiring = true
  await patchState((latest) => expireRound(latest, Date.now()))
  expiring = false
}

async function submitName() {
  const name = nameDraft.value.trim()
  if (name.length < 2) return
  enteredName.value = name
  if (!invite.value || !myRole.value) return
  savingName.value = true
  const field = myRole.value === 'host' ? 'host_name' : 'guest_name'
  const result = await patchState((state) => withPlayerName(state, myRole.value, name), { [field]: name })
  savingName.value = false
  if (!result.success) inviteError.value = result.message
}

async function toggleReady() {
  if (!myRole.value || saving.value) return
  saving.value = true
  await patchState((state) => withReady(state, myRole.value, !state[myRole.value]?.ready))
  saving.value = false
}

async function onStart() {
  if (!isClueGiver.value || saving.value) return
  saving.value = true
  await patchState((state) => startRoundTimer(state, Date.now()))
  saving.value = false
}

async function onJudge(result) {
  if (!isClueGiver.value || saving.value) return
  definitionFor.value = ''
  reportedNotice.value = ''
  saving.value = true
  await patchState((state) => judgeWord(state, result))
  saving.value = false
}

function drawWords(count, used) {
  return pickWords(count, [...(used || []), ...bannedWords.value])
}

function isReported(word) {
  return bannedWords.value.includes(String(word || '').toLowerCase())
}

async function reloadReports() {
  const result = await listWordReports()
  if (result.success) {
    reports.value = result.reports
    reportsError.value = ''
  } else {
    reportsError.value = result.message
  }
  return result
}

async function onDefinition(word) {
  if (!word) return
  if (definitionFor.value === word) {
    definitionFor.value = ''
    return
  }
  definitionFor.value = word
  definitionText.value = 'Recherche…'
  const text = await lookupDefinition(word)
  if (definitionFor.value !== word) return
  definitionText.value = text || 'Aucune définition trouvée.'
}

async function onReport(word) {
  if (!word || reportingWord.value || isReported(word)) return
  reportingWord.value = word
  const known = definitionFor.value === word && definitionText.value !== 'Recherche…' ? definitionText.value : ''
  const definition = known && known !== 'Aucune définition trouvée.' ? known : await lookupDefinition(word)
  const result = await saveWordReport({ word, definition, active: true })
  reportingWord.value = ''
  if (!result.success) {
    reportsError.value = result.message
    reportsOpen.value = true
    return
  }
  await reloadReports()
  reportedNotice.value = `« ${word} » est signalé. Il ne reviendra plus.`
}

async function openReports() {
  reportsOpen.value = true
  reportsLoading.value = true
  const result = await reloadReports()
  reportsLoading.value = false
  if (!result.success) return
  for (const report of [...reports.value]) {
    if (report.definition || !reportsOpen.value) continue
    const text = await lookupDefinition(report.word)
    if (!text || !reportsOpen.value) continue
    const saved = await saveWordReport({ word: report.word, definition: text, active: report.active })
    if (saved.success) {
      reports.value = reports.value.map((item) =>
        item.word === report.word ? { ...item, definition: text } : item,
      )
    }
  }
}

async function restoreWord(report) {
  const result = await deleteWordReport(report.word)
  if (!result.success) {
    reportsError.value = result.message
    return
  }
  await reloadReports()
}

async function onNext() {
  if (saving.value || gameState.value.status !== 'recap') return
  const state = gameState.value
  const last = state.roundIndex >= ROUNDS.length - 1
  const turnEnded = state.roundEnd !== 'success' || last
  const finishing = turnEnded && state.passes >= 1
  const roundIndex = state.roundEnd === 'success' && !last ? state.roundIndex + 1 : 0
  saving.value = true
  if (!finishing) await reloadReports()
  const words = finishing ? [] : drawWords(ROUNDS[roundIndex].total, state.usedWords)
  await patchState((latest) => advanceAfterRecap(latest, words))
  saving.value = false
}

async function onNewGame() {
  if (saving.value) return
  saving.value = true
  definitionFor.value = ''
  reportedNotice.value = ''
  await patchState((state) => restartMotDePasse(state))
  saving.value = false
}

async function confirmChoice() {
  const action = confirmAction.value
  confirmAction.value = ''
  if (!invite.value) return
  saving.value = true
  if (action === 'restart') await patchState((state) => restartMotDePasse(state))
  if (action === 'stop') {
    const result = await endInvite(invite.value)
    if (result.success) applyInvite(result.invite)
    else inviteError.value = result.message
  }
  saving.value = false
}

function resultLabel(result) {
  if (result === 'ok') return 'Validé'
  if (result === 'pass') return 'Passé'
  return 'Échoué'
}

function readyLine(role) {
  const player = gameState.value[role]
  const name = player?.playerName || 'Joueur'
  return `${name} ${player?.ready ? 'est prêt' : 'n’est pas encore prêt'}`
}

function onInviteCreated(next) {
  applyInvite(next)
}

function onInviteUpdated(next) {
  applyInvite(next)
}

function onInviteEnded(next) {
  applyInvite(next || null)
}

async function restoreSession() {
  if (route.query.code) {
    const joined = await joinInvite(String(route.query.code), MOT_DE_PASSE_GAME_ID)
    if (joined.success) {
      applyInvite(joined.invite)
      inviteError.value = ''
      return
    }
    const fetched = await fetchInviteByCode(String(route.query.code))
    if (fetched.success) {
      if (fetched.invite.game_id !== MOT_DE_PASSE_GAME_ID) {
        inviteError.value = 'Ce code n’est valable que pour un autre jeu.'
        return
      }
      applyInvite(fetched.invite)
      inviteError.value = ''
      return
    }
  }

  const active = await fetchActiveInviteForDevice(MOT_DE_PASSE_GAME_ID)
  if (active.success && active.invite) {
    applyInvite(active.invite)
    inviteError.value = ''
    return
  }

  if (route.query.code) {
    inviteError.value = 'Cette partie n’est plus disponible. Tu peux en lancer une nouvelle.'
  }
}

onMounted(async () => {
  await purgeExpiredInvites()
  await reloadReports()
  await restoreSession()
  tick = window.setInterval(() => {
    now.value = Date.now()
    maybeExpire()
  }, 200)
})

onUnmounted(() => {
  window.clearInterval(tick)
})
</script>

<template>
  <div class="game-page">
    <header class="game-bar">
      <div class="game-logo" aria-hidden="true"></div>
      <div class="game-bar__titles">
        <p class="eyebrow">Jeu</p>
        <h2>Mot de Passe</h2>
      </div>
      <div class="game-bar__actions">
        <InviteFriendMenu
          :game-id="MOT_DE_PASSE_GAME_ID"
          :invite="invite"
          :extra="inviteExtra"
          @invite-created="onInviteCreated"
          @invite-updated="onInviteUpdated"
          @invite-ended="onInviteEnded"
        />
      </div>
    </header>

    <p v-if="friendName" class="friend-banner friend-banner--ok">
      Ami connecté : <strong>{{ friendName }}</strong>
    </p>
    <p v-else-if="waitingForFriend" class="friend-banner">
      En attente d’un ami · code {{ invite.code }}
    </p>
    <p v-else-if="waitingForFriendName" class="friend-banner">
      Un ami a rejoint — en attente de son nom.
    </p>
    <p v-else-if="inviteError" class="friend-banner friend-banner--error">{{ inviteError }}</p>
    <p v-if="endedNotice" class="friend-banner">{{ endedNotice }}</p>

    <button type="button" class="tool-btn reports-btn" @click="openReports">Mots signalés</button>

    <div v-if="invite && myRole" class="match-tools">
      <button type="button" class="tool-btn" :disabled="saving" @click="confirmAction = 'restart'">
        Recommencer
      </button>
      <button type="button" class="tool-btn tool-btn--danger" :disabled="saving" @click="confirmAction = 'stop'">
        Arrêter
      </button>
    </div>

    <section v-if="!mySavedName" class="card" aria-labelledby="name-title">
      <h3 id="name-title">Ton nom</h3>
      <p class="card-desc">Il s’affichera chez ton ami comme joueur connecté.</p>
      <form class="name-form" @submit.prevent="submitName">
        <label class="sr-only" for="player-name">Ton nom</label>
        <input
          id="player-name"
          v-model="nameDraft"
          type="text"
          maxlength="24"
          autocomplete="nickname"
          placeholder="Ex. Léa"
        />
        <button type="submit" class="primary-btn" :disabled="savingName || nameDraft.trim().length < 2">
          {{ savingName ? 'Enregistrement…' : 'Valider' }}
        </button>
      </form>
    </section>

    <p v-else-if="!invite" class="friend-banner">
      Ton nom : <strong>{{ mySavedName }}</strong>. Invite un ami via les trois points.
    </p>

    <section v-else-if="gameState.status === 'lobby' && namesReady" class="card" aria-labelledby="ready-title">
      <h3 id="ready-title">Prêts ?</h3>
      <p class="card-desc">
        Quand vous l’êtes tous les deux, l’un de vous est choisi au hasard pour faire deviner.
      </p>
      <p class="ready-line">{{ readyLine('host') }}</p>
      <p class="ready-line">{{ readyLine('guest') }}</p>
      <button type="button" class="primary-btn ready-btn" :disabled="saving" @click="toggleReady">
        {{ iAmReady ? 'Annuler' : 'Je suis prêt' }}
      </button>
    </section>

    <section
      v-else-if="gameState.status === 'word' || gameState.status === 'playing' || gameState.status === 'recap'"
      class="card"
      aria-labelledby="round-title"
    >
      <div class="round-head">
        <h3 id="round-title">Manche {{ gameState.roundIndex + 1 }} · {{ rule.need }} sur {{ rule.total }}</h3>
        <p v-if="gameState.status === 'playing'" class="timer" :class="{ 'timer--urgent': remainingMs <= 10_000 }">
          {{ clock }}
        </p>
      </div>
      <p class="card-desc">{{ clueName }} fait deviner.</p>

      <div class="dots" role="img" :aria-label="dotsLabel">
        <span v-for="(dot, index) in dots" :key="index" class="dot" :class="`dot--${dot}`"></span>
      </div>

      <template v-if="isClueGiver && gameState.status !== 'recap'">
        <p class="secret-word">{{ currentWord?.text }}</p>
        <div v-if="currentWord" class="word-tools">
          <button
            type="button"
            class="icon-btn"
            :aria-expanded="definitionFor === currentWord.text"
            aria-label="Définition"
            @click="onDefinition(currentWord.text)"
          >
            i
          </button>
          <button
            type="button"
            class="icon-btn"
            :disabled="reportingWord === currentWord.text || isReported(currentWord.text)"
            :aria-label="isReported(currentWord.text) ? 'Mot déjà signalé' : 'Signaler ce mot'"
            @click="onReport(currentWord.text)"
          >
            {{ isReported(currentWord.text) ? 'Signalé' : '⚑' }}
          </button>
        </div>
        <p v-if="definitionFor === currentWord?.text" class="definition">{{ definitionText }}</p>
        <p v-if="reportedNotice" class="card-desc">{{ reportedNotice }}</p>
        <button
          v-if="gameState.status === 'word'"
          type="button"
          class="primary-btn ready-btn"
          :disabled="saving"
          @click="onStart"
        >
          Commencer
        </button>
        <div v-else class="actions">
          <button type="button" class="action action--no" :disabled="saving" aria-label="Échoué" @click="onJudge('fail')">
            ✕
          </button>
          <button type="button" class="action action--pass" :disabled="saving" @click="onJudge('pass')">
            Passer
          </button>
          <button type="button" class="action action--yes" :disabled="saving" aria-label="Valider" @click="onJudge('ok')">
            ✓
          </button>
        </div>
      </template>

      <p v-else-if="gameState.status !== 'recap'" class="wait-copy">
        Les mots restent cachés. Les ronds se remplissent au fur et à mesure.
      </p>

      <div v-if="gameState.status === 'recap'" class="recap">
        <p class="recap-lead">{{ recapText }}</p>
        <ol v-if="playedWords.length" class="recap-list">
          <li v-for="(word, index) in playedWords" :key="`${word.text}-${index}`" :class="`recap-word recap-word--${word.result}`">
            <div class="recap-word__row">
              <span>{{ word.text }}</span>
              <span class="recap-word__side">
                <button
                  type="button"
                  class="icon-btn icon-btn--light"
                  :aria-expanded="definitionFor === word.text"
                  aria-label="Définition"
                  @click="onDefinition(word.text)"
                >
                  i
                </button>
                <button
                  type="button"
                  class="icon-btn icon-btn--light"
                  :disabled="reportingWord === word.text || isReported(word.text)"
                  :aria-label="isReported(word.text) ? 'Mot déjà signalé' : 'Signaler ce mot'"
                  @click="onReport(word.text)"
                >
                  {{ isReported(word.text) ? 'Signalé' : '⚑' }}
                </button>
                <em>{{ resultLabel(word.result) }}</em>
              </span>
            </div>
            <p v-if="definitionFor === word.text" class="definition">{{ definitionText }}</p>
          </li>
        </ol>
        <p v-else class="card-desc">Aucun mot n’a été jugé.</p>
        <div class="recap-bar">
          <button type="button" class="primary-btn" :disabled="saving" @click="onNext">
            {{ nextLabel }}
          </button>
        </div>
      </div>
    </section>

    <section v-else-if="gameState.status === 'finished'" class="card" aria-labelledby="finished-title">
      <h3 id="finished-title">Partie terminée</h3>
      <p v-if="!finishLines.length" class="card-desc">Vous avez tous les deux fait deviner.</p>
      <ul v-else class="finish-list">
        <li v-for="line in finishLines" :key="line">{{ line }}</li>
      </ul>
      <button type="button" class="primary-btn ready-btn" :disabled="saving" @click="onNewGame">
        Nouvelle partie
      </button>
    </section>

    <Teleport to="body">
      <div v-if="reportsOpen" class="confirm-sheet" @click.self="reportsOpen = false">
        <div class="confirm-sheet__box reports-box" role="dialog" aria-modal="true" aria-labelledby="reports-title">
          <h4 id="reports-title">Mots signalés</h4>
          <p>Un mot signalé ne revient plus dans les manches. Le remettre le replace dans le dictionnaire et le retire de cette liste.</p>
          <p v-if="gameState.status === 'playing' && isClueGiver">Le chrono continue.</p>
          <p v-if="reportsError" class="reports-error">{{ reportsError }}</p>
          <p v-else-if="reportsLoading">Chargement…</p>
          <p v-else-if="!reports.length">Aucun mot signalé.</p>
          <ul v-else class="report-list">
            <li v-for="report in reports" :key="report.word">
              <strong>{{ report.word }}</strong>
              <p>{{ report.definition || 'Définition introuvable.' }}</p>
              <button type="button" class="tool-btn" @click="restoreWord(report)">Remettre</button>
            </li>
          </ul>
          <button type="button" class="tool-btn" @click="reportsOpen = false">Fermer</button>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="confirmAction" class="confirm-sheet" @click.self="confirmAction = ''">
        <div
          class="confirm-sheet__box"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="confirmAction === 'restart' ? 'restart-title' : 'stop-title'"
        >
          <h4 :id="confirmAction === 'restart' ? 'restart-title' : 'stop-title'">
            {{ confirmAction === 'restart' ? 'Recommencer la partie ?' : 'Arrêter la partie ?' }}
          </h4>
          <p>
            {{
              confirmAction === 'restart'
                ? 'Les manches repartent de zéro. Vos noms restent.'
                : 'Vous serez tous les deux déconnectés.'
            }}
          </p>
          <div class="confirm-sheet__actions">
            <button type="button" class="primary-btn" :disabled="saving" @click="confirmChoice">
              {{ confirmAction === 'restart' ? 'Oui, recommencer' : 'Oui, arrêter' }}
            </button>
            <button type="button" class="tool-btn" @click="confirmAction = ''">Annuler</button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.game-page {
  --game-accent: var(--teal);
  display: grid;
  gap: 1rem;
}

.game-bar {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.game-bar__titles {
  flex: 1;
  min-width: 0;
}

.game-bar__actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-shrink: 0;
}

.eyebrow {
  margin: 0;
  font-size: 0.72rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  font-weight: 700;
  color: var(--game-accent);
}

h2,
h3,
h4 {
  margin: 0;
  font-family: var(--display);
  font-weight: 600;
}

h2 {
  font-size: clamp(1.35rem, 3vw, 1.8rem);
}

h3 {
  font-size: 1.35rem;
}

.game-logo {
  width: 48px;
  height: 48px;
  flex-shrink: 0;
  border-radius: 14px;
  background: var(--surface-muted);
  border: 1px dashed var(--border);
}

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 22px;
  padding: 1.15rem 1.15rem 1.25rem;
  box-shadow: var(--shadow);
}

.card-desc,
.ready-line,
.wait-copy,
.recap-lead {
  margin: 0.35rem 0 0;
  color: var(--text-soft);
  font-size: 0.92rem;
}

.friend-banner {
  margin: 0;
  padding: 0.75rem 0.95rem;
  border-radius: 14px;
  background: var(--surface);
  border: 1px solid var(--border);
}

.friend-banner--ok {
  background: color-mix(in srgb, var(--teal) 14%, var(--surface));
  border-color: color-mix(in srgb, var(--teal) 45%, var(--taupe));
}

.friend-banner--error {
  color: #8a3d32;
  font-weight: 600;
}

.match-tools {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.55rem;
}

.tool-btn,
.primary-btn,
.action {
  min-height: 48px;
  border-radius: 12px;
  font-weight: 700;
}

.tool-btn {
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
}

.tool-btn--danger {
  background: color-mix(in srgb, #8a3d32 88%, black);
  border-color: transparent;
  color: white;
}

.name-form {
  display: flex;
  gap: 0.55rem;
  margin-top: 1rem;
}

.name-form input {
  flex: 1;
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 0.75rem 0.85rem;
  background: var(--cream);
  font-size: 16px;
}

.primary-btn {
  border: none;
  padding: 0.7rem 1.1rem;
  background: var(--teal);
  color: var(--cream);
}

.primary-btn:disabled,
.action:disabled,
.tool-btn:disabled {
  opacity: 0.45;
}

.ready-btn {
  width: 100%;
  margin-top: 1rem;
}

.round-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.timer {
  margin: 0;
  font-family: var(--display);
  font-size: 2rem;
  font-weight: 700;
  line-height: 1;
  color: var(--teal);
}

.timer--urgent {
  color: #8a3d32;
}

.dots {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-top: 0.9rem;
}

.dot {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--taupe) 70%, var(--ink));
  background: transparent;
}

.dot--ok {
  background: #2f8f4e;
  border-color: #2f8f4e;
}

.dot--bad {
  background: #c44536;
  border-color: #c44536;
}

.secret-word {
  margin: 1.1rem 0 0;
  text-align: center;
  font-family: var(--display);
  font-size: clamp(2rem, 8vw, 3.2rem);
  font-weight: 700;
  line-height: 1.1;
  overflow-wrap: anywhere;
}

.word-tools,
.recap-word__side {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.word-tools {
  justify-content: center;
  margin-top: 0.7rem;
}

.icon-btn {
  min-width: 40px;
  min-height: 40px;
  padding: 0 0.7rem;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
  font-weight: 800;
}

.icon-btn--light {
  border-color: transparent;
  background: color-mix(in srgb, white 18%, transparent);
  color: white;
}

.icon-btn:disabled {
  opacity: 0.7;
}

.definition {
  margin: 0.55rem 0 0;
  padding: 0.6rem 0.75rem;
  border-radius: 12px;
  background: var(--cream);
  color: var(--ink);
  font-weight: 500;
  font-size: 0.95rem;
  text-align: left;
}

.finish-list {
  list-style: none;
  margin: 0.9rem 0 0;
  padding: 0;
  display: grid;
  gap: 0.45rem;
  font-weight: 700;
}

.reports-btn {
  justify-self: start;
}

.reports-box {
  text-align: left;
  max-height: min(80vh, 40rem);
  overflow: auto;
}

.reports-box h4,
.reports-box p {
  text-align: left;
}

.reports-error {
  color: #8a3d32;
  font-weight: 600;
}

.report-list {
  list-style: none;
  margin: 0.9rem 0;
  padding: 0;
  display: grid;
  gap: 0.75rem;
}

.report-list li {
  display: grid;
  gap: 0.35rem;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid var(--border);
}

.report-state {
  color: var(--text-soft);
  font-size: 0.85rem;
}

.actions {
  display: grid;
  grid-template-columns: 1fr 1.25fr 1fr;
  gap: 0.55rem;
  margin-top: 1rem;
}

.action {
  border: none;
  color: white;
  font-size: 1.35rem;
}

.action--no {
  background: #c44536;
}

.action--pass {
  background: #7d7872;
  font-size: 1rem;
}

.action--yes {
  background: #2f8f4e;
}

.recap {
  margin-top: 0.8rem;
}

.recap-list {
  list-style: none;
  margin: 0.8rem 0 0;
  padding: 0;
  display: grid;
  gap: 0.4rem;
}

.recap-word {
  display: grid;
  gap: 0.45rem;
  padding: 0.55rem 0.7rem;
  border-radius: 12px;
  color: white;
  font-weight: 700;
}

.recap-word__row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
}

.recap-word em {
  font-style: normal;
  font-weight: 600;
  opacity: 0.9;
}

.recap-word--ok {
  background: #2f8f4e;
}

.recap-word--fail,
.recap-word--pass {
  background: #c44536;
}

.recap-bar {
  display: flex;
  justify-content: flex-end;
  margin-top: 1rem;
}

.confirm-sheet {
  position: fixed;
  inset: 0;
  z-index: 95;
  display: grid;
  place-items: center;
  padding: 1.1rem;
  background: color-mix(in srgb, var(--ink) 52%, transparent);
}

.confirm-sheet__box {
  width: min(26rem, 100%);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 22px;
  padding: 1.2rem 1.15rem 1.25rem;
  box-shadow: var(--shadow);
  text-align: center;
}

.confirm-sheet__box p {
  margin: 0.45rem 0 0;
  color: var(--text-soft);
}

.confirm-sheet__actions {
  display: grid;
  gap: 0.5rem;
  margin-top: 1rem;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@media (max-width: 720px) {
  .name-form,
  .match-tools {
    grid-template-columns: 1fr;
    flex-direction: column;
  }

  .name-form .primary-btn,
  .tool-btn {
    width: 100%;
  }
}
</style>
