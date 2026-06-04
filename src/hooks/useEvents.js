import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

export function useEvents() {
  const { session } = useAuth()

  async function logEvent(itemId, eventType, oldValue, newValue) {
    if (!session) return
    await supabase.from('roadmap_item_events').insert({
      item_id: itemId,
      user_id: session.user.id,
      event_type: eventType,
      old_value: oldValue ?? null,
      new_value: newValue ?? null,
    })
  }

  return { logEvent }
}
