import { supabase } from '../supabase.js'

function errorText(error) {
  return [error?.message, error?.details, error?.hint, error?.code].filter(Boolean).join(' ')
}

function mapReportError(error) {
  const blob = errorText(error)
  if (
    error?.code === 'PGRST205' ||
    /mot_de_passe_word_reports/i.test(blob) ||
    /could not find the table/i.test(blob)
  ) {
    return 'Table des mots signalés absente. Lance le script SQL mot_de_passe_reports dans Supabase.'
  }
  return error?.message || 'Impossible d’enregistrer le signalement.'
}

export function bannedReportWords(reports) {
  return (reports || []).filter((report) => report?.active).map((report) => String(report.word || '').toLowerCase())
}

export async function listWordReports() {
  const { data, error } = await supabase
    .from('mot_de_passe_word_reports')
    .select('word, definition, active, updated_at')
    .order('updated_at', { ascending: false })
  if (error) return { success: false, message: mapReportError(error), reports: [] }
  return { success: true, message: '', reports: data || [] }
}

export async function saveWordReport({ word, definition = '', active }) {
  const clean = String(word || '').trim().toLowerCase()
  if (!clean) return { success: false, message: 'Mot manquant.', report: null }
  const { data, error } = await supabase
    .from('mot_de_passe_word_reports')
    .upsert(
      {
        word: clean,
        definition: String(definition || ''),
        active: Boolean(active),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'word' },
    )
    .select('word, definition, active, updated_at')
    .maybeSingle()
  if (error) return { success: false, message: mapReportError(error), report: null }
  return { success: true, message: '', report: data }
}
