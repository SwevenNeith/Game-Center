import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { FRENCH_WORDS, pickWords } from './frenchWords.js'
import {
  advanceAfterRecap,
  bothNamed,
  bothReady,
  dealRound,
  emptyMotDePasseState,
  endMotDePasseState,
  expireRound,
  judgeWord,
  parseMotDePasseState,
  restartMotDePasse,
  ROUND_MS,
  roundRule,
  startRoundTimer,
  withPlayerName,
  withReady,
} from './motDePasse.js'

function named() {
  return withPlayerName(withPlayerName(emptyMotDePasseState(), 'host', 'Léa'), 'guest', 'Tom')
}

function playing(words, roundIndex = 0) {
  const state = dealRound({ ...named(), clueGiver: 'host', roundIndex }, words)
  return startRoundTimer(state, 1_000)
}

describe('état Mot de Passe', () => {
  it('passe au salon quand les deux joueurs ont un nom', () => {
    let state = withPlayerName(emptyMotDePasseState(), 'host', 'Léa')
    assert.equal(state.status, 'naming')
    assert.equal(bothNamed(state), false)
    state = withPlayerName(state, 'guest', 'Tom')
    assert.equal(state.status, 'lobby')
    assert.equal(bothNamed(state), true)
  })

  it('relit une manche en cours', () => {
    const parsed = parseMotDePasseState({
      game_state: {
        status: 'playing',
        clueGiver: 'guest',
        roundIndex: 1,
        host: { playerName: 'Léa', ready: false },
        guest: { playerName: 'Tom', ready: false },
        words: [{ text: 'maison', result: 'ok' }, { text: 'fleur', result: '' }],
        cursor: 1,
      },
    })
    assert.equal(parsed.clueGiver, 'guest')
    assert.equal(roundRule(parsed).total, 8)
    assert.equal(parsed.words[1].text, 'fleur')
    assert.equal(endMotDePasseState(parsed).status, 'ended')
  })

  it('ouvre la manche sans lancer le chrono', () => {
    const state = dealRound({ ...named(), clueGiver: 'guest' }, ['maison', 'fleur'])
    assert.equal(state.status, 'word')
    assert.equal(state.words[0].text, 'maison')
    assert.equal(state.endsAt, null)
    const started = startRoundTimer(state, 5_000)
    assert.equal(started.status, 'playing')
    assert.equal(started.words[0].text, 'maison')
    assert.equal(started.cursor, 0)
    assert.equal(new Date(started.endsAt).getTime() - 5_000, ROUND_MS)
  })

  it('s’arrête à 5 mots validés', () => {
    let state = playing(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'])
    for (const word of ['ok', 'fail', 'ok', 'ok', 'ok']) {
      state = judgeWord(state, word)
    }
    assert.equal(state.status, 'playing')
    state = judgeWord(state, 'ok')
    assert.equal(state.status, 'recap')
    assert.equal(state.roundEnd, 'success')
    assert.equal(state.words.filter((word) => word.result === 'ok').length, 5)
  })

  it('s’arrête quand 5 validations deviennent impossibles', () => {
    let eight = playing(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], 1)
    eight = judgeWord(eight, 'fail')
    eight = judgeWord(eight, 'pass')
    eight = judgeWord(eight, 'fail')
    assert.equal(eight.status, 'playing')
    eight = judgeWord(eight, 'pass')
    assert.equal(eight.roundEnd, 'impossible')

    let five = playing(['a', 'b', 'c', 'd', 'e'], 4)
    five = judgeWord(five, 'pass')
    assert.equal(five.roundEnd, 'impossible')
    assert.equal(roundRule(five).total, 5)
  })

  it('clôt la manche quand le temps est écoulé', () => {
    const state = playing(['maison'])
    assert.equal(expireRound(state, new Date(state.endsAt).getTime() - 1).status, 'playing')
    const ended = expireRound(state, new Date(state.endsAt).getTime())
    assert.equal(ended.status, 'recap')
    assert.equal(ended.roundEnd, 'time')
    assert.equal(ended.words[0].result, '')
  })

  it('passe à la manche suivante ou inverse les rôles', () => {
    const words = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']
    let state = playing(words)
    for (let count = 0; count < 5; count += 1) state = judgeWord(state, 'ok')
    const next = advanceAfterRecap(state, ['j', 'k', 'l', 'm', 'n', 'o', 'p', 'q'])
    assert.equal(next.roundIndex, 1)
    assert.equal(next.clueGiver, 'host')
    assert.equal(next.status, 'word')
    assert.equal(next.words[0].text, 'j')

    let failed = playing(words, 1)
    for (let count = 0; count < 4; count += 1) failed = judgeWord(failed, 'fail')
    const swapped = advanceAfterRecap(failed, ['z', 'y', 'x', 'w', 'v', 'u', 't', 's', 'r'])
    assert.equal(swapped.clueGiver, 'guest')
    assert.equal(swapped.roundIndex, 0)
    assert.equal(swapped.passes, 1)
    assert.equal(swapped.words.length, 9)
    assert.equal(swapped.words[0].text, 'z')
    assert.equal(swapped.turns.length, 1)
    assert.equal(swapped.turns[0].role, 'host')
    assert.equal(swapped.turns[0].roundIndex, 1)

    const secondFail = advanceAfterRecap(
      { ...swapped, status: 'recap', roundIndex: 0, roundEnd: 'time' },
      ['autre'],
    )
    assert.equal(secondFail.status, 'finished')
    assert.equal(secondFail.passes, 1)
    assert.equal(secondFail.words[0].text, 'z')
    assert.equal(secondFail.turns.length, 2)
    assert.equal(secondFail.turns[1].role, 'guest')
    assert.equal(secondFail.turns[1].roundIndex, 0)

    let last = playing(['a', 'b', 'c', 'd', 'e'], 4)
    for (let count = 0; count < 5; count += 1) last = judgeWord(last, 'ok')
    const cycle = advanceAfterRecap(last, ['maison'])
    assert.equal(cycle.clueGiver, 'guest')
    assert.equal(cycle.roundIndex, 0)
    assert.equal(cycle.status, 'word')
    assert.equal(cycle.passes, 1)
    assert.equal(cycle.usedWords.includes('a'), true)
    assert.equal(cycle.usedWords.includes('maison'), true)

    const done = advanceAfterRecap(
      { ...cycle, status: 'recap', roundIndex: 4, roundEnd: 'success' },
      ['autre'],
    )
    assert.equal(done.status, 'finished')
    assert.equal(done.passes, 1)
    assert.equal(done.words[0].text, 'maison')
    assert.equal(done.turns[0].roundIndex, 4)
    assert.equal(done.turns[0].completed, true)
    assert.equal(done.turns[1].roundIndex, 4)
    assert.equal(done.turns[1].completed, true)
    assert.equal(restartMotDePasse(done).status, 'lobby')
    assert.equal(restartMotDePasse(done).turns.length, 0)
  })

  it('recommence en gardant les noms', () => {
    const state = restartMotDePasse(playing(['maison']))
    assert.equal(state.status, 'lobby')
    assert.equal(state.host.playerName, 'Léa')
    assert.equal(state.guest.playerName, 'Tom')
    assert.equal(bothReady(state), false)
    assert.equal(state.words.length, 0)
  })

  it('pioche des mots français différents', () => {
    assert.equal(FRENCH_WORDS.length > 2500, true)
    assert.equal(FRENCH_WORDS.length < 5000, true)
    assert.equal(FRENCH_WORDS.includes('maison'), true)
    assert.equal(FRENCH_WORDS.some((word) => word.includes('-')), false)
    assert.equal(FRENCH_WORDS.includes('kursaal'), false)
    assert.equal(FRENCH_WORDS.includes('bout-rimé'), false)
    assert.equal(FRENCH_WORDS.includes('nazi'), false)
    const first = pickWords(9, [], () => 0.2)
    const second = pickWords(8, first, () => 0.2)
    assert.equal(first.length, 9)
    assert.equal(new Set(first).size, 9)
    assert.equal(second.some((word) => first.includes(word)), false)

    const keep = new Set(FRENCH_WORDS.slice(0, 2))
    const exclude = FRENCH_WORDS.filter((word) => !keep.has(word))
    const drawn = pickWords(5, exclude, () => 0.2)
    assert.equal(drawn.length, 5)
    assert.equal(new Set(drawn).size, 5)
    assert.equal(drawn.filter((word) => keep.has(word)).length, 2)
  })
})
