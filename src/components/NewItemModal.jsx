import { useState } from 'react'
import styles from './NewItemModal.module.css'

export default function NewItemModal({
  currentUserId,
  onClose,
  onCreate,
  initialStartDate,
  initialEndDate,
  isCalendarCreate,
}) {
  const [title, setTitle] = useState('')
  const [why, setWhy]     = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    if (!title.trim() || !why.trim()) return
    setLoading(true)
    setError('')

    const fields = {
      title: title.trim(),
      why:   why.trim(),
    }
    if (initialStartDate) fields.start_date = initialStartDate
    if (initialEndDate)   fields.end_date   = initialEndDate

    const { error } = await onCreate(fields)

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
        {isCalendarCreate && (
          <p className={styles.calendarHint}>Will appear in Later on the Board</p>
        )}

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
            <label className={styles.label} htmlFor="ni-why">Why does this matter?</label>
            <textarea
              id="ni-why"
              className={styles.textarea}
              value={why}
              onChange={e => setWhy(e.target.value)}
              placeholder="One sentence — why does this matter?"
              required
              rows={2}
            />
          </div>

          {error && <p className={styles.error}>{error}</p>}

          <div className={styles.actions}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>Cancel</button>
            <button
              type="submit"
              className={styles.submitBtn}
              disabled={loading || !title.trim() || !why.trim()}
            >
              {loading ? 'Adding…' : isCalendarCreate ? 'Schedule' : 'Add to Later'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
