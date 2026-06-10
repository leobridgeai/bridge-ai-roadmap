import { useEffect, useState, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { BUCKETS } from '../constants'

export function useRoadmapItems(userId) {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  // Item id whose realtime UPDATE echoes are skipped (the one open in DetailPanel),
  // so a remote echo can't reset in-progress typing.
  const realtimeIgnoreRef = useRef(null)

  const fetchItems = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('roadmap_items')
      .select('*')
      .order('sort_order', { ascending: true })
    if (err) {
      setError(err.message)
      setLoading(false)
      return
    }
    setItems(data ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    if (!userId) return
    fetchItems()
  }, [fetchItems, userId])

  useEffect(() => {
    if (!userId) return
    const channel = supabase
      .channel('roadmap-items-sync')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'roadmap_items' }, payload => {
        setItems(curr => {
          if (payload.eventType === 'INSERT') {
            if (curr.some(i => i.id === payload.new.id)) return curr // own create already appended
            return [...curr, payload.new]
          }
          if (payload.eventType === 'UPDATE') {
            if (payload.new.id === realtimeIgnoreRef.current) return curr
            return curr.map(i => (i.id === payload.new.id ? payload.new : i))
          }
          if (payload.eventType === 'DELETE') {
            return curr.filter(i => i.id !== payload.old.id)
          }
          return curr
        })
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [userId])

  async function updateItem(id, updates) {
    const prev = items.find(i => i.id === id)
    setItems(curr => curr.map(i => i.id === id ? { ...i, ...updates } : i))
    const { error } = await supabase.from('roadmap_items').update(updates).eq('id', id)
    if (error) {
      setItems(curr => curr.map(i => i.id === id ? prev : i))
      return { error }
    }
    return { error: null }
  }

  async function moveItem(id, newBucket, newSortOrder) {
    const prev = items.find(i => i.id === id)
    const movedAt = new Date().toISOString()
    setItems(curr => curr.map(i =>
      i.id === id ? { ...i, bucket: newBucket, sort_order: newSortOrder, bucket_moved_at: movedAt } : i
    ))
    const { error } = await supabase
      .from('roadmap_items')
      .update({ bucket: newBucket, sort_order: newSortOrder, bucket_moved_at: movedAt })
      .eq('id', id)
    if (error) {
      setItems(curr => curr.map(i => i.id === id ? prev : i))
      return { error }
    }
    return { error: null }
  }

  async function createItem(fields, userId) {
    const laterBucket = BUCKETS[2]
    const maxOrder = items
      .filter(i => i.bucket === laterBucket)
      .reduce((max, i) => Math.max(max, i.sort_order), 0)

    const newItem = {
      ...fields,
      owner_id: userId,
      bucket: laterBucket,
      sort_order: maxOrder + 1000,
    }

    const { data, error } = await supabase
      .from('roadmap_items')
      .insert(newItem)
      .select()
      .single()

    if (!error && data) {
      setItems(curr => [...curr, data])
    }
    return { data, error }
  }

  async function deleteItem(id) {
    const prev = items.find(i => i.id === id)
    setItems(curr => curr.filter(i => i.id !== id))
    const { error } = await supabase.from('roadmap_items').delete().eq('id', id)
    if (error) {
      setItems(curr => [...curr, prev])
      return { error }
    }
    return { error: null }
  }

  return { items, setItems, loading, error, updateItem, moveItem, createItem, deleteItem, realtimeIgnoreRef, refetch: fetchItems }
}

export function computeSortOrder(items, bucket, overId, activeId) {
  const bucketItems = items
    .filter(i => i.bucket === bucket && i.id !== activeId)
    .sort((a, b) => a.sort_order - b.sort_order)

  if (bucketItems.length === 0) return 1000

  const overIndex = bucketItems.findIndex(i => i.id === overId)

  if (overIndex === -1) {
    return bucketItems[bucketItems.length - 1].sort_order + 1000
  }
  if (overIndex === 0) {
    return bucketItems[0].sort_order / 2
  }
  return (bucketItems[overIndex - 1].sort_order + bucketItems[overIndex].sort_order) / 2
}
