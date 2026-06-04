import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'

export function useRoadmapItems() {
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)

  const fetchItems = useCallback(async () => {
    const { data } = await supabase
      .from('roadmap_items')
      .select('*')
      .order('sort_order', { ascending: true })
    if (data) setItems(data)
    setLoading(false)
  }, [])

  useEffect(() => {
    fetchItems()
  }, [fetchItems])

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
    setItems(curr => curr.map(i =>
      i.id === id ? { ...i, bucket: newBucket, sort_order: newSortOrder } : i
    ))
    const { error } = await supabase
      .from('roadmap_items')
      .update({ bucket: newBucket, sort_order: newSortOrder })
      .eq('id', id)
    if (error) {
      setItems(curr => curr.map(i => i.id === id ? prev : i))
      return { error, prev }
    }
    return { error: null, prev }
  }

  async function createItem(fields, userId) {
    const maxOrder = items
      .filter(i => i.bucket === 'later')
      .reduce((max, i) => Math.max(max, i.sort_order), 0)

    const newItem = {
      ...fields,
      owner_id: userId,
      bucket: 'later',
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

  return { items, loading, updateItem, moveItem, createItem, refetch: fetchItems }
}

export function computeSortOrder(items, bucket, overId, activeId) {
  const bucketItems = items
    .filter(i => i.bucket === bucket && i.id !== activeId)
    .sort((a, b) => a.sort_order - b.sort_order)

  if (bucketItems.length === 0) return 1000

  const overIndex = bucketItems.findIndex(i => i.id === overId)

  if (overIndex === -1) {
    // Dropped at end
    return bucketItems[bucketItems.length - 1].sort_order + 1000
  }
  if (overIndex === 0) {
    // Dropped at start
    return bucketItems[0].sort_order / 2
  }
  // Dropped between two items — midpoint
  return (bucketItems[overIndex - 1].sort_order + bucketItems[overIndex].sort_order) / 2
}
