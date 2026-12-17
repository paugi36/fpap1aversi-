import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL  = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_ANON = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!SUPABASE_URL || !SUPABASE_ANON) {
  console.warn('[FPAP] Supabase env vars not set — running in localStorage mode')
}

export const supabase = (SUPABASE_URL && SUPABASE_ANON)
  ? createClient(SUPABASE_URL, SUPABASE_ANON)
  : null

// ─── Table & row constants ────────────────────────────────────────────────────
// We store the entire app state in ONE row: { id: 'app_state', data: {...} }
const TABLE = 'fpap_state'
const ROW_ID = 'app_state'

// ─── Read ─────────────────────────────────────────────────────────────────────
export async function loadState() {
  if (!supabase) return null
  const { data, error } = await supabase
    .from(TABLE)
    .select('data')
    .eq('id', ROW_ID)
    .single()
  if (error) {
    if (error.code === 'PGRST116') return null // row does not exist yet
    console.error('[Supabase] loadState error:', error)
    return null
  }
  return data?.data ?? null
}

// ─── Write ────────────────────────────────────────────────────────────────────
export async function saveState(state) {
  if (!supabase) throw new Error('Supabase not configured')
  const { error } = await supabase
    .from(TABLE)
    .upsert({ id: ROW_ID, data: state, updated_at: new Date().toISOString() })
  if (error) {
    console.error('[Supabase] saveState error:', error)
    throw error
  }
}

// ─── Realtime subscription ────────────────────────────────────────────────────
// Uses official Supabase Realtime — no polling, no manual WebSocket.
// Calls onUpdate(newState) whenever the app_state row changes.
export function subscribeToState(onUpdate) {
  if (!supabase) return () => {}
  const channel = supabase
    .channel('fpap-state')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: TABLE, filter: `id=eq.${ROW_ID}` },
      (payload) => {
        const newState = payload.new?.data
        if (newState) {
          console.log('[Supabase] Realtime update received')
          onUpdate(newState)
        }
      }
    )
    .subscribe((status) => {
      console.log('[Supabase] Realtime status:', status)
    })
  return () => supabase.removeChannel(channel)
}
