import { useState, useEffect, useMemo, useRef } from 'react'
import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  DragOverlay,
  closestCorners,
} from '@dnd-kit/core'
import { computeSortOrder } from '../hooks/useRoadmapItems'
import { BUCKETS } from '../constants'
import AppHeader from './AppHeader'
import Column from './Column'
import DetailPanel from './DetailPanel'
import NewItemModal from './NewItemModal'
import styles from './Board.module.css'

export default function Board({ items, setItems, loading, updateItem, moveItem, createItem, deleteItem, logEvent, realtimeIgnoreRef, view, setView, session, ownerMap }) {
  const [activeId, setActiveId] = useState(null)
  const [selectedItem, setSelectedItem] = useState(null)
  const [showNewItem, setShowNewItem] = useState(false)
  const dragOriginRef = useRef(null)

  useEffect(() => {
    realtimeIgnoreRef.current = selectedItem?.id ?? null
  }, [selectedItem?.id, realtimeIgnoreRef])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  )

  const itemsByBucket = useMemo(() => {
    const map = Object.fromEntries(BUCKETS.map(b => [b, []]))
    items.forEach(i => { if (map[i.bucket]) map[i.bucket].push(i) })
    BUCKETS.forEach(b => map[b].sort((a, c) => a.sort_order - c.sort_order))
    return map
  }, [items])

  function getItem(id) {
    return items.find(i => i.id === id)
  }

  function handleDragStart({ active }) {
    setActiveId(active.id)
    const item = getItem(active.id)
    dragOriginRef.current = item ? { bucket: item.bucket, sort_order: item.sort_order } : null
  }

  function handleDragOver({ active, over }) {
    if (!over) return
    const activeItem = getItem(active.id)
    const overBucket = BUCKETS.includes(over.id) ? over.id : getItem(over.id)?.bucket
    if (!activeItem || !overBucket || overBucket === activeItem.bucket) return
    // Re-bucket locally so the hovered column's cards animate apart before drop
    setItems(curr => curr.map(i => i.id === active.id
      ? { ...i, bucket: overBucket, sort_order: computeSortOrder(curr, overBucket, over.id, active.id) }
      : i))
  }

  function handleDragCancel() {
    const origin = dragOriginRef.current
    if (origin && activeId) {
      setItems(curr => curr.map(i => i.id === activeId ? { ...i, ...origin } : i))
    }
    dragOriginRef.current = null
    setActiveId(null)
  }

  async function handleDragEnd(event) {
    const { active, over } = event
    setActiveId(null)
    const origin = dragOriginRef.current
    dragOriginRef.current = null
    if (!over) return

    const activeItem = getItem(active.id)
    if (!activeItem) return

    const targetBucket = BUCKETS.includes(over.id)
      ? over.id
      : getItem(over.id)?.bucket ?? activeItem.bucket

    const newSortOrder = computeSortOrder(items, targetBucket, over.id, active.id)
    const oldBucket = origin?.bucket ?? activeItem.bucket

    const { error } = await moveItem(active.id, targetBucket, newSortOrder)
    if (error) return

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

  async function handleDelete(id) {
    if (selectedItem?.id === id) setSelectedItem(null)
    await deleteItem(id)
  }

  useEffect(() => {
    if (!selectedItem) return
    const updated = items.find(i => i.id === selectedItem.id)
    if (updated) setSelectedItem(updated)
    else setSelectedItem(null)
  }, [items, selectedItem?.id])

  if (loading) {
    return <div className={styles.loading}>Loading…</div>
  }

  const activeItem = activeId ? getItem(activeId) : null

  return (
    <div className={styles.page}>
      <AppHeader view={view} setView={setView} />

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className={styles.board}>
          {BUCKETS.map(bucket => (
            <Column
              key={bucket}
              bucket={bucket}
              items={itemsByBucket[bucket]}
              ownerMap={ownerMap}
              onCardClick={setSelectedItem}
            />
          ))}
        </div>

        <DragOverlay dropAnimation={{ duration: 200, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
          {activeItem && (
            <div className={styles.dragOverlay}>
              <p className={styles.dragOverlayTitle}>{activeItem.title}</p>
            </div>
          )}
        </DragOverlay>
      </DndContext>

      {selectedItem && (
        <DetailPanel
          item={selectedItem}
          ownerMap={ownerMap}
          onClose={() => setSelectedItem(null)}
          onUpdate={updateItem}
          onLogEvent={logEvent}
          onDelete={handleDelete}
        />
      )}

      {showNewItem && (
        <NewItemModal
          currentUserId={session.user.id}
          onClose={() => setShowNewItem(false)}
          onCreate={handleCreate}
        />
      )}

      {!selectedItem && (
        <button className={styles.fab} onClick={() => setShowNewItem(true)}>
          + New item
        </button>
      )}
    </div>
  )
}
