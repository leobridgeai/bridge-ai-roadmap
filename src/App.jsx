import { useMemo } from 'react'
import { useAuth } from './context/AuthContext'
import { useRoadmapItems } from './hooks/useRoadmapItems'
import { useEvents } from './hooks/useEvents'
import { useState } from 'react'
import LoginScreen from './components/LoginScreen'
import Board from './components/Board'
import GanttView from './components/GanttView'

export default function App() {
  const { session, loading } = useAuth()
  const [view, setView] = useState('board')
  const roadmap = useRoadmapItems(session?.user?.id)
  const { logEvent } = useEvents()

  const ownerMap = useMemo(() => {
    if (!session) return {}
    const map = { [session.user.id]: session.user.email.split('@')[0] }
    roadmap.items.forEach(i => {
      if (!map[i.owner_id]) map[i.owner_id] = i.owner_id.slice(0, 6)
    })
    return map
  }, [roadmap.items, session])

  if (loading) return null
  if (!session) return <LoginScreen />

  const shared = { ...roadmap, logEvent, view, setView, session, ownerMap }

  return view === 'gantt'
    ? <GanttView {...shared} />
    : <Board {...shared} />
}
