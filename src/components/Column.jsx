import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import Card from './Card'
import styles from './Column.module.css'

const COLUMN_LABELS = { now: 'Now', next: 'Next', later: 'Later' }

export default function Column({ bucket, items, ownerMap, onCardClick }) {
  const { setNodeRef, isOver } = useDroppable({ id: bucket })

  return (
    <div className={`${styles.column} ${isOver ? styles.over : ''}`}>
      <h2 className={styles.heading}>{COLUMN_LABELS[bucket]}</h2>
      <div ref={setNodeRef} className={styles.cardList}>
        <SortableContext items={items.map(i => i.id)} strategy={verticalListSortingStrategy}>
          {items.length === 0 ? (
            <p className={styles.empty}>Nothing here yet</p>
          ) : (
            items.map((item, index) => (
              <Card
                key={item.id}
                item={item}
                rank={index + 1}
                ownerName={ownerMap[item.owner_id]}
                onClick={() => onCardClick(item)}
              />
            ))
          )}
        </SortableContext>
      </div>
    </div>
  )
}
