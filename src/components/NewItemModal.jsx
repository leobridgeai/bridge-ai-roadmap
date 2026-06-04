import { useState } from 'react'
import styles from './NewItemModal.module.css'

const TYPE_OPTIONS = ['internal', 'client', 'feature']

export default function NewItemModal({ currentUserId, ownerMap, onClose, onCreate }) {
  const [title, setTitle] = useState('')
  const [type, setType] = useState('internal')
  const [ownerId, setOwnerId] = useState(currentUserId)
  const [clientName, setClientName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    if (!title.trim()) return
    setLoading(true)
    setError('')

    const { error } = await onCreate({
      title: title.trim(),
      type,
      owner_id: ownerId,
      client_name: clientName.trim() || null,
    })

    if (error) {
      setError('Failed to create item. Try again.')
      setLoading(false)
    } else {
      onClose()
    }
  }

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={e => e.stopPropagation()}>
        <h2 className={styles.heading}>New item</h2>

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="ni-title">Title</label>
            <input
              id="ni-title"
              className={styles.input}
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="What needs doing?"
              required
              autoFocus
            />
          </div>

          <div className={styles.field}>
            <label className={styles.label}>Type</label>
            <div className={styles.segmented}>
              {TYPE_OPTIONS.map(t => (
                <button
                  key={t}
                  type="button"
                  className={`${styles.segment} ${type === t ? styles.active : ''}`}
                  onClick={() => setType(t)}
                >
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="ni-owner">Owner</label>
            <select
              id="ni-owner"
              className={styles.select}
              value={ownerId}
              onChange={e => setOwnerId(e.target.value)}
            >
              {Object.entries(ownerMap).map(([id, name]) => (
                <option key={id} value={id}>{name}</option>
              ))}
            </select>
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="ni-client">Client <span className={styles.optional}>(optional)</span></label>
            <input
              id="ni-client"
              className={styles.input}
              value={clientName}
              onChange={e => setClientName(e.target.value)}
              placeholder="Client name"
            />
          </div>

          {error && <p className={styles.error}>{error}</p>}

          <div className={styles.actions}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>Cancel</button>
            <button type="submit" className={styles.submitBtn} disabled={loading || !title.trim()}>
              {loading ? 'Adding…' : 'Add to Later'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
