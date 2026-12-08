import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  eligibleStarterSpecies,
  isParadoxPokemon,
  LINE_MOVE_LEVEL,
  localPreview,
  mergeLineLevelMoves,
  PARADOX_SPECIES_IDS,
  previewNeedsNetwork,
} from './pokeapi.js'

describe('tirage aléatoire', () => {
  it('exclut les Pokémon Paradoxe', () => {
    assert.equal(isParadoxPokemon({ id: 1007 }), true)
    assert.equal(isParadoxPokemon({ id: 25 }), false)
    const pool = eligibleStarterSpecies([
      { id: 25, slug: 'pikachu' },
      { id: 1007, slug: 'koraidon' },
      { id: 3, slug: 'venusaur-mega' },
      { id: 6, slug: 'charizard' },
    ])
    assert.deepEqual(
      pool.map((item) => item.id),
      [25, 6],
    )
    assert.ok(PARADOX_SPECIES_IDS.has(984))
    assert.ok(!PARADOX_SPECIES_IDS.has(1000))
  })
})

function move(id, slug, levels) {
  return {
    move: { name: slug, url: `https://pokeapi.co/api/v2/move/${id}/` },
    version_group_details: levels.map(([level, group, method]) => ({
      move_learn_method: { name: method || 'level-up' },
      level_learned_at: level,
      version_group: { url: `https://pokeapi.co/api/v2/version-group/${group}/` },
    })),
  }
}

describe('capacités de la lignée jusqu’au niveau 50', () => {
  const pichu = [move(84, 'thunder-shock', [[1, 10], [8, 30]]), move(85, 'thunderbolt', [[26, 10], [25, 30]])]
  const raichu = [
    move(85, 'thunderbolt', [[1, 30]]),
    move(87, 'thunder', [[60, 30]]),
    move(344, 'volt-tackle', [[0, 30, 'egg'], [99, 16]]),
  ]

  it('garde le jeu le plus récent, jusqu’au niveau 50, pour toute la branche', () => {
    assert.equal(LINE_MOVE_LEVEL, 50)
    const fromBaby = mergeLineLevelMoves([pichu, raichu])
    const fromFinal = mergeLineLevelMoves([raichu, pichu])
    assert.deepEqual(fromBaby, fromFinal)
    assert.deepEqual(
      fromBaby.map((entry) => [entry.slug, entry.level]),
      [
        ['thunderbolt', 1],
        ['thunder-shock', 8],
      ],
    )
  })
})

describe('aperçu des infos', () => {
  it('affiche le numéro sans appel réseau', () => {
    assert.equal(previewNeedsNetwork({ number: true }), false)
    assert.equal(previewNeedsNetwork({ number: true, types: true }), true)
    const preview = localPreview({ id: 25, slug: 'pikachu', fr: 'Pikachu' })
    assert.equal(preview.id, 25)
    assert.equal(preview.englishName, 'Pikachu')
    assert.equal(preview.previewFlags.number, true)
  })
})
