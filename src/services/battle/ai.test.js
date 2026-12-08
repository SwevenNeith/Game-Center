import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { makeChoiceRng, pickAction, pickForceSwitch, pickLead, pickMoveOrSwitch } from './ai.js'

function previewRequest(names) {
  return {
    teamPreview: true,
    side: {
      pokemon: names.map((name, index) => ({
        ident: `p1: ${name}`,
        details: `${name}, L50`,
        condition: '100/100',
        active: index === 0,
      })),
    },
  }
}

function turnRequest(moves, bench = ['Venusaur']) {
  return {
    active: [
      {
        moves: moves.map((move) => ({ move, id: move.toLowerCase(), disabled: false })),
        trapped: false,
      },
    ],
    side: {
      pokemon: [
        {
          ident: 'p1: Charizard',
          details: 'Charizard, L50',
          condition: '150/150',
          active: true,
        },
        ...bench.map((name) => ({
          ident: `p1: ${name}`,
          details: `${name}, L50`,
          condition: '160/160',
          active: false,
        })),
      ],
    },
  }
}

describe('choix aléatoires', () => {
  it('mélange l’ordre d’entrée et reste stable pour une même graine', () => {
    const request = previewRequest(['A', 'B', 'C', 'D', 'E', 'F'])
    const first = pickLead(request, { random: makeChoiceRng([1, 2, 3, 4], 1) })
    const again = pickLead(request, { random: makeChoiceRng([1, 2, 3, 4], 1) })
    const other = pickLead(request, { random: makeChoiceRng([9, 8, 7, 6], 1) })
    assert.equal(first, again)
    assert.notEqual(first, other)
    assert.match(first, /^team [1-6]{6}$/)
    assert.equal(new Set(first.slice(5)).size, 6)
  })

  it('peut faire entrer n’importe quel Pokémon encore en vie', () => {
    const request = {
      forceSwitch: [true],
      side: {
        pokemon: [
          { ident: 'p1: Charizard', details: 'Charizard, L50', condition: '0 fnt', active: true },
          { ident: 'p1: Venusaur', details: 'Venusaur, L50', condition: '160/160', active: false },
          { ident: 'p1: Blastoise', details: 'Blastoise, L50', condition: '160/160', active: false },
        ],
      },
    }
    const seen = new Set()
    for (let seed = 1; seed <= 24; seed += 1) {
      seen.add(pickForceSwitch(request, { random: makeChoiceRng(seed, 3) }))
    }
    assert.ok(seen.has('switch 2'))
    assert.ok(seen.has('switch 3'))
  })

  it('lance chaque attaque possible, et change parfois', () => {
    const request = turnRequest(['Flamethrower', 'AirSlash'], ['Venusaur', 'Blastoise'])
    const moves = new Set()
    const switches = new Set()
    for (let seed = 1; seed <= 80; seed += 1) {
      const choice = pickMoveOrSwitch(request, { random: makeChoiceRng(seed, 4), switchesInRow: 0 })
      if (choice.startsWith('move')) moves.add(choice)
      if (choice.startsWith('switch')) switches.add(choice)
    }
    assert.ok(moves.has('move 1'))
    assert.ok(moves.has('move 2'))
    assert.ok(switches.has('switch 2'))
    assert.ok(switches.has('switch 3'))
  })

  it('n’enchaîne pas les changements', () => {
    const request = turnRequest(['Flamethrower'], ['Venusaur'])
    const choice = pickAction(request, { random: () => 0, switchesInRow: 2 })
    assert.equal(choice, 'move 1')
  })
})
