import { useState, useEffect } from 'react'
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  DragOverlay,
  closestCorners,
} from '@dnd-kit/core'
import { arrayMove } from '@dnd-kit/sortable'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { useRoadmapItems, computeSortOrder } from '../hooks/useRoadmapItems'
import { useEvents } from '../hooks/useEvents'
import Column from './Column'
import DetailPanel from './DetailPanel'
import NewItemModal from './NewItemModal'
import styles from './Board.module.css'

const BUCKETS = ['now', 'next', 'later']
const FILTER_OPTIONS = ['all', 'internal', 'client', 'feature']

export default function Board() {
  const { session } = useAuth()
  const { items, loading, updateItem, moveItem, createItem } = useRoadmapItems()
  const { logEvent } = useEvents()
  const [filter, setFilter] = useState('all')
  const [activeId, setActiveId] = useState(null)
  const [selectedItem, setSelectedItem] = useState(null)
  const [showNewItem, setShowNewItem] = useState(false)
  const [ownerMap, setOwnerMap] = useState({})

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  )

  // Build ownerMap from items — display email without domain as name
  useEffect(() => {
    if (items.length === 0) return
    const ownerIds = [...new Set(items.map(i => i.owner_id))]
    const missing = ownerIds.filter(id => !ownerMap[id])
    if (missing.length === 0) return

    supabase.auth.admin
    // Can't call admin API from client — use email from session for current user
    setOwnerMap(prev => {
      const next = { ...prev }
      if (session?.user) {
        const email = session.user.email
        next[session.user.id] = email.split('@')[0]
      }
      // Unknown owners get a short ID placeholder
      missing.forEach(id => {
        if (!next[id]) next[id] = id.slice(0, 6)
      })
      return next
    })
  }, [items, session])

  function filteredItems(bucket) {
    return items
      .filter(i => i.bucket === bucket)
      .filter(i => filter === 'all' || i.type === filter)
      .sort((a, b) => a.sort_order - b.sort_order)
  }

  function getItem(id) {
    return items.find(i => i.id === id)
  }

  async function handleDragEnd(event) {
    const { active, over } = event
    setActiveId(null)
    if (!over) return

    const activeItem = getItem(active.id)
    if (!activeItem) return

    // Determine target bucket — over could be a bucket droppable or a card
    const targetBucket = BUCKETS.includes(over.id)
      ? over.id
      : getItem(over.id)?.bucket ?? activeItem.bucket

    const newSortOrder = computeSortOrder(items, targetBucket, over.id, active.id)
    const oldBucket = activeItem.bucket

    const { error, prev } = await moveItem(active.id, targetBucket, newSortOrder)
    if (error) return // already reverted in hook

    if (oldBucket !== targetBucket) {
      await logEvent(active.id, 'moved', oldBucket, targetBucket)
    }
  }

  async function handleCreate(fields) {
    const { error, data } = await createItem(fields, session.user.id)
    if (!error && data) {
      await logEvent(data.id, 'created', null, 'later')
    }
    return { error }
  }

  async function handleUpdate(id, updates) {
    return updateItem(id, updates)
  }

  // Keep detail panel in sync when items change
  useEffect(() => {
    if (selectedItem) {
      const updated = items.find(i => i.id === selectedItem.id)
      if (updated) setSelectedItem(updated)
    }
  }, [items])

  if (loading) {
    return <div className={styles.loading}>Loading…</div>
  }

  const activeItem = activeId ? getItem(activeId) : null

  return (
    <div className={styles.page}>
      {/* Header */}
      <header className={styles.header}>
        <h1 className={styles.wordmark}>Roadmap</h1>

        <div className={styles.controls}>
          <div className={styles.filterChips}>
            {FILTER_OPTIONS.map(opt => (
              <button
                key={opt}
                className={`${styles.filterChip} ${filter === opt ? styles.active : ''}`}
                onClick={() => setFilter(opt)}
              >
                {opt.charAt(0).toUpperCase() + opt.slice(1)}
              </button>
            ))}
          </div>

          <button className={styles.newItemBtn} onClick={() => setShowNewItem(true)}>
            + New item
          </button>

          <button
            className={styles.signOutBtn}
            onClick={() => supabase.auth.signOut()}
          >
            Sign out
          </button>
        </div>
      </header>

      {/* Board */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={({ active }) => setActiveId(active.id)}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveId(null)}
      >
        <div className={styles.board}>
          {BUCKETS.map(bucket => (
            <Column
              key={bucket}
              bucket={bucket}
              items={filteredItems(bucket)}
              ownerMap={ownerMap}
              onCardClick={setSelectedItem}
            />
          ))}
        </div>

        <DragOverlay>
          {activeItem && (
            <div className={styles.dragOverlay}>
              <p className={styles.dragOverlayTitle}>{activeItem.title}</p>
            </div>
          )}
        </DragOverlay>
      </DndContext>

      {/* Detail panel */}
      {selectedItem && (
        <DetailPanel
          item={selectedItem}
          ownerMap={ownerMap}
          onClose={() => setSelectedItem(null)}
          onUpdate={handleUpdate}
          onLogEvent={logEvent}
        />
      )}

      {/* New item modal */}
      {showNewItem && (
        <NewItemModal
          currentUserId={session.user.id}
          ownerMap={ownerMap}
          onClose={() => setShowNewItem(false)}
          onCreate={handleCreate}
        />
      )}
    </div>
  )
}
