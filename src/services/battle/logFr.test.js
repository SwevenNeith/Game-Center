import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseBattleLog } from './logFr.js'
import { frenchDisplayName } from './pokeCache.js'

function set(species) {
  return { species, name: species, slug: species.toLowerCase() }
}

describe('nom français affiché', () => {
  it('prend le nom français complet de la forme', () => {
    assert.equal(
      frenchDisplayName({
        names: [{ language: { name: 'fr' }, name: 'Gueriaigle de Hisui' }, { language: { name: 'en' }, name: 'Hisuian Braviary' }],
        formNames: [{ language: { name: 'fr' }, name: 'Forme de Hisui' }],
        speciesNames: [{ language: { name: 'fr' }, name: 'Gueriaigle' }],
        slug: 'braviary-hisui',
      }),
      'Gueriaigle de Hisui',
    )
    assert.equal(
      frenchDisplayName({
        formNames: [{ language: { name: 'fr' }, name: 'Forme de Hisui' }],
        speciesNames: [{ language: { name: 'fr' }, name: 'Gueriaigle' }],
        slug: 'braviary-hisui',
      }),
      'Gueriaigle de Hisui',
    )
    assert.equal(
      frenchDisplayName({
        formNames: [{ language: { name: 'fr' }, name: "Raichu d'Alola" }],
        speciesNames: [{ language: { name: 'fr' }, name: 'Raichu' }],
        slug: 'raichu-alola',
      }),
      "Raichu d'Alola",
    )
    assert.equal(
      frenchDisplayName({
        speciesNames: [{ language: { name: 'fr' }, name: 'Pikachu' }],
        slug: 'pikachu',
      }),
      'Pikachu',
    )
  })

  it('affiche le nom français même si le journal est en anglais', () => {
    const log = [
      '|switch|p1a: Braviary-Hisui|Braviary-Hisui, L50|180/180',
      '|switch|p2a: Squirtle|Squirtle, L50|80/80',
      '|win|host',
    ].join('\n')
    const parsed = parseBattleLog(log, {
      hostSets: [{ species: 'Braviary-Hisui', name: 'Gueriaigle de Hisui', slug: 'braviary-hisui', pokemonId: 10240 }],
      guestSets: [{ species: 'Squirtle', name: 'Carapuce', slug: 'squirtle', pokemonId: 7 }],
    })
    assert.equal(parsed.events[0].host.name, 'Gueriaigle de Hisui')
    assert.equal(parsed.events[0].text, 'Gueriaigle de Hisui entre en combat.')
    assert.equal(parsed.events[1].guest.name, 'Carapuce')
  })
})

