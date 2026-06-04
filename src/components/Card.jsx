import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import SignalChip from './SignalChip'
import styles from './Card.module.css'

const TYPE_LABELS = { internal: 'Internal', client: 'Client', feature: 'Feature' }

function ownerInitial(ownerName) {
  return ownerName ? ownerName[0].toUpperCase() : '?'
}

export default function Card({ item, ownerName, onClick }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={styles.card}
      onClick={onClick}
      {...attributes}
      {...listeners}
    >
      <div className={styles.header}>
        <span className={styles.typeChip}>{TYPE_LABELS[item.type]}</span>
        <span className={styles.ownerAvatar}>{ownerInitial(ownerName)}</span>
      </div>

      <p className={styles.title}>{item.title}</p>

      {item.client_name && (
        <p className={styles.clientName}>{item.client_name}</p>
      )}

      <div className={styles.signals}>
        <SignalChip field="signal_feedback" value={item.signal_feedback} />
        <SignalChip field="signal_vision" value={item.signal_vision} />
        <SignalChip field="signal_revenue" value={item.signal_revenue} />
      </div>
    </div>
  )
}
