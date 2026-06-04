import { useState, useEffect, useRef, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import SignalChip from './SignalChip'
import styles from './DetailPanel.module.css'

const SIGNAL_FIELDS = ['signal_feedback', 'signal_vision', 'signal_revenue']
const SIGNAL_LABELS = { signal_feedback: 'Feedback', signal_vision: 'Vision fit', signal_revenue: 'Revenue' }
const SIGNAL_VALUES = ['strong', 'watch', 'weak']
const TYPE_OPTIONS = ['internal', 'client', 'feature']

export default function DetailPanel({ item, ownerMap, onClose, onUpdate, onLogEvent }) {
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
    const { error } = await onUpdate(local.id, { [field]: value })
    if (error) {
      setErrorMsg('Save failed — changes reverted')
      setTimeout(() => setErrorMsg(null), 4000)
    } else {
      setSavedField(field)
      setTimeout(() => setSavedField(null), 2000)
      if (['bucket', 'signal_feedback', 'signal_vision', 'signal_revenue'].includes(field)) {
        const prev = local[field]
        await onLogEvent(local.id, 'updated', prev, value)
        await fetchEvents(local.id)
      }
    }
  }, [local, onUpdate, onLogEvent])

  function handleFieldChange(field, value) {
    setLocal(prev => ({ ...prev, [field]: value }))
    clearTimeout(debounceRef.current[field])
    debounceRef.current[field] = setTimeout(() => save(field, value), 500)
  }

  function cycleSignal(field) {
    const current = local[field]
    const idx = SIGNAL_VALUES.indexOf(current)
    const next = idx === -1 ? 'strong' : idx === SIGNAL_VALUES.length - 1 ? null : SIGNAL_VALUES[idx + 1]
    handleFieldChange(field, next)
  }

  async function saveLinks(newLinks) {
    setLinks(newLinks)
    const { error } = await onUpdate(local.id, { links: newLinks })
    if (error) setErrorMsg('Failed to save link')
  }

  function addLink() {
    if (links.length >= 5) return
    saveLinks([...links, { label: '', url: '' }])
  }

  function updateLink(i, field, value) {
    const updated = links.map((l, idx) => idx === i ? { ...l, [field]: value } : l)
    setLinks(updated)
    clearTimeout(debounceRef.current[`link-${i}-${field}`])
    debounceRef.current[`link-${i}-${field}`] = setTimeout(() => {
      onUpdate(local.id, { links: updated })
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

        {errorMsg && <p className={styles.errorMsg}>{errorMsg}</p>}

        {/* Title */}
        <div className={styles.field}>
          <label className={styles.label}>Title</label>
          <input
            className={styles.input}
            value={local.title ?? ''}
            onChange={e => handleFieldChange('title', e.target.value)}
          />
          {savedField === 'title' && <span className={styles.saved}>Saved ✓</span>}
        </div>

        {/* Type */}
        <div className={styles.field}>
          <label className={styles.label}>Type</label>
          <select
            className={styles.select}
            value={local.type}
            onChange={e => handleFieldChange('type', e.target.value)}
          >
            {TYPE_OPTIONS.map(t => (
              <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
            ))}
          </select>
          {savedField === 'type' && <span className={styles.saved}>Saved ✓</span>}
        </div>

        {/* Owner */}
        <div className={styles.field}>
          <label className={styles.label}>Owner</label>
          <p className={styles.staticValue}>{ownerMap[local.owner_id] ?? local.owner_id}</p>
        </div>

        {/* Client name */}
        <div className={styles.field}>
          <label className={styles.label}>Client</label>
          <input
            className={styles.input}
            value={local.client_name ?? ''}
            placeholder="Optional"
            onChange={e => handleFieldChange('client_name', e.target.value || null)}
          />
          {savedField === 'client_name' && <span className={styles.saved}>Saved ✓</span>}
        </div>

        {/* Signals */}
        <div className={styles.field}>
          <label className={styles.label}>Signals</label>
          <div className={styles.signalRow}>
            {SIGNAL_FIELDS.map(field => (
              <button
                key={field}
                className={`${styles.signalToggle} ${styles[local[field] ?? 'unset']}`}
                onClick={() => cycleSignal(field)}
                title={`${SIGNAL_LABELS[field]}: ${local[field] ?? 'unset'}`}
              >
                <SignalChip field={field} value={local[field]} />
                <span className={styles.signalLabel}>{local[field] ?? '—'}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Notes */}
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

        {/* Links */}
        <div className={styles.field}>
          <label className={styles.label}>Links</label>
          {links.map((link, i) => (
            <div key={i} className={styles.linkRow}>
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

        {/* Activity */}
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
      </aside>
    </div>
  )
}
