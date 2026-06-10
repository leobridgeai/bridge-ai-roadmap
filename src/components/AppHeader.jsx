import styles from './AppHeader.module.css'

export default function AppHeader({ view, setView, children }) {
  return (
    <header className={styles.header}>
      <h1 className={styles.wordmark}>Roadmap</h1>
      <div className={styles.right}>
        {children}
        <nav className={styles.nav}>
          <button
            className={view === 'board' ? styles.navActive : styles.navBtn}
            onClick={() => setView('board')}
          >
            Board
          </button>
          <button
            className={view === 'gantt' ? styles.navActive : styles.navBtn}
            onClick={() => setView('gantt')}
          >
            Gantt
          </button>
        </nav>
      </div>
    </header>
  )
}
