import { useState } from 'react'
import { api } from '../lib/api'
import { toast, ToastContainer } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import './Auth.css'

export default function Auth({ onLogin }) {
  const [isRegister, setIsRegister] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [qrCode, setQrCode] = useState('')
  const [loading, setLoading] = useState(false)

  const handleRegister = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await api.post('/auth/register', { username, password })
      setQrCode(res.data.qrCodeBase64)
      toast.success('Registration successful! Scan QR code with your authenticator app.', {
        position: 'top-center',
        autoClose: 3000,
      })
    } catch (err) {
      const errorMsg = err.response?.data?.error || 'Registration failed'
      toast.error(errorMsg, {
        position: 'top-center',
        autoClose: 4000,
      })
    } finally {
      setLoading(false)
    }
  }

  const handleLogin = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      const res = await api.post('/auth/login', { username, password })
      toast.success('Login successful! Redirecting...', {
        position: 'top-center',
        autoClose: 1500,
      })
      setTimeout(() => onLogin(username), 1500)
    } catch (err) {
      const errorMsg = err.response?.data?.error || 'Login failed'
      toast.error(errorMsg, {
        position: 'top-center',
        autoClose: 4000,
      })
      setLoading(false)
    }
  }

  const handleDone = () => {
    setQrCode('')
    setIsRegister(false)
    setUsername('')
    setPassword('')
    toast.info('You can now login with your credentials', {
      position: 'top-center',
      autoClose: 3000,
    })
  }

  return (
    <div className="auth-container">
      <ToastContainer />
      <div className="auth-card">
        <div className="auth-header">
          <div className="auth-logo">
            <h1>SecureChat</h1>
          </div>
          <p className="auth-subtitle">
            {isRegister ? 'Create your secure account' : 'Welcome back! Sign in to continue'}
          </p>
        </div>

        {qrCode ? (
          <div className="qr-section">
            <div className="qr-header">
              <h2>Setup Two-Factor Authentication</h2>
            </div>
            <p className="qr-instructions">
              Scan this QR code with <strong>Google Authenticator</strong> or <strong>Microsoft Authenticator</strong>
            </p>
            <div className="qr-code-wrapper">
              <img src={qrCode} alt="QR Code" className="qr-image" />
            </div>
            <div className="qr-steps">
              <div className="step">
                <span className="step-number">1</span>
                <span>Open your authenticator app</span>
              </div>
              <div className="step">
                <span className="step-number">2</span>
                <span>Tap "Add account" or scan QR code</span>
              </div>
              <div className="step">
                <span className="step-number">3</span>
                <span>Enter the 6-digit code when logging in</span>
              </div>
            </div>
            <button className="btn-primary btn-full" onClick={handleDone}>
              Done, I've scanned the QR code
            </button>
          </div>
        ) : (
          <form onSubmit={isRegister ? handleRegister : handleLogin} className="auth-form">
            <div className="input-group">
              <label htmlFor="username">
                Username
              </label>
              <input
                id="username"
                type="text"
                placeholder="Enter your username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                disabled={loading}
                autoComplete="username"
              />
            </div>

            <div className="input-group">
              <label htmlFor="password">
                Password
              </label>
              <input
                id="password"
                type="password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={loading}
                autoComplete={isRegister ? 'new-password' : 'current-password'}
              />
            </div>

            <button 
              type="submit" 
              className="btn-primary btn-full" 
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className="spinner"></span>
                  {isRegister ? 'Creating Account...' : 'Signing In...'}
                </>
              ) : (
                isRegister ? 'Create Account' : 'Sign In'
              )}
            </button>

            <div className="auth-divider">
              <span>or</span>
            </div>

            <button 
              type="button" 
              className="btn-secondary btn-full"
              onClick={() => {
                setIsRegister(!isRegister)
                setUsername('')
                setPassword('')
              }}
              disabled={loading}
            >
              {isRegister ? (
                'Already have an account? Sign In'
              ) : (
                'Need an account? Register'
              )}
            </button>
          </form>
        )}

        <div className="auth-footer">
          <p>
            <span className="security-badge">LOCK</span>
            End-to-end encrypted messaging
          </p>
        </div>
      </div>
    </div>
  )
}
