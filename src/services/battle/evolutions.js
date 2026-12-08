import { COSMETIC_VARIETY, EXCLUDED_FORM } from './config.js'
import {
  getEvolutionChainByUrl,
  getPokemon,
  getPokemonForm,
  frenchDisplayName,
  getSpecies,
  pickLocalizedName,
} from './pokeCache.js'
function speciesIdFromUrl(url) {
  const match = String(url || '').match(/\/pokemon-species\/(\d+)\/?$/)
  return match ? Number(match[1]) : null
}

function collectLeaves(node, acc = []) {
  if (!node?.species) return acc
  if (!node.evolves_to?.length) {
    acc.push({
      slug: node.species.name,
      id: speciesIdFromUrl(node.species.url),
    })
    return acc
  }
  for (const child of node.evolves_to) collectLeaves(child, acc)
  return acc
}

function findChainNode(node, species) {
  if (!node?.species || !species) return null
  const id = speciesIdFromUrl(node.species.url)
  if (id === species.id || node.species.name === species.name) return node
  for (const child of node.evolves_to || []) {
    const found = findChainNode(child, species)
    if (found) return found
  }
  return null
}

function optionName(form, leafSpecies, pokemon) {
  return frenchDisplayName({
    names: form?.names,
    formNames: form?.form_names,
    speciesNames: leafSpecies?.names,
    slug: pokemon?.name || leafSpecies?.name,
  })
}

async function optionFromPokemon(pokemon, leafSpecies, extra = {}) {
  const formName = pokemon.forms?.[0]?.name
  let form = {}
  if (formName) {
    try {
      form = await getPokemonForm(formName)
    } catch {
      form = {}
    }
  }
  if (isExcludedBattleForm(pokemon.name, form)) return null
  return {
    speciesId: leafSpecies.id,
    pokemonId: pokemon.id,
    slug: pokemon.name,
    name: optionName(form, leafSpecies, pokemon),
    sprite: pokemon.sprites?.front_default,
    artwork:
      pokemon.sprites?.other?.['official-artwork']?.front_default ||
      pokemon.sprites?.front_default,
    isDefault: true,
    ...extra,
  }
}

export function isExcludedBattleForm(slug, form = {}) {
  if (form.is_mega || form.is_battle_only) return true
  if (EXCLUDED_FORM.test(slug)) return true
  if (COSMETIC_VARIETY.test(slug)) return true
  return false
}

async function varietyOption(variety, leafSpecies) {
  const slug = variety.pokemon?.name
  if (!slug) return null
  if (EXCLUDED_FORM.test(slug) || COSMETIC_VARIETY.test(slug)) return null
  const pokemon = await getPokemon(slug)
  const formName = pokemon.forms?.[0]?.name
  let form = {}
  if (formName) {
    try {
      form = await getPokemonForm(formName)
    } catch {
      form = {}
    }
  }
  if (isExcludedBattleForm(slug, form)) return null

  return {
    speciesId: leafSpecies.id,
    pokemonId: pokemon.id,
    slug: pokemon.name,
    name: optionName(form, leafSpecies, pokemon),
    sprite: pokemon.sprites?.front_default,
    artwork:
      pokemon.sprites?.other?.['official-artwork']?.front_default ||
      pokemon.sprites?.front_default,
    isDefault: Boolean(variety.is_default),
  }
}

async function optionsForSpecies(leafSpecies) {
  const varieties = leafSpecies.varieties?.length
    ? leafSpecies.varieties
    : [{ pokemon: { name: leafSpecies.name }, is_default: true }]
  const built = await Promise.all(
    varieties.map(async (variety) => {
      try {
        return await varietyOption(variety, leafSpecies)
      } catch {
        return null
      }
    }),
  )
  return built.filter(Boolean)
}

export async function getFinalEvolutions(speciesIdOrSlug) {
  const species = await getSpecies(speciesIdOrSlug)
  const chain = await getEvolutionChainByUrl(species.evolution_chain?.url)
  const start = chain?.chain ? findChainNode(chain.chain, species) : null
  const isFinalSpecies = !start?.evolves_to?.length

  let options = []
  if (isFinalSpecies) {
    options = await optionsForSpecies(species)
  } else {
    const leaves = collectLeaves(start)
    const unique = []
    const seen = new Set()
    for (const leaf of leaves) {
      const key = leaf.id || leaf.slug
      if (seen.has(key)) continue
      seen.add(key)
      unique.push(leaf)
    }
    const groups = await Promise.all(
      unique.map(async (leaf) => {
        const leafSpecies = await getSpecies(leaf.id || leaf.slug)
        return optionsForSpecies(leafSpecies)
      }),
    )
    options = groups.flat()
  }

  if (!options.length) {
    const pokemon = await getPokemon(species.id)
    const fallback = await optionFromPokemon(pokemon, species, { locked: true, isDefault: true })
    if (fallback) options.push(fallback)
  }

  const fromName = pickLocalizedName(species.names, species.name)
  return {
    fromId: species.id,
    fromSlug: species.name,
    fromName,
    locked: options.length <= 1,
    options,
    auto: options.length === 1 ? options[0] : null,
  }
}

export async function getFinalsForTeam(ids) {
  return Promise.all((ids || []).map((id) => getFinalEvolutions(id)))
}
