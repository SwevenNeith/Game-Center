import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  bothNamed,
  emptyMotDePasseState,
  endMotDePasseState,
  parseMotDePasseState,
  withPlayerName,
} from './motDePasse.js'

describe('état Mot de Passe', () => {
  it('passe au salon quand les deux joueurs ont un nom', () => {
    let state = withPlayerName(emptyMotDePasseState(), 'host', 'Léa')
    assert.equal(state.status, 'naming')
    assert.equal(bothNamed(state), false)
    state = withPlayerName(state, 'guest', 'Tom')
    assert.equal(state.status, 'lobby')
    assert.equal(bothNamed(state), true)
    assert.equal(state.host.playerName, 'Léa')
    assert.equal(state.guest.playerName, 'Tom')
  })

  it('relit les noms enregistrés sur l’invitation', () => {
    const parsed = parseMotDePasseState({
      game_state: {
        status: 'lobby',
        host: { playerName: 'Léa' },
        guest: { playerName: 'Tom' },
      },
    })
    assert.equal(parsed.host.playerName, 'Léa')
    assert.equal(parsed.guest.playerName, 'Tom')
    assert.equal(endMotDePasseState(parsed).status, 'ended')
  })
})
