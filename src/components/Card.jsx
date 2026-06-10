import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { STALE_DAYS } from '../constants'
import styles from './Card.module.css'

const MS_PER_DAY = 86_400_000

function ownerInitial(ownerName) {
  return ownerName ? ownerName[0].toUpperCase() : '?'
}

function isStale(item) {
  if (item.bucket !== 'now' || !item.bucket_moved_at) return false
  return (Date.now() - new Date(item.bucket_moved_at).getTime()) / MS_PER_DAY >= STALE_DAYS
}

export default function Card({ item, ownerName, rank, onClick }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id })
  const stale = isStale(item)

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`${styles.card} ${stale ? styles.stale : ''}`}
      onClick={onClick}
      {...attributes}
      {...listeners}
    >
      <div className={styles.header}>
        <span className={styles.rank}>{rank}</span>
        <div className={styles.headerRight}>
          {stale && <span className={styles.staleIndicator}>{STALE_DAYS}d</span>}
          <span className={styles.ownerAvatar}>{ownerInitial(ownerName)}</span>
        </div>
      </div>

      <p className={styles.title}>{item.title}</p>

      {item.why && (
        <p className={styles.why}>{item.why}</p>
      )}
    </div>
  )
}
