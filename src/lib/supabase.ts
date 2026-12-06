import { createClient } from '@supabase/supabase-js'

const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const rawKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''

export const isSupabaseConfigured = Boolean(
  rawUrl &&
  rawKey &&
  !rawUrl.includes('placeholder') &&
  rawKey !== 'placeholder'
)

export function isSupabaseFetchError(err: unknown): boolean {
  const msg = String(
    (err as { message?: string; details?: string } | null)?.message ||
    (err as { details?: string } | null)?.details ||
    err ||
    ''
  ).toLowerCase()
  return (
    msg.includes('failed to fetch') ||
    msg.includes('fetch failed') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('err_name_not_resolved')
  )
}

export function isMissingSupabaseTableError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const record = err as { code?: unknown; message?: unknown; details?: unknown }
  const code = String(record.code ?? '').toUpperCase()
  const msg = String(record.message ?? record.details ?? '').toLowerCase()
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  )
}

export function isMissingSupabaseColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const record = err as { code?: unknown; message?: unknown; details?: unknown }
  const code = String(record.code ?? '').toUpperCase()
  const msg = String(record.message ?? record.details ?? '').toLowerCase()
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    (msg.includes('could not find the') && msg.includes('column')) ||
    (msg.includes('column') && msg.includes('does not exist'))
  )
}

const supabaseUrl = rawUrl || 'https://placeholder.supabase.co'
const supabaseAnonKey = rawKey || 'placeholder'

// Cliente principal — usado para auth, histórico, respostas, dúvidas.
// Singleton: reutiliza a mesma instância em todo o bundle do cliente.
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storageKey: 'sb-main',        // chave exclusiva → evita colisão de GoTrueClient
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
})

// Cliente público — sem sessão de auth, sempre usa a anon key.
// Usado para leitura de dados públicos (questoes) que NÃO devem ser
// filtrados pela RLS de usuário logado.
// storageKey diferente garante que os dois GoTrueClients não colidem.
export const supabasePublic = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storageKey: 'sb-public',      // chave exclusiva → contexto isolado
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
})
