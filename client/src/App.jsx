import { useState } from 'react'
import './App.css'
import Auth from './components/Auth'
import Chat from './components/Chat'

function App() {
  const [username, setUsername] = useState(null)

  return (
    <div className="app">
      {!username ? (
        <Auth onLogin={setUsername} />
      ) : (
        <Chat username={username} />
      )}
      </div>
  )
}

export default App
