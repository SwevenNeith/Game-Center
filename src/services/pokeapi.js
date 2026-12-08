const API = 'https://pokeapi.co/api/v2'
const GRAPHQL = 'https://beta.pokeapi.co/graphql/v1beta'
const INDEX_KEY = 'gamecenter.pokedex-index-v1'

const memory = {
  index: null,
  indexPromise: null,
  pokemon: new Map(),
  species: new Map(),
  names: new Map(),
  types: new Map(),
  abilities: new Map(),
  items: new Map(),
  evolution: new Map(),
  moves: new Map(),
  lineMoves: new Map(),
}

export const LINE_MOVE_LEVEL = 50

export const TYPE_COLORS = {
  normal: '#A8A878',
  fire: '#F08030',
  water: '#6890F0',
  electric: '#F8D030',
  grass: '#78C850',
  ice: '#98D8D8',
  fighting: '#C03028',
  poison: '#A040A0',
  ground: '#E0C068',
  flying: '#A890F0',
  psychic: '#F85888',
  bug: '#A8B820',
  rock: '#B8A038',
  ghost: '#705898',
  dragon: '#7038F8',
  dark: '#705848',
  steel: '#B8B8D0',
  fairy: '#EE99AC',
  stellar: '#40B5A4',
}

export const STAT_LABELS = {
  hp: 'PV',
  attack: 'Attaque',
  defense: 'Défense',
  'special-attack': 'Atq. Spé.',
  'special-defense': 'Déf. Spé.',
  speed: 'Vitesse',
}

const DAMAGE_CLASS_FR = {
  physical: 'Physique',
  special: 'Spécial',
  status: 'Statut',
}

const TYPE_FR = {
  normal: 'Normal',
  fire: 'Feu',
  water: 'Eau',
  electric: 'Électrik',
  grass: 'Plante',
  ice: 'Glace',
  fighting: 'Combat',
  poison: 'Poison',
  ground: 'Sol',
  flying: 'Vol',
  psychic: 'Psy',
  bug: 'Insecte',
  rock: 'Roche',
  ghost: 'Spectre',
  dragon: 'Dragon',
  dark: 'Ténèbres',
  steel: 'Acier',
  fairy: 'Fée',
}

const GENERATION_FR = {
  i: 'I',
  ii: 'II',
  iii: 'III',
  iv: 'IV',
  v: 'V',
  vi: 'VI',
  vii: 'VII',
  viii: 'VIII',
  ix: 'IX',
}

const HABITAT_FR = {
  cave: 'Grotte',
  forest: 'Forêt',
  grassland: 'Prairie',
  mountain: 'Montagne',
  rare: 'Rare',
  'rough-terrain': 'Terrain accidenté',
  sea: 'Mer',
  urban: 'Urbain',
  'waters-edge': 'Berge',
}

const COLOR_FR = {
  black: 'Noir',
  blue: 'Bleu',
  brown: 'Brun',
  gray: 'Gris',
  green: 'Vert',
  pink: 'Rose',
  purple: 'Violet',
  red: 'Rouge',
  white: 'Blanc',
  yellow: 'Jaune',
}

const EGG_FR = {
  monster: 'Monstre',
  water1: 'Aquatique 1',
  water2: 'Aquatique 2',
  water3: 'Aquatique 3',
  bug: 'Insectoïde',
  flying: 'Aérien',
  field: 'Terrestre',
  ground: 'Terrestre',
  fairy: 'Fée',
  plant: 'Végétal',
  humanshape: 'Humanoïde',
  mineral: 'Minéral',
  amorphous: 'Amorphe',
  dragon: 'Dragon',
  ditto: 'Métamorph',
  undiscovered: 'Inconnu',
}

const GROWTH_FR = {
  slow: 'Lente',
  medium: 'Moyenne',
  fast: 'Rapide',
  'medium-slow': 'Parabolique',
  'slow-then-very-fast': 'Lente puis très rapide',
  'fast-then-very-slow': 'Rapide puis très lente',
}

const REMOTE_PREVIEW_FLAGS = [
  'cry',
  'genus',
  'types',
  'evolutionStatus',
  'size',
  'abilities',
  'stats',
  'generation',
  'habitat',
  'color',
  'eggGroups',
  'flavors',
  'moves',
]

