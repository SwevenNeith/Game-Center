<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import InviteFriendMenu from '../components/InviteFriendMenu.vue'
import {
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
  bothNamed,
  cloneMotDePasseState,
  emptyMotDePasseState,
  motDePasseStateKey,
  parseMotDePasseState,
  withPlayerName,
} from '../services/motDePasse.js'

const route = useRoute()
const router = useRouter()

const invite = ref(null)
const inviteError = ref('')
const endedNotice = ref('')
const nameDraft = ref('')
const enteredName = ref('')
const savingName = ref(false)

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
}

async function latestInvite(fallback) {
  if (!fallback?.id) return fallback
  const latest = await fetchInviteById(fallback.id)
  return latest.success ? latest.invite : fallback
}

async function patchState(mutator, extraFields) {
  if (!invite.value?.id) return { success: false, message: 'Aucune partie.' }
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const current = await latestInvite(invite.value)
    if (!current?.id) return { success: false, message: 'Invitation introuvable.' }
    const base = parseMotDePasseState(current)
    const next = mutator(cloneMotDePasseState(base))
    if (motDePasseStateKey(base) === motDePasseStateKey(next)) return { success: true, invite: current }
    next.rev = (Number(base.rev) || 0) + 1
    const result = await updateWhosThatState(current.id, next, Number(base.rev) || 0, extraFields)
    if (result.conflict) continue
    if (result.success) applyInvite(result.invite)
    else inviteError.value = result.message
    return result
  }
  inviteError.value = 'La partie a été mise à jour en même temps. Réessaie.'
  return { success: false, message: inviteError.value }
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
  await restoreSession()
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

    <section v-if="namesReady" class="card" aria-labelledby="ready-title">
      <h3 id="ready-title">Vous êtes connectés</h3>
      <p class="card-desc">
        {{ gameState.host.playerName }} et {{ gameState.guest.playerName }} sont dans la partie.
        Le plateau de Mot de Passe sera ajouté avec l’image du jeu.
      </p>
    </section>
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
h3 {
  margin: 0;
  font-family: var(--display);
  font-weight: 600;
}

h2 {
  font-size: clamp(1.35rem, 3vw, 1.8rem);
}

h3 {
  font-size: 1.4rem;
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

.card-desc {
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
  min-height: 44px;
  border: none;
  border-radius: 12px;
  padding: 0.7rem 1.1rem;
  background: var(--teal);
  color: var(--cream);
  font-weight: 700;
  flex-shrink: 0;
}

.primary-btn:disabled {
  opacity: 0.45;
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
  .name-form {
    flex-direction: column;
  }

  .primary-btn {
    min-height: 48px;
  }
}
</style>