describe('parseBattleLog', () => {
  it('compte les dégâts même quand le KO arrive en 0 fnt', () => {
    const log = [
      '|switch|p1a: Pikachu|Pikachu, L50|100/100',
      '|switch|p2a: Carapuce|Squirtle, L50|80/80',
      '|turn|1',
      '|move|p1a: Pikachu|Thunderbolt|p2a: Carapuce',
      '|-damage|p2a: Carapuce|20/80',
      '|move|p1a: Pikachu|Thunderbolt|p2a: Carapuce',
      '|-damage|p2a: Carapuce|0 fnt',
      '|faint|p2a: Carapuce',
      '|win|host',
    ].join('\n')

    const parsed = parseBattleLog(log, {
      hostSets: [set('Pikachu')],
      guestSets: [set('Squirtle')],
      keepEvents: false,
    })
    assert.equal(parsed.hostStats[0].kos, 1)
    assert.equal(parsed.hostStats[0].damage, 80)
    assert.equal(parsed.hostStats[0].sent, 1)
    assert.equal(parsed.guestStats[0].sent, 1)
  })

  it('compte un KO direct 0 fnt après l’envoi', () => {
    const log = [
      '|switch|p1a: Pikachu|Pikachu, L50, M|100/100',
      '|switch|p2a: Carapuce|Squirtle, L50, M|80/80',
      '|turn|1',
      '|move|p1a: Pikachu|Thunderbolt|p2a: Carapuce',
      '|-damage|p2a: Carapuce|0 fnt',
      '|faint|p2a: Carapuce',
      '|win|host',
    ].join('\n')
    const parsed = parseBattleLog(log, {
      hostSets: [set('Pikachu')],
      guestSets: [set('Squirtle')],
      keepEvents: false,
    })
    assert.equal(parsed.hostStats[0].kos, 1)
    assert.equal(parsed.hostStats[0].damage, 80)
  })

  it('prépare les images et les PV pour revoir le combat', () => {
    const log = [
      '|switch|p1a: Pikachu|Pikachu, L50|100/100',
      '|switch|p2a: Carapuce|Squirtle, L50|80/80',
      '|turn|1',
      '|move|p1a: Pikachu|Thunderbolt|p2a: Carapuce',
      '|-supereffective|p2a: Carapuce',
      '|-damage|p2a: Carapuce|20/80',
      '|faint|p2a: Carapuce',
      '|win|host',
    ].join('\n')
    const parsed = parseBattleLog(log, {
      hostSets: [{ species: 'Pikachu', name: 'Pikachu', slug: 'pikachu', pokemonId: 25 }],
      guestSets: [{ species: 'Squirtle', name: 'Carapuce', slug: 'squirtle', pokemonId: 7 }],
    })
    assert.equal(parsed.events[0].host.id, 25)
    assert.equal(parsed.events[1].guest.name, 'Carapuce')
    const damage = parsed.events.find((event) => event.kind === 'damage')
    assert.equal(damage.guest.hp, 20)
    assert.equal(damage.guest.max, 80)
    assert.match(damage.text, /super efficace/)
    assert.match(parsed.events.map((event) => event.text).join(' '), /super efficace/)
  })

  it('ne prend pas le format du combat pour un match nul', () => {
    const log = [
      '|tier|[Gen 9] Custom Game',
      '|switch|p1a: Pikachu|Pikachu, L50, M|100/100',
      '|switch|p2a: Carapuce|Squirtle, L50, F|80/80',
      '|turn|1',
      '|move|p1a: Pikachu|Thunderbolt|p2a: Carapuce',
      '|-supereffective|p2a: Carapuce',
      '|-damage|p2a: Carapuce|0 fnt',
      '|faint|p2a: Carapuce',
      '|win|Local',
    ].join('\n')
    const parsed = parseBattleLog(log, {
      hostSets: [{ species: 'Pikachu', name: 'Pikachu', slug: 'pikachu', pokemonId: 25 }],
      guestSets: [{ species: 'Squirtle', name: 'Carapuce', slug: 'squirtle', pokemonId: 7 }],
    })
    assert.equal(parsed.events[0].kind, 'switch')
    assert.equal(parsed.events[0].host.name, 'Pikachu')
    assert.equal(parsed.events[0].host.hp, 100)
    assert.equal(parsed.events[1].guest.hp, 80)
    assert.notEqual(parsed.winner, 'tie')
    const damageAt = parsed.events.findIndex((event) => event.kind === 'damage')
    const faintAt = parsed.events.findIndex((event) => event.kind === 'faint')
    assert.ok(damageAt >= 0 && damageAt < faintAt)
    assert.equal(parsed.events[damageAt].guest.hp, 0)
    assert.equal(parsed.events[damageAt].guest.max, 80)
    assert.match(parsed.events[damageAt].text, /100/)
    assert.equal(parsed.events.some((event) => event.text === 'Match nul.'), false)
    assert.deepEqual(parsed.events[0].hostParty, [false])
    assert.deepEqual(parsed.events[damageAt].guestParty, [false])
    const faint = parsed.events[faintAt]
    assert.deepEqual(faint.guestParty, [true])
    assert.deepEqual(faint.hostParty, [false])
  })

  it('reconnaît une vraie égalité', () => {
    const parsed = parseBattleLog(['|switch|p1a: Pikachu|Pikachu, L50|10/10', '|tie'].join('\n'), {
      hostSets: [set('Pikachu')],
      guestSets: [],
    })
    assert.equal(parsed.winner, 'tie')
    assert.equal(parsed.events.at(-1).text, 'Match nul.')
    assert.equal(parsed.events[0].kind, 'switch')
  })

  it('grise seulement le Pokémon K.O. dans l’équipe', () => {
    const log = [
      '|switch|p1a: Pikachu|Pikachu, L50|100/100',
      '|switch|p2a: Carapuce|Squirtle, L50|80/80',
      '|move|p1a: Pikachu|Thunderbolt|p2a: Carapuce',
      '|-damage|p2a: Carapuce|0 fnt',
      '|faint|p2a: Carapuce',
    ].join('\n')
    const parsed = parseBattleLog(log, {
      hostSets: [set('Pikachu'), set('Raichu')],
      guestSets: [
        { species: 'Squirtle', name: 'Carapuce', slug: 'squirtle' },
        { species: 'Wartortle', name: 'Carabaffe', slug: 'wartortle' },
        { species: 'Blastoise', name: 'Tortank', slug: 'blastoise' },
      ],
    })
    const faint = parsed.events.find((event) => event.kind === 'faint')
    assert.deepEqual(faint.guestParty, [true, false, false])
    assert.equal(faint.guest.name, 'Carapuce')
    assert.deepEqual(faint.hostParty, [false, false])
    const damage = parsed.events.find((event) => event.kind === 'damage')
    assert.deepEqual(damage.guestParty, [false, false, false])
  })
})