const TRIGGER_FR = {
  'level-up': 'Monte de niveau',
  trade: 'Échange',
  'use-item': 'Utilise un objet',
  shed: 'Place libre dans l’équipe + Poké Ball',
  spin: 'Tourne sur soi-même',
  'tower-of-darkness': 'Tour des Ténèbres',
  'tower-of-waters': 'Tour des Eaux',
  'three-critical-hits': 'Trois coups critiques',
  'take-damage': 'Subit des dégâts',
  other: 'Condition spéciale',
  'agile-style-move': 'Capacité style Agile',
  'strong-style-move': 'Capacité style Puissant',
  'recoil-damage': 'Dégâts de recul',
}

function speciesIdFromUrl(url) {
  const match = String(url || '').match(/\/pokemon-species\/(\d+)\/?$/)
  return match ? Number(match[1]) : null
}

function idFromUrl(url, kind) {
  const match = String(url || '').match(new RegExp(`/${kind}/(\\d+)/?$`))
  return match ? Number(match[1]) : null
}

function prettySlug(slug) {
  return String(slug || '')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function pickLocalizedName(entries, fallback) {
  const fr = entries?.find((entry) => entry.language?.name === 'fr')
  return fr?.name || prettySlug(fallback)
}

function pickLocalizedGenus(entries) {
  const fr = entries?.find((entry) => entry.language?.name === 'fr')
  const en = entries?.find((entry) => entry.language?.name === 'en')
  return cleanText(fr?.genus || en?.genus || '')
}

function cleanText(value) {
  return String(value || '')
    .replace(/\f/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

async function fetchJson(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`PokéAPI ${response.status}`)
  return response.json()
}

async function loadIndexFromApi() {
  const data = await fetchJson(`${API}/pokemon-species?limit=2000`)
  const index = (data.results || [])
    .map((entry) => {
      const id = speciesIdFromUrl(entry.url)
      return id
        ? {
            id,
            slug: entry.name,
            en: entry.name.replace(/-/g, ' '),
            fr: '',
          }
        : null
    })
    .filter(Boolean)

  try {
    const graphql = await fetch(GRAPHQL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(2500),
      body: JSON.stringify({
        query: `query {
          pokemon_v2_pokemonspeciesname(where: { pokemon_v2_language: { name: { _eq: "fr" } } }) {
            name
            pokemon_species_id
          }
        }`,
      }),
    })
    if (graphql.ok) {
      const json = await graphql.json()
      const names = json?.data?.pokemon_v2_pokemonspeciesname || []
      const byId = new Map(names.map((row) => [row.pokemon_species_id, row.name]))
      for (const item of index) {
        if (byId.has(item.id)) item.fr = byId.get(item.id)
      }
    }
  } catch {
    // Les noms FR viendront des fiches espèce.
  }

  return index
}

export async function loadPokedexIndex() {
  if (memory.index) return memory.index
  if (memory.indexPromise) return memory.indexPromise

  memory.indexPromise = (async () => {
    try {
      const cached = localStorage.getItem(INDEX_KEY)
      if (cached) {
        const parsed = JSON.parse(cached)
        if (Array.isArray(parsed) && parsed.length > 800) {
          memory.index = parsed
          return parsed
        }
      }
    } catch {
      // ignore cache corrompu
    }

    const index = await loadIndexFromApi()
    memory.index = index
    try {
      localStorage.setItem(INDEX_KEY, JSON.stringify(index))
    } catch {
      // quota
    }
    return index
  })()

  try {
    return await memory.indexPromise
  } finally {
    memory.indexPromise = null
  }
}

function normalizeQuery(query) {
  return String(query || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export async function searchPokemon(query, limit = 12) {
  const q = normalizeQuery(query)
  if (!q) return []

  const index = await loadPokedexIndex()
  const asNumber = Number(q.replace(/^#/, ''))
  const numeric = Number.isInteger(asNumber) && asNumber > 0

  const scored = []
  for (const item of index) {
    const fr = normalizeQuery(item.fr)
    const en = normalizeQuery(item.en)
    const slug = normalizeQuery(item.slug)
    const num = String(item.id)

    let score = 0
    if (numeric && item.id === asNumber) score = 100
    else if (fr === q || en === q || slug === q || num === q) score = 90
    else if (fr.startsWith(q) || en.startsWith(q) || slug.startsWith(q)) score = 70
    else if (fr.includes(q) || en.includes(q) || slug.includes(q) || num.includes(q)) score = 40

    if (score) scored.push({ ...item, score })
  }

  scored.sort((a, b) => b.score - a.score || a.id - b.id)
  return scored.slice(0, limit)
}

async function getSpecies(id) {
  if (memory.species.has(id)) return memory.species.get(id)
  const data = await fetchJson(`${API}/pokemon-species/${id}`)
  memory.species.set(id, data)
  return data
}

async function getPokemon(idOrSlug) {
  const key = String(idOrSlug)
  if (memory.pokemon.has(key)) return memory.pokemon.get(key)
  const data = await fetchJson(`${API}/pokemon/${idOrSlug}`)
  memory.pokemon.set(key, data)
  memory.pokemon.set(String(data.id), data)
  return data
}

async function getNamedResource(kind, name) {
  if (!name) return ''
  const key = `${kind}:${name}`
  if (memory.names.has(key)) return memory.names.get(key)
  try {
    const data = await fetchJson(`${API}/${kind}/${name}`)
    const label = pickLocalizedName(data.names, name)
    memory.names.set(key, label)
    return label
  } catch {
    const fallback = prettySlug(name)
    memory.names.set(key, fallback)
    return fallback
  }
}

async function getTypeInfo(name) {
  if (memory.types.has(name)) return memory.types.get(name)
  const data = await fetchJson(`${API}/type/${name}`)
  const info = {
    slug: name,
    name: pickLocalizedName(data.names, name),
    color: TYPE_COLORS[name] || '#888',
    doubleFrom: (data.damage_relations?.double_damage_from || []).map((entry) => entry.name),
    halfFrom: (data.damage_relations?.half_damage_from || []).map((entry) => entry.name),
    noneFrom: (data.damage_relations?.no_damage_from || []).map((entry) => entry.name),
  }
  memory.types.set(name, info)
  return info
}

async function getAbilityInfo(name) {
  if (memory.abilities.has(name)) return memory.abilities.get(name)
  const data = await fetchJson(`${API}/ability/${name}`)
  const effectFr = data.effect_entries?.find((entry) => entry.language?.name === 'fr')
  const flavor = [...(data.flavor_text_entries || [])]
    .reverse()
    .find((entry) => entry.language?.name === 'fr')
  const info = {
    slug: name,
    name: pickLocalizedName(data.names, name),
    effect: cleanText(effectFr?.short_effect || effectFr?.effect || flavor?.flavor_text || ''),
  }
  memory.abilities.set(name, info)
  return info
}

async function getItemName(name) {
  if (!name) return ''
  if (memory.items.has(name)) return memory.items.get(name)
  const label = await getNamedResource('item', name)
  memory.items.set(name, label)
  return label
}

function nameFromIndex(slug, id) {
  const item = memory.index?.find((entry) => entry.slug === slug || entry.id === id)
  return item?.fr || prettySlug(slug)
}

function genderLabel(rate) {
  if (rate == null || rate < 0) return 'Asexué'
  const female = (rate / 8) * 100
  const male = 100 - female
  if (female === 0) return '100 % mâle'
  if (male === 0) return '100 % femelle'
  return `${male % 1 ? male.toFixed(1) : male} % mâle · ${female % 1 ? female.toFixed(1) : female} % femelle`
}

function combineWeaknesses(types) {
  const multipliers = {}
  for (const type of types) {
    for (const slug of type.doubleFrom) multipliers[slug] = (multipliers[slug] ?? 1) * 2
    for (const slug of type.halfFrom) multipliers[slug] = (multipliers[slug] ?? 1) * 0.5
    for (const slug of type.noneFrom) multipliers[slug] = 0
  }

  const groups = { x4: [], x2: [], x05: [], x025: [], x0: [] }
  for (const [slug, value] of Object.entries(multipliers)) {
    if (value === 4) groups.x4.push(slug)
    else if (value === 2) groups.x2.push(slug)
    else if (value === 0.5) groups.x05.push(slug)
    else if (value === 0.25) groups.x025.push(slug)
    else if (value === 0) groups.x0.push(slug)
  }
  return groups
}

function collectFlavorGroups(entries) {
  const byVersion = new Map()
  for (const entry of entries || []) {
    const version = entry.version?.name
    if (!version || entry.language?.name !== 'fr') continue
    const text = cleanText(entry.flavor_text)
    if (!text) continue
    byVersion.set(version, text)
  }

  const grouped = new Map()
  for (const [version, text] of byVersion) {
    if (!grouped.has(text)) grouped.set(text, [])
    grouped.get(text).push(version)
  }
  return [...grouped.entries()].map(([text, versions]) => ({
    text,
    versions: versions.filter(Boolean),
  }))
}

function flattenEvolution(node, acc = [], fromSlug = null) {
  const slug = node.species?.name
  const id = speciesIdFromUrl(node.species?.url)
  acc.push({
    id,
    slug,
    fromSlug,
    details: node.evolution_details || [],
    isLeaf: !node.evolves_to?.length,
  })
  for (const child of node.evolves_to || []) {
    flattenEvolution(child, acc, slug)
  }
  return acc
}

async function formatEvolutionDetails(details) {
  if (!details?.length) return []
  const lines = []
  for (const detail of details) {
    const parts = []
    const trigger = TRIGGER_FR[detail.trigger?.name] || prettySlug(detail.trigger?.name)
    if (trigger) parts.push(trigger)
    if (detail.min_level) parts.push(`niveau ${detail.min_level}`)
    if (detail.item?.name) parts.push(await getItemName(detail.item.name))
    if (detail.held_item?.name) parts.push(`tient ${await getItemName(detail.held_item.name)}`)
    if (detail.known_move?.name) {
      parts.push(`connaît ${prettySlug(detail.known_move.name)}`)
    }
    if (detail.known_move_type?.name) {
      const typeName = await getNamedResource('type', detail.known_move_type.name)
      parts.push(`connaît une capacité ${typeName}`)
    }
    if (detail.min_happiness) parts.push(`bonheur ≥ ${detail.min_happiness}`)
    if (detail.min_affection) parts.push(`affection ≥ ${detail.min_affection}`)
    if (detail.min_beauty) parts.push(`beauté ≥ ${detail.min_beauty}`)
    if (detail.time_of_day) {
      parts.push(detail.time_of_day === 'day' ? 'le jour' : detail.time_of_day === 'night' ? 'la nuit' : detail.time_of_day)
    }
    if (detail.location?.name) parts.push(`à ${prettySlug(detail.location.name)}`)
    if (detail.gender === 1) parts.push('femelle')
    if (detail.gender === 2) parts.push('mâle')
    if (detail.needs_overworld_rain) parts.push('sous la pluie')
    if (detail.turn_upside_down) parts.push('console à l’envers')
    if (detail.relative_physical_stats === 1) parts.push('Attaque > Défense')
    if (detail.relative_physical_stats === -1) parts.push('Attaque < Défense')
    if (detail.relative_physical_stats === 0 && detail.relative_physical_stats != null) {
      parts.push('Attaque = Défense')
    }
    if (detail.trade_species?.name) parts.push(`contre ${prettySlug(detail.trade_species.name)}`)
    if (parts.length) lines.push(parts.join(' · '))
  }
  return [...new Set(lines)]
}

async function getEvolution(url) {
  if (!url) return null
  if (memory.evolution.has(url)) return memory.evolution.get(url)
  const data = await fetchJson(url)
  memory.evolution.set(url, data)
  return data
}

function typeLabel(slug) {
  if (!slug) return null
  return {
    slug,
    name: TYPE_FR[slug] || prettySlug(slug),
    color: TYPE_COLORS[slug] || '#888',
  }
}

function generationLabel(slug) {
  if (!slug) return ''
  const roman = GENERATION_FR[String(slug).replace('generation-', '')]
  return roman ? `Génération ${roman}` : prettySlug(slug)
}

function habitatLabel(slug) {
  if (!slug) return ''
  return HABITAT_FR[slug] || prettySlug(slug)
}

function colorLabel(slug) {
  if (!slug) return ''
  return COLOR_FR[slug] || prettySlug(slug)
}

function eggLabel(slug) {
  if (!slug) return ''
  return EGG_FR[slug] || prettySlug(slug)
}

function growthLabel(slug) {
  if (!slug) return ''
  return GROWTH_FR[slug] || prettySlug(slug)
}

async function mapPool(items, limit, fn) {
  const results = new Array(items.length)
  let cursor = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await fn(items[index], index)
    }
  })
  await Promise.all(workers)
  return results
}

async function getMoveBrief(id) {
  const key = String(id)
  if (memory.moves.has(key)) return memory.moves.get(key)
  try {
    const data = await fetchJson(`${API}/move/${id}`)
    const info = {
      id: data.id,
      slug: data.name,
      name: pickLocalizedName(data.names, data.name),
      power: data.power,
      accuracy: data.accuracy,
      pp: data.pp,
      typeSlug: data.type?.name || '',
      classSlug: data.damage_class?.name || '',
    }
    memory.moves.set(key, info)
    return info
  } catch {
    const info = { id, name: '', typeSlug: '', classSlug: '' }
    memory.moves.set(key, info)
    return info
  }
}

async function getMoveDetails(ids) {
  const unique = [...new Set(ids)].filter(Boolean)
  if (!unique.length) return new Map()
  const rows = await mapPool(unique, 6, (id) => getMoveBrief(id))
  return new Map(rows.filter((row) => row?.id).map((row) => [row.id, row]))
}

function versionGroupId(detail) {
  const match = String(detail?.version_group?.url || '').match(/\/version-group\/(\d+)\/?$/)
  return match ? Number(match[1]) : 0
}

export function movesUpToLevel(moves, maxLevel = LINE_MOVE_LEVEL) {
  const levelUps = []
  for (const entry of moves || []) {
    for (const detail of entry.version_group_details || []) {
      if (detail.move_learn_method?.name === 'level-up' && detail.level_learned_at > 0) levelUps.push(detail)
    }
  }
  const latest = levelUps.reduce((max, detail) => Math.max(max, versionGroupId(detail)), 0)
  const learned = []
  for (const entry of moves || []) {
    const levels = (entry.version_group_details || [])
      .filter((detail) => detail.move_learn_method?.name === 'level-up' && detail.level_learned_at > 0)
      .filter((detail) => versionGroupId(detail) === latest)
      .map((detail) => detail.level_learned_at)
    if (!levels.length) continue
    const level = Math.min(...levels)
    if (level > maxLevel) continue
    learned.push({
      slug: entry.move?.name,
      id: idFromUrl(entry.move?.url, 'move'),
      level,
    })
  }
  return learned
}

export function mergeLineLevelMoves(moveLists, maxLevel = LINE_MOVE_LEVEL) {
  const byId = new Map()
  for (const moves of moveLists || []) {
    for (const move of movesUpToLevel(moves, maxLevel)) {
      if (!move.id) continue
      const previous = byId.get(move.id)
      if (!previous || move.level < previous.level) byId.set(move.id, move)
    }
  }
  return [...byId.values()].sort((a, b) => a.level - b.level || a.id - b.id)
}

async function lineLevelMoves(speciesId, maxLevel = LINE_MOVE_LEVEL) {
  const species = await getSpecies(speciesId)
  const key = `${species.evolution_chain?.url || species.id}:${maxLevel}`
  if (memory.lineMoves.has(key)) return memory.lineMoves.get(key)
  const evolution = await getEvolution(species.evolution_chain?.url)
  const members = evolution?.chain ? flattenEvolution(evolution.chain) : [{ id: species.id }]
  const pokemons = await mapPool(members, 4, async (member) => {
    if (!member.id) return null
    try {
      return await getPokemon(member.id)
    } catch {
      return null
    }
  })
  const merged = mergeLineLevelMoves(
    pokemons.filter(Boolean).map((pokemon) => pokemon.moves),
    maxLevel,
  )
  memory.lineMoves.set(key, merged)
  return merged
}

function pickLevelUpMoves(moves) {
  const learned = []
  for (const entry of moves || []) {
    const levels = (entry.version_group_details || [])
      .filter((detail) => detail.move_learn_method?.name === 'level-up' && detail.level_learned_at > 0)
      .map((detail) => detail.level_learned_at)
    if (!levels.length) continue
    learned.push({
      slug: entry.move.name,
      id: idFromUrl(entry.move.url, 'move'),
      level: Math.min(...levels),
    })
  }
  learned.sort((a, b) => a.level - b.level || a.id - b.id)
  return learned
}

async function evolutionStatusOf(species) {
  const evolutionData = await getEvolution(species.evolution_chain?.url)
  const chainFlat = evolutionData?.chain ? flattenEvolution(evolutionData.chain) : []
  if (chainFlat.length <= 1) return 'Forme unique'
  const currentNode = chainFlat.find((node) => node.id === species.id || node.slug === species.name)
  if (!currentNode?.fromSlug) return 'Premier stade'
  if (currentNode.isLeaf) return 'Forme finale'
  return 'Stade intermédiaire'
}

export function previewNeedsNetwork(flags = {}) {
  return REMOTE_PREVIEW_FLAGS.some((key) => flags[key])
}

export function localPreview(item = {}) {
  const slug = item.slug || ''
  return {
    id: Number(item.id) || null,
    slug,
    name: item.fr || (slug ? prettySlug(slug) : ''),
    englishName: slug ? prettySlug(slug) : prettySlug(item.en || ''),
    preview: true,
    previewFlags: {
      number: true,
      englishName: Boolean(slug || item.en),
    },
  }
}

export async function loadPreview(item, flags = {}) {
  const base = localPreview(item)
  if (!base.id || !previewNeedsNetwork(flags)) {
    return {
      ...base,
      previewFlags: {
        ...base.previewFlags,
        number: true,
        englishName: true,
      },
    }
  }

  const needPokemon = ['cry', 'types', 'size', 'abilities', 'stats', 'moves'].some((key) => flags[key])
  const needSpecies = ['genus', 'evolutionStatus', 'generation', 'habitat', 'color', 'eggGroups', 'flavors'].some(
    (key) => flags[key],
  )
  const [pokemon, species] = await Promise.all([
    needPokemon ? getPokemon(base.id) : null,
    needSpecies ? getSpecies(base.id) : null,
  ])
  const result = { ...base }

  if (pokemon && flags.cry) result.cry = pokemon.cries?.latest || pokemon.cries?.legacy || ''
  if (pokemon && flags.size) {
    result.heightM = pokemon.height / 10
    result.weightKg = pokemon.weight / 10
  }
  if (pokemon && flags.stats) {
    result.stats = (pokemon.stats || []).map((entry) => ({
      name: entry.stat.name,
      value: entry.base_stat,
    }))
  }
  if (pokemon && flags.types) {
    result.types = (pokemon.types || []).map((entry) => typeLabel(entry.type.name)).filter(Boolean)
  }
  if (pokemon && flags.abilities) {
    result.abilities = await Promise.all(
      (pokemon.abilities || []).map(async (entry) => {
        const info = await getAbilityInfo(entry.ability.name)
        return { ...info, hidden: Boolean(entry.is_hidden), slot: entry.slot }
      }),
    )
  }
  if (pokemon && flags.moves) {
    const speciesId = speciesIdFromUrl(pokemon.species?.url) || base.id
    const learned = await lineLevelMoves(speciesId)
    result.moves = await mapPool(learned, 6, async (move) => {
      const extra = await getMoveBrief(move.id)
      return {
        level: move.level,
        name: extra.name || prettySlug(move.slug),
      }
    })
  }
  if (species) {
    const frName = pickLocalizedName(species.names, result.name)
    if (frName) result.name = frName
    if (flags.genus) result.genus = pickLocalizedGenus(species.genera)
    if (flags.generation) result.generation = generationLabel(species.generation?.name)
    if (flags.habitat) result.habitat = habitatLabel(species.habitat?.name)
    if (flags.color) result.color = colorLabel(species.color?.name)
    if (flags.eggGroups) {
      result.eggGroups = (species.egg_groups || []).map((group) => eggLabel(group.name)).filter(Boolean)
    }
    if (flags.flavors) {
      result.flavors = collectFlavorGroups(species.flavor_text_entries).map((group) => ({
        text: group.text,
        versions: group.versions.map((slug) => prettySlug(slug)),
      }))
    }
    if (flags.evolutionStatus) result.evolutionStatus = await evolutionStatusOf(species)
  }

  result.previewFlags = {
    number: true,
    englishName: true,
    ...Object.fromEntries(Object.keys(flags).map((key) => [key, true])),
  }
  return result
}

export async function getPokemonDetails(idOrSlug, { includeMoves = true } = {}) {
  const pokemon = await getPokemon(idOrSlug)
  const species = await getSpecies(pokemon.species?.name || pokemon.id)
  await loadPokedexIndex()

  const typeInfos = await Promise.all(pokemon.types.map((entry) => getTypeInfo(entry.type.name)))
  const abilityInfos = await Promise.all(
    pokemon.abilities.map(async (entry) => {
      const info = await getAbilityInfo(entry.ability.name)
      return { ...info, hidden: Boolean(entry.is_hidden), slot: entry.slot }
    }),
  )

  const flavors = collectFlavorGroups(species.flavor_text_entries).map((group) => ({
    text: group.text,
    versions: group.versions.map((slug) => prettySlug(slug)),
  }))

  const generation = generationLabel(species.generation?.name)
  const habitat = habitatLabel(species.habitat?.name)
  const color = colorLabel(species.color?.name)
  const growthRate = growthLabel(species.growth_rate?.name)
  const eggGroups = (species.egg_groups || []).map((group) => eggLabel(group.name)).filter(Boolean)

  const weaknessSlugs = combineWeaknesses(typeInfos)
  const allWeakSlugs = [
    ...weaknessSlugs.x4,
    ...weaknessSlugs.x2,
    ...weaknessSlugs.x05,
    ...weaknessSlugs.x025,
    ...weaknessSlugs.x0,
  ]
  const extraTypeLabels = Object.fromEntries(
    await Promise.all(
      [...new Set(allWeakSlugs)]
        .filter((slug) => !typeInfos.some((type) => type.slug === slug))
        .map(async (slug) => {
          const info = await getTypeInfo(slug)
          return [slug, info]
        }),
    ),
  )
  const typeBySlug = {
    ...Object.fromEntries(typeInfos.map((type) => [type.slug, type])),
    ...extraTypeLabels,
  }
  const mapTypes = (slugs) => slugs.map((slug) => typeBySlug[slug]).filter(Boolean)

  const evolutionData = await getEvolution(species.evolution_chain?.url)
  const chainFlat = evolutionData?.chain ? flattenEvolution(evolutionData.chain) : []
  const evolution = await Promise.all(
    chainFlat.map(async (node) => ({
      id: node.id,
      slug: node.slug,
      name: nameFromIndex(node.slug, node.id),
      isCurrent: node.id === species.id || node.slug === species.name,
      how: await formatEvolutionDetails(node.details),
    })),
  )

  const evolutionStatus = await evolutionStatusOf(species)

  const levelMoves = includeMoves ? pickLevelUpMoves(pokemon.moves) : []
  const moveDetails = includeMoves ? await getMoveDetails(levelMoves.map((move) => move.id)) : new Map()
  const moves = levelMoves.map((move) => {
    const extra = moveDetails.get(move.id)
    return {
      level: move.level,
      name: extra?.name || prettySlug(move.slug),
      type: extra?.typeSlug ? typeBySlug[extra.typeSlug] || { slug: extra.typeSlug, name: prettySlug(extra.typeSlug), color: TYPE_COLORS[extra.typeSlug] } : null,
      className: DAMAGE_CLASS_FR[extra?.classSlug] || '',
      power: extra?.power ?? '—',
      accuracy: extra?.accuracy ?? '—',
      pp: extra?.pp ?? '—',
    }
  })

  const missingMoveTypes = [...new Set(moves.map((move) => move.type?.slug).filter(Boolean))].filter(
    (slug) => !typeBySlug[slug],
  )
  if (missingMoveTypes.length) {
    await Promise.all(
      missingMoveTypes.map(async (slug) => {
        typeBySlug[slug] = await getTypeInfo(slug)
      }),
    )
    for (const move of moves) {
      if (move.type?.slug && typeBySlug[move.type.slug]) move.type = typeBySlug[move.type.slug]
    }
  }

  const heldItems = includeMoves
    ? await Promise.all((pokemon.held_items || []).map(async (entry) => getItemName(entry.item.name)))
    : []

  const frName = pickLocalizedName(species.names, pokemon.name)
  const genus = pickLocalizedGenus(species.genera)
  const artwork =
    pokemon.sprites?.other?.['official-artwork']?.front_default ||
    pokemon.sprites?.other?.home?.front_default ||
    pokemon.sprites?.front_default
  const shinyArtwork =
    pokemon.sprites?.other?.['official-artwork']?.front_shiny ||
    pokemon.sprites?.other?.home?.front_shiny ||
    pokemon.sprites?.front_shiny

  if (memory.index) {
    const row = memory.index.find((item) => item.id === pokemon.id || item.id === species.id)
    if (row && frName) row.fr = frName
  }

  const stats = pokemon.stats.map((entry) => ({
    name: entry.stat.name,
    value: entry.base_stat,
  }))

  return {
    id: pokemon.id,
    speciesId: species.id,
    slug: pokemon.name,
    name: frName,
    englishName: prettySlug(pokemon.name),
    genus,
    types: typeInfos,
    weaknesses: {
      x4: mapTypes(weaknessSlugs.x4),
      x2: mapTypes(weaknessSlugs.x2),
      x05: mapTypes(weaknessSlugs.x05),
      x025: mapTypes(weaknessSlugs.x025),
      x0: mapTypes(weaknessSlugs.x0),
    },
    heightM: pokemon.height / 10,
    weightKg: pokemon.weight / 10,
    stats,
    statTotal: stats.reduce((sum, stat) => sum + stat.value, 0),
    baseExperience: pokemon.base_experience,
    abilities: abilityInfos,
    artwork,
    shinyArtwork,
    sprite: pokemon.sprites?.front_default,
    cry: pokemon.cries?.latest || pokemon.cries?.legacy || '',
    generation,
    habitat,
    color,
    growthRate,
    eggGroups: eggGroups.filter(Boolean),
    gender: genderLabel(species.gender_rate),
    captureRate: species.capture_rate,
    baseHappiness: species.base_happiness,
    hatchSteps: species.hatch_counter != null ? species.hatch_counter * 256 : null,
    isBaby: species.is_baby,
    isLegendary: species.is_legendary,
    isMythical: species.is_mythical,
    evolutionStatus,
    evolvesFrom: species.evolves_from_species
      ? {
          id: speciesIdFromUrl(species.evolves_from_species.url),
          name: nameFromIndex(species.evolves_from_species.name, speciesIdFromUrl(species.evolves_from_species.url)),
        }
      : null,
    evolution,
    flavors,
    varieties: (species.varieties || []).map((entry) => ({
      id: idFromUrl(entry.pokemon?.url, 'pokemon'),
      slug: entry.pokemon?.name || '',
      name: prettySlug(entry.pokemon?.name),
      isDefault: entry.is_default,
    })),
    heldItems: heldItems.filter(Boolean),
    moves,
    pokedexNumbers: (species.pokedex_numbers || []).map((entry) => ({
      dex: prettySlug(entry.pokedex.name),
      number: entry.entry_number,
    })),
    complete: true,
  }
}

export async function fillFrenchNames() {
  const index = await loadPokedexIndex()
  const missing = index.filter((item) => !item.fr)
  const queue = [...missing]
  const workers = Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const item = queue.shift()
      if (!item) return
      try {
        const species = await getSpecies(item.id)
        item.fr = pickLocalizedName(species.names, item.en)
      } catch {
        // ignore une espèce en échec
      }
    }
  })
  await Promise.all(workers)
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(index))
  } catch {
    // quota
  }
}

