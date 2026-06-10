import { useState, useEffect, useRef, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import styles from './DetailPanel.module.css'

export default function DetailPanel({ item, ownerMap, onClose, onUpdate, onLogEvent, onDelete }) {
  const [local, setLocal] = useState(item)
  const [savedField, setSavedField] = useState(null)
  const [errorMsg, setErrorMsg] = useState(null)
  const [events, setEvents] = useState([])
  const [links, setLinks] = useState(item?.links ?? [])
  const debounceRef = useRef({})

  useEffect(() => {
    if (!item) return
    setLocal(item)
    setLinks(item.links ?? [])
    fetchEvents(item.id)
  }, [item])

  async function fetchEvents(itemId) {
    const { data } = await supabase
      .from('roadmap_item_events')
      .select('*')
      .eq('item_id', itemId)
      .order('created_at', { ascending: false })
    if (data) setEvents(data)
  }

  const save = useCallback(async (field, value) => {
    const { error } = await onUpdate(item.id, { [field]: value })
    if (error) {
      setErrorMsg('Save failed — changes reverted')
      setTimeout(() => setErrorMsg(null), 4000)
    } else {
      setSavedField(field)
      setTimeout(() => setSavedField(null), 2000)
    }
  }, [item.id, onUpdate])

  function handleFieldChange(field, value) {
    setLocal(prev => ({ ...prev, [field]: value }))
    clearTimeout(debounceRef.current[field])
    debounceRef.current[field] = setTimeout(() => save(field, value), 500)
  }

  async function saveLinks(newLinks) {
    setLinks(newLinks)
    const { error } = await onUpdate(item.id, { links: newLinks })
    if (error) setErrorMsg('Failed to save link')
  }

  function addLink() {
    if (links.length >= 5) return
    saveLinks([...links, { _id: crypto.randomUUID(), label: '', url: '' }])
  }

  function updateLink(i, field, value) {
    const updated = links.map((l, idx) => idx === i ? { ...l, [field]: value } : l)
    setLinks(updated)
    clearTimeout(debounceRef.current[`link-${i}-${field}`])
    debounceRef.current[`link-${i}-${field}`] = setTimeout(async () => {
      const { error } = await onUpdate(item.id, { links: updated })
      if (error) setErrorMsg('Failed to save link')
    }, 500)
  }

  function removeLink(i) {
    saveLinks(links.filter((_, idx) => idx !== i))
  }

  if (!item) return null

  return (
    <div className={styles.overlay} onClick={onClose}>
      <aside className={styles.panel} onClick={e => e.stopPropagation()}>
        <button className={styles.closeBtn} onClick={onClose} aria-label="Close">✕</button>

        <div className={styles.body}>
          {errorMsg && <p className={styles.errorMsg}>{errorMsg}</p>}

          <div className={styles.field}>
            <label className={styles.label}>Title</label>
            <input
              className={styles.input}
              value={local.title ?? ''}
              onChange={e => handleFieldChange('title', e.target.value)}
            />
            {savedField === 'title' && <span className={styles.saved}>Saved ✓</span>}
          </div>

          <div className={styles.field}>
            <label className={styles.label}>Why This?</label>
            <textarea
              className={styles.textarea}
              value={local.why ?? ''}
              rows={2}
              placeholder="One sentence — why does this matter?"
              onChange={e => handleFieldChange('why', e.target.value)}
            />
            {savedField === 'why' && <span className={styles.saved}>Saved ✓</span>}
          </div>

          <div className={styles.field}>
            <label className={styles.label}>Owner</label>
            <p className={styles.staticValue}>{ownerMap[local.owner_id] ?? local.owner_id}</p>
          </div>

          <div className={styles.field}>
            <label className={styles.label}>Start date</label>
            <input
              type="date"
              className={styles.input}
              value={local.start_date ?? ''}
              onChange={e => handleFieldChange('start_date', e.target.value || null)}
            />
            {savedField === 'start_date' && <span className={styles.saved}>Saved ✓</span>}
          </div>

          <div className={styles.field}>
            <label className={styles.label}>End date</label>
            <input
              type="date"
              className={styles.input}
              value={local.end_date ?? ''}
              onChange={e => handleFieldChange('end_date', e.target.value || null)}
            />
            {savedField === 'end_date' && <span className={styles.saved}>Saved ✓</span>}
          </div>

          <div className={styles.field}>
            <label className={styles.label}>Notes</label>
            <textarea
              className={styles.textarea}
              value={local.notes ?? ''}
              rows={4}
              onChange={e => handleFieldChange('notes', e.target.value)}
            />
            {savedField === 'notes' && <span className={styles.saved}>Saved ✓</span>}
          </div>

          <div className={styles.field}>
            <label className={styles.label}>Links</label>
            {links.map((link, i) => (
              <div key={link._id ?? i} className={styles.linkRow}>
                <input
                  className={styles.input}
                  placeholder="Label"
                  value={link.label}
                  onChange={e => updateLink(i, 'label', e.target.value)}
                />
                <input
                  className={styles.input}
                  placeholder="URL"
                  value={link.url}
                  onChange={e => updateLink(i, 'url', e.target.value)}
                />
                <button className={styles.removeLinkBtn} onClick={() => removeLink(i)}>✕</button>
              </div>
            ))}
            {links.length < 5 && (
              <button className={styles.addLinkBtn} onClick={addLink}>+ Add link</button>
            )}
          </div>

          {events.length > 0 && (
            <div className={styles.field}>
              <label className={styles.label}>Activity</label>
              <div className={styles.eventList}>
                {events.map(ev => (
                  <div key={ev.id} className={styles.event}>
                    <span className={styles.eventType}>{ev.event_type}</span>
                    {ev.old_value && ev.new_value && (
                      <span className={styles.eventDetail}>{ev.old_value} → {ev.new_value}</span>
                    )}
                    <span className={styles.eventDate}>
                      {new Date(ev.created_at).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {onDelete && (
          <div className={styles.footer}>
            <button
              className={styles.deleteBtn}
              onClick={() => {
                if (window.confirm(`Delete "${item.title}"?`)) onDelete(item.id)
              }}
            >
              Delete card
            </button>
          </div>
        )}
      </aside>
    </div>
  )
}
