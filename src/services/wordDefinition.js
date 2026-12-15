const cache = new Map()

export function definitionFromWikitext(wikitext) {
  const text = String(wikitext || '')
  const start = text.search(/^==\s*\{\{langue\|fr\}\}\s*==/m)
  if (start < 0) return ''
  const rest = text.slice(start)
  const next = rest.slice(1).search(/\n==[^=]/)
  const section = next < 0 ? rest : rest.slice(0, next + 1)
  const senses = []
  for (const line of section.split('\n')) {
    if (!line.startsWith('#') || line.startsWith('#*') || line.startsWith('#:') || line.startsWith('##')) continue
    const sense = cleanWiki(line.replace(/^#+\s*/, ''))
    if (sense) senses.push(sense)
    if (senses.length >= 2) break
  }
  return senses.join(' · ')
}

function cleanWiki(value) {
  let current = String(value || '')
  for (let pass = 0; pass < 6; pass += 1) {
    const next = current.replace(/\{\{[^{}]*\}\}/g, ' ')
    if (next === current) break
    current = next
  }
  return current
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/'''/g, '')
    .replace(/''/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

export async function lookupDefinition(word) {
  const key = String(word || '').trim().toLowerCase()
  if (!key) return ''
  if (cache.has(key)) return cache.get(key)
  try {
    const url = new URL('https://fr.wiktionary.org/w/api.php')
    url.searchParams.set('action', 'parse')
    url.searchParams.set('page', key)
    url.searchParams.set('prop', 'wikitext')
    url.searchParams.set('format', 'json')
    url.searchParams.set('redirects', '1')
    url.searchParams.set('origin', '*')
    const response = await fetch(url)
    if (!response.ok) return ''
    const payload = await response.json()
    if (payload?.error) {
      cache.set(key, '')
      return ''
    }
    const text = definitionFromWikitext(payload?.parse?.wikitext?.['*'] || '')
    cache.set(key, text)
    return text
  } catch {
    return ''
  }
}