const EXCLUDED_FORM = /-(mega|gmax|gigantamax|primal)(-|$)/i

/** Catégorie « Pokémon Paradoxe » (Paldea). */
export const PARADOX_SPECIES_IDS = new Set([
  984, 985, 986, 987, 988, 989, 990, 991, 992, 993, 994, 995, 1005, 1006, 1007, 1008, 1009, 1010, 1020, 1021, 1022,
  1023,
])

export function isExcludedStarterForm(slug) {
  return EXCLUDED_FORM.test(String(slug || ''))
}

export function isParadoxPokemon(item) {
  const id = Number(item?.id ?? item)
  if (PARADOX_SPECIES_IDS.has(id)) return true
  const genus = String(item?.genus || '').toLowerCase()
  return genus.includes('paradoxe') || genus.includes('paradox pokemon')
}

/** Toutes les générations ; exclus : Méga, Primo, Gigamax et Paradoxe. */
export function eligibleStarterSpecies(index = memory.index || []) {
  return index.filter((item) => item?.id && !isExcludedStarterForm(item.slug) && !isParadoxPokemon(item))
}

export function pickRandomStarters(index, count = 3, excludeIds = []) {
  const exclude = new Set((excludeIds || []).map(Number).filter(Boolean))
  const pool = eligibleStarterSpecies(index).filter((item) => !exclude.has(item.id))
  const copy = [...pool]
  const picks = []

  while (picks.length < count && copy.length) {
    const random = crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32
    const at = Math.floor(random * copy.length)
    picks.push(copy.splice(at, 1)[0])
  }

  return picks
}

export function starterArtworkUrl(id) {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`
}

export function resolveStartersByIds(index, ids = []) {
  return (ids || [])
    .map((id) => eligibleStarterSpecies(index).find((item) => item.id === Number(id)))
    .filter(Boolean)
}
