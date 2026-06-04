import styles from './SignalChip.module.css'

const LABELS = { signal_feedback: 'F', signal_vision: 'V', signal_revenue: '$' }

export default function SignalChip({ field, value }) {
  return (
    <span className={`${styles.chip} ${styles[value ?? 'unset']}`}>
      {LABELS[field]}
    </span>
  )
}
