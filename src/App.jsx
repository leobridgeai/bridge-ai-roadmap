import { useAuth } from './context/AuthContext'
import LoginScreen from './components/LoginScreen'
import Board from './components/Board'

export default function App() {
  const { session } = useAuth()

  if (session === undefined) return null
  if (!session) return <LoginScreen />

  return <Board />
}
