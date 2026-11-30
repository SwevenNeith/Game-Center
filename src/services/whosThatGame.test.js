import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  beginCountdown,
  beginPlaying,
  bothReady,
  emptyWhosThatState,
  markPlayerFinished,
  nextCursor,
  recordPlayerRound,
  restartWhosThatState,
  setRoundAccepted,
  syncPlayerRounds,
  withPlayerName,
  withReady,
} from './whosThatGame.js'

describe('état Who’s that Pokémon', () => {
  it('passe en lobby quand les deux noms sont là', () => {
    let state = emptyWhosThatState()
    state = withPlayerName(state, 'host', 'Léa')
    assert.equal(state.status, 'naming')
    state = withPlayerName(state, 'guest', 'Tom')
    assert.equal(state.status, 'lobby')
  })

  it('ne lance le compte à rebours que si les deux sont prêts', () => {
    let state = emptyWhosThatState()
    state.status = 'lobby'
    state.host.playerName = 'Léa'
    state.guest.playerName = 'Tom'
    state = withReady(state, 'host', true)
    assert.equal(bothReady(state), false)
    assert.equal(beginCountdown(state).status, 'lobby')
    state = withReady(state, 'guest', true)
    const next = beginCountdown(state)
    assert.equal(next.status, 'countdown')
    assert.ok(next.seed)
    assert.equal(beginPlaying(next).status, 'playing')
  })

  it('enregistre une manche sans toucher l’autre joueur', () => {
    let state = emptyWhosThatState()
    state = recordPlayerRound(state, 'host', {
      id: 25,
      name: 'Pikachu',
      artworkUrl: 'x',
      guess: 'Pikachu',
      ok: true,
    })
    assert.equal(state.host.rounds.length, 1)
    assert.equal(state.host.points, 1)
    assert.equal(state.guest.rounds.length, 0)
    state = recordPlayerRound(state, 'host', {
      index: 0,
      id: 25,
      name: 'Pikachu',
      guess: 'Pikachu',
      ok: true,
    })
    assert.equal(state.host.rounds.length, 1)
    state = syncPlayerRounds(state, 'guest', [
      { index: 0, id: 1, name: 'Bulbizarre', guess: 'etourmi', ok: false },
      { index: 1, id: 4, name: 'Salamèche', ok: true, guess: 'Salamèche' },
    ])
    assert.equal(state.host.rounds.length, 1)
    assert.equal(state.guest.rounds.length, 2)
    assert.equal(state.guest.points, 1)
    assert.equal(nextCursor(state.guest.rounds), 2)
    state = setRoundAccepted(state, 'guest', { id: 1, index: 0 }, true)
    assert.equal(state.guest.rounds[0].accepted, true)
    assert.equal(state.guest.points, 2)
    assert.equal(state.host.rounds.length, 1)
    state = syncPlayerRounds(state, 'guest', [
      { index: 0, id: 1, name: 'Bulbizarre', guess: 'etourmi', ok: false },
      { index: 1, id: 4, name: 'Salamèche', ok: true, guess: 'Salamèche' },
    ])
    assert.equal(state.guest.rounds[0].accepted, true)
    assert.equal(state.guest.points, 2)
    state = setRoundAccepted(state, 'guest', { id: 1, index: 0 }, false)
    assert.equal(state.guest.rounds[0].accepted, undefined)
    assert.equal(state.guest.points, 1)
    const found = setRoundAccepted(
      state,
      'host',
      { id: 25, index: 0 },
      true,
    )
    assert.equal(found.host.rounds[0].accepted, undefined)
    assert.equal(found.host.points, 1)
    const restarted = restartWhosThatState({ ...state, durationSeconds: 90, samePokemon: false })
    assert.equal(restarted.status, 'lobby')
    assert.equal(restarted.host.rounds.length, 0)
    assert.equal(restarted.durationSeconds, 90)
    assert.equal(restarted.samePokemon, false)
  })

  it('n’achève la partie duo que quand les deux chronos sont finis', () => {
    let state = emptyWhosThatState()
    state.status = 'playing'
    state = markPlayerFinished(state, 'host')
    assert.equal(state.status, 'playing')
    assert.equal(state.host.finished, true)
    assert.equal(state.guest.finished, false)
    state = markPlayerFinished(state, 'guest')
    assert.equal(state.status, 'done')
    assert.equal(state.guest.finished, true)
  })
})
