import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { definitionFromWikitext } from './wordDefinition.js'

describe('définition Wiktionnaire', () => {
  it('garde les deux premiers sens français', () => {
    const wikitext = `
== {{langue|en}} ==
=== {{S|nom|en}} ===
# House.
== {{langue|fr}} ==
=== {{S|étymologie}} ===
: Du latin.
=== {{S|nom|fr}} ===
'''maison''' {{f}}
# {{édifices|fr}} [[bâtiment|Bâtiment]] servant de [[logis]].
#* Une grande maison.
# [[Famille]] qui habite ensemble.
# Sens ignoré.
== {{langue|de}} ==
# Haus.
`
    assert.equal(
      definitionFromWikitext(wikitext),
      'Bâtiment servant de logis. · Famille qui habite ensemble.',
    )
  })

  it('reste vide sans section française', () => {
    assert.equal(definitionFromWikitext('== {{langue|en}} ==\n# House.'), '')
  })
})
