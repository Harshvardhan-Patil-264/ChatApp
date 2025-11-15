import { useCallback, useEffect, useRef, useState } from 'react'
import SockJS from 'sockjs-client'
import { Client } from '@stomp/stompjs'
import { toast, ToastContainer } from 'react-toastify'
import 'react-toastify/dist/ReactToastify.css'
import './Chat.css'
import { api } from '../lib/api'
import { ensureKeyPair, importPrivateKeyFromJwk, importPublicKeyFromPem, encryptWithPublicKey, decryptWithPrivateKey } from '../lib/crypto'
import { toMorse, fromMorse, looksLikeMorse } from '../lib/morse'
import { hideTextInImage, extractTextFromImage } from '../lib/steganography'

const isDataUrlImage = (value) => typeof value === 'string' && value.startsWith('data:image')
const normalizeBoolean = (value) => value === true || value === 'true' || String(value).toLowerCase() === 'true'
const generateLocalId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export default function Chat({ username: loggedInUsername }) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [name, setName] = useState(loggedInUsername || 'User')
  const [selectedUser, setSelectedUser] = useState(null)
  const [users, setUsers] = useState([])
  const [highSecurity, setHighSecurity] = useState(false)
  const [customCodeWord, setCustomCodeWord] = useState('secured')
  const [hideImage, setHideImage] = useState(false)
  const [selectedStegoImageFile, setSelectedStegoImageFile] = useState(null)
  const [selectedStegoPreview, setSelectedStegoPreview] = useState(null)
  const [imageText, setImageText] = useState('')
  const [simpleImageFile, setSimpleImageFile] = useState(null)
  const [simpleImagePreview, setSimpleImagePreview] = useState(null)
  const [otpPrompt, setOtpPrompt] = useState(false)
  const [otpInput, setOtpInput] = useState('')
  const [messagePopup, setMessagePopup] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')

  const clientRef = useRef(null)
  const privKeyRef = useRef(null)
  const pendingDecryptRef = useRef(null)
  const currentUserRef = useRef(loggedInUsername || name || 'User')
  const stegoPreviewUrlRef = useRef(null)
  const messagesEndRef = useRef(null)

  const currentUser = loggedInUsername || name || 'User'

  useEffect(() => {
    if (loggedInUsername && loggedInUsername !== name) {
      setName(loggedInUsername)
    }
  }, [loggedInUsername])

  // Fetch users list
  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const response = await api.get('/users')
        const allUsers = response.data
          .map(u => u.username)
          .filter(u => u.toLowerCase() !== currentUser.toLowerCase())
        setUsers(allUsers)
      } catch (err) {
        console.error('Failed to fetch users:', err)
      }
    }
    
    const interval = setInterval(fetchUsers, 5000) // Refresh every 5 seconds
    fetchUsers() // Initial fetch
    
    return () => clearInterval(interval)
  }, [currentUser])

  useEffect(() => {
    currentUserRef.current = loggedInUsername || name || 'User'
  }, [loggedInUsername, name])

  useEffect(() => () => {
    if (stegoPreviewUrlRef.current) {
      URL.revokeObjectURL(stegoPreviewUrlRef.current)
      stegoPreviewUrlRef.current = null
    }
  }, [])

  useEffect(() => {
    ;(async () => {
      const { publicKeyPem, privateKeyJwk } = await ensureKeyPair()
      privKeyRef.current = await importPrivateKeyFromJwk(privateKeyJwk)
    })()
  }, [])

  useEffect(() => {
    if (!loggedInUsername) return
    
    const registerKey = async (retries = 3) => {
      const { publicKeyPem } = await ensureKeyPair()
      try {
        const response = await api.post(`/keys/${encodeURIComponent(loggedInUsername)}`, publicKeyPem, { 
          headers: { 'Content-Type': 'text/plain' } 
        })
        if (response.status === 201) {
          console.log('Public key registered successfully for', loggedInUsername)
        }
      } catch (err) {
        if (retries > 0 && err.response?.status >= 500) {
          setTimeout(() => registerKey(retries - 1), 1000)
        } else {
          console.error('Failed to register public key:', err.response?.data || err.message)
          if (err.response?.status === 404) {
            console.warn('Backend may not be ready yet. Please restart the backend.')
          }
        }
      }
    }
    
    setTimeout(() => registerKey(), 500)
  }, [loggedInUsername])

  const normalizeUser = (value) => (typeof value === 'string' ? value.trim().toLowerCase() : null)

  const formatTime = (timestamp) => {
    if (!timestamp) return ''
    const date = new Date(timestamp)
    const now = new Date()
    const diff = now - date
    const minutes = Math.floor(diff / 60000)
    
    if (minutes < 1) return 'Just now'
    if (minutes < 60) return `${minutes}m ago`
    if (date.toDateString() === now.toDateString()) {
      return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    }
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  }

  const addMessage = useCallback((incoming) => {
    if (!incoming) return
    const messageWithId = {
      id: incoming.id || generateLocalId(),
      timestamp: incoming.timestamp || Date.now(),
      ...incoming,
    }
    setMessages((prev) => {
      if (messageWithId.id) {
        const existsById = prev.some((m) => m.id && m.id === messageWithId.id)
        if (existsById) {
          return prev
        }
      }
      const exists = prev.some((m) => {
        if (m.kind !== messageWithId.kind) return false
        if (normalizeUser(m.sender) !== normalizeUser(messageWithId.sender)) return false
        if (normalizeUser(m.receiver) !== normalizeUser(messageWithId.receiver)) return false
        switch (messageWithId.kind) {
          case 'simpleImage':
          case 'stegoImage':
            return m.imageData === messageWithId.imageData
          case 'secured':
            return m.cipher === messageWithId.cipher && m.displayText === messageWithId.displayText
          case 'text':
          default:
            return m.text === messageWithId.text
        }
      })
      if (exists) {
        return prev
      }
      return [...prev, messageWithId]
    })
  }, [])

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const resetSimpleImageSelection = useCallback(() => {
    setSimpleImageFile(null)
    if (simpleImagePreview) {
      URL.revokeObjectURL(simpleImagePreview)
      setSimpleImagePreview(null)
    }
    const fileInput = document.getElementById('simple-image-input')
    if (fileInput) {
      fileInput.value = ''
    }
  }, [simpleImagePreview])

  const resetStegoSelection = useCallback(() => {
    setSelectedStegoImageFile(null)
    setImageText('')
    if (stegoPreviewUrlRef.current) {
      URL.revokeObjectURL(stegoPreviewUrlRef.current)
      stegoPreviewUrlRef.current = null
    }
    setSelectedStegoPreview(null)
  }, [])

  useEffect(() => {
    if (!hideImage) {
      resetStegoSelection()
    }
  }, [hideImage, resetStegoSelection])

  const processIncomingMessage = useCallback(async (msg) => {
    const activeUser = currentUserRef.current
    const activeUserNormalized = normalizeUser(activeUser)
    if (!msg || typeof msg !== 'object') return

    const incomingReceiver = normalizeUser(msg.receiver)
    const incomingSender = normalizeUser(msg.sender)
    const messageId = typeof msg.messageId === 'string' && msg.messageId.trim().length > 0 ? msg.messageId : generateLocalId()

    console.log(`[${activeUser}] 🔍 Processing message:`, {
                  sender: msg.sender,
                  receiver: msg.receiver,
      incomingSender,
      incomingReceiver,
      activeUser,
      activeUserNormalized,
      hasPayload: !!msg.payload,
      hasContent: !!msg.content,
      hasImage: !!msg.image
    })

    // WhatsApp-like logic: Skip if this is our own message (already shown optimistically)
    if (incomingSender === activeUserNormalized) {
      console.log(`[${activeUser}] Skipping own message broadcast`)
                  return
                }
                
    // WhatsApp-like logic: Only show if message is for us (receiver matches) OR if no receiver specified (broadcast)
    const isForMe = incomingReceiver == null || incomingReceiver === activeUserNormalized
    if (!isForMe) {
      console.log(`[${activeUser}] ❌ Message not for us. Receiver: "${incomingReceiver}", Active: "${activeUserNormalized}"`)
      return
    }
    
    console.log(`[${activeUser}] ✅ Message is for us! Receiver: "${incomingReceiver}", Active: "${activeUserNormalized}"`)

    console.log(`[${activeUser}] ✅ Processing incoming message from ${msg.sender}`, {
      hasPayload: !!msg.payload,
      hasContent: !!msg.content,
      hasImage: !!msg.image,
      receiver: msg.receiver
    })

    let parsedPayload = null
    if (typeof msg.payload === 'string' && msg.payload.trim().length > 0) {
      try {
        parsedPayload = JSON.parse(msg.payload)
        console.log(`[${activeUser}] Parsed payload:`, parsedPayload?.kind)
      } catch (err) {
        console.warn('Failed to parse message payload', err)
      }
    }

    // Priority 1: Check payload for image data (new format)
    if (parsedPayload?.kind === 'simpleImage' && typeof parsedPayload.data === 'string') {
      console.log(`[${activeUser}] ✅ Adding simple image from payload (${parsedPayload.data.length} chars)`)
      addMessage({
        id: messageId,
        kind: 'simpleImage',
                    sender: msg.sender,
        receiver: msg.receiver ?? null,
        imageData: parsedPayload.data,
        mimeType: parsedPayload.mimeType || 'image/png'
      })
      return
    }

    if (parsedPayload?.kind === 'stegoImage' && typeof parsedPayload.data === 'string') {
      console.log(`[${activeUser}] ✅ Adding stego image from payload (${parsedPayload.data.length} chars)`)
      addMessage({
        id: messageId,
        kind: 'stegoImage',
        sender: msg.sender,
        receiver: msg.receiver ?? null,
        imageData: parsedPayload.data,
        cipher: msg.cipher || null
      })
                return
              }
              
    // Priority 2: Check content/image fields (image URLs from HTTP upload)
    const contentImage = isDataUrlImage(msg.content) ? msg.content : null
    const payloadImage = isDataUrlImage(msg.image) ? msg.image : null
    // Also check for short URLs (starting with /api/images/)
    const isShortUrl = (url) => typeof url === 'string' && (url.startsWith('/api/images/') || url.startsWith('http'))
    const contentShortUrl = (typeof msg.content === 'string' && isShortUrl(msg.content)) ? msg.content : null
    const imageShortUrl = (typeof msg.image === 'string' && isShortUrl(msg.image)) ? msg.image : null
    
    const hasImage = !!contentImage || !!payloadImage || !!contentShortUrl || !!imageShortUrl
    const isStego = normalizeBoolean(msg.isImageStego) || (hasImage && !!msg.cipher)

    if (hasImage && !isStego && !msg.cipher) {
      // Prefer short URL, fallback to data URL
      let imageData = contentShortUrl || imageShortUrl || contentImage || payloadImage
      
      // Convert short URL to full URL if needed
      if (imageData && imageData.startsWith('/api/images/')) {
        imageData = `${window.location.origin}${imageData}`
      }
      
      console.log(`[${activeUser}] ✅ Adding simple image from URL (${imageData?.length || 0} chars)`)
      addMessage({
        id: messageId,
        kind: 'simpleImage',
                  sender: msg.sender,
        receiver: msg.receiver ?? null,
        imageData: imageData,
        imageId: msg.imageId || null
      })
      return
    }

    if (hasImage && isStego) {
      // Prefer short URL, fallback to data URL
      let imageData = contentShortUrl || imageShortUrl || payloadImage || contentImage
      
      // Convert short URL to full URL if needed
      if (imageData && imageData.startsWith('/api/images/')) {
        imageData = `${window.location.origin}${imageData}`
      }
      
      console.log(`[${activeUser}] ✅ Adding stego image from URL (${imageData?.length || 0} chars)`)
      addMessage({
        id: messageId,
        kind: 'stegoImage',
        sender: msg.sender,
        receiver: msg.receiver ?? null,
        imageData: imageData,
        imageId: msg.imageId || null,
        cipher: null // Cipher is hidden in the image, not in the message
      })
      return
    }

    if (!msg.cipher) {
      if (!msg.content || msg.sender === activeUser) {
        return
      }
      addMessage({
        id: messageId,
        kind: 'text',
        sender: msg.sender,
        receiver: msg.receiver ?? null,
        text: msg.content
      })
      return
    }

    if (msg.sender === activeUser) {
      return
    }

    if (normalizeBoolean(msg.highSecurity)) {
                  const codeWord = msg.codeWord || 'secured'
      addMessage({
        id: messageId,
        kind: 'secured',
                    sender: msg.sender, 
        receiver: msg.receiver ?? null,
                    cipher: msg.cipher,
        codeWord,
        displayText: `[${codeWord}]`
      })
      return
    }

    try {
                  const decryptedText = await decryptWithPrivateKey(privKeyRef.current, msg.cipher)
                  const finalText = looksLikeMorse(decryptedText) ? fromMorse(decryptedText) : decryptedText
      addMessage({
        id: messageId,
        kind: 'text',
                    sender: msg.sender, 
        receiver: msg.receiver ?? null,
        text: finalText
      })
            } catch (err) {
      console.error('Error decrypting message:', err)
      addMessage({
        id: messageId,
        kind: 'text',
        sender: msg.sender || 'Unknown',
        receiver: msg.receiver ?? null,
        text: '[unable to decrypt]'
      })
    }
  }, [addMessage])

  useEffect(() => {
    console.log(`🔌 [${currentUserRef.current}] Setting up WebSocket connection...`)

    const client = new Client({
      webSocketFactory: () => new SockJS('/ws'),
      reconnectDelay: 1000,
      onConnect: () => {
        console.log(`✅ [${currentUserRef.current}] WebSocket connected!`)
        client.subscribe('/topic/messages', (frame) => {
          let msg
          try {
            msg = JSON.parse(frame.body)
          } catch (e) {
            console.error('Failed to parse message:', e, frame.body?.substring(0, 100))
            return
          }
          processIncomingMessage(msg).catch((err) => {
            console.error('Error processing incoming message:', err)
          })
        })
      },
    })
    client.activate()
    clientRef.current = client
    return () => client.deactivate()
  }, [processIncomingMessage])

  const handleSimpleImageSelect = (e) => {
    const file = e.target.files[0]
    if (!file) return
    
    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file', { position: 'top-center', autoClose: 3000 })
      e.target.value = ''
      return
    }
    
    // Check file size (max 10MB)
    const maxSize = 10 * 1024 * 1024 // 10MB
    if (file.size > maxSize) {
      const fileSizeMB = (file.size / (1024 * 1024)).toFixed(2)
      toast.error(`Image size (${fileSizeMB}MB) exceeds 10MB limit. Please select a smaller image.`, {
        position: 'top-center',
        autoClose: 4000,
      })
      e.target.value = ''
      return
    }
    
    // Log file info for debugging
    const fileSizeMB = (file.size / (1024 * 1024)).toFixed(2)
    console.log(`📷 Selected image: ${file.name} (${fileSizeMB}MB, ${file.type})`)

    // Store file and create preview
    setSimpleImageFile(file)
    const previewUrl = URL.createObjectURL(file)
    setSimpleImagePreview(previewUrl)
  }

  const handleStegoImageSelect = (e) => {
    const file = e.target.files[0]
    if (!file) return

    if (!file.type.startsWith('image/')) {
      toast.error('Please select an image file', { position: 'top-center', autoClose: 3000 })
      e.target.value = ''
      return
    }

    if (stegoPreviewUrlRef.current) {
      URL.revokeObjectURL(stegoPreviewUrlRef.current)
      stegoPreviewUrlRef.current = null
    }

    const previewUrl = URL.createObjectURL(file)
    stegoPreviewUrlRef.current = previewUrl
    setSelectedStegoPreview(previewUrl)
    setSelectedStegoImageFile(file)
  }

  const sendSimpleImage = async () => {
    if (!simpleImageFile) {
      toast.warning('Please select an image first', { position: 'top-center', autoClose: 3000 })
      return
    }

    if (!selectedUser) {
      toast.warning('Please select a user to send the image to', { position: 'top-center', autoClose: 3000 })
      return
    }

    const sender = currentUserRef.current
    const receiver = selectedUser.toLowerCase()
    const messageId = generateLocalId()
    
    if (!clientRef.current || !clientRef.current.connected) {
      toast.error('WebSocket not connected. Please refresh the page.', {
        position: 'top-center',
        autoClose: 4000,
      })
      return
    }
    
    if (!selectedUser) {
      toast.warning('Please select a user to send the image to', { position: 'top-center', autoClose: 3000 })
      return
    }

    try {
      // Step 1: Upload image via HTTP
      console.log(`📤 [${sender}] Uploading image to server...`)
      const formData = new FormData()
      formData.append('file', simpleImageFile)

      const uploadResponse = await api.post('/images/upload', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        }
      })

      const imageUrl = uploadResponse.data.imageUrl
      const imageId = uploadResponse.data.imageId

      if (!imageUrl || !imageId) {
        throw new Error('Server did not return image URL or ID')
      }

      console.log(`✅ [${sender}] Image uploaded successfully. Image ID: ${imageId}, URL: ${imageUrl}`)

      // Step 2: Show image immediately in sender's chat (optimistic update)
      // Use full URL for display
      const fullImageUrl = imageUrl.startsWith('http') ? imageUrl : `${window.location.origin}${imageUrl}`
      addMessage({
        id: messageId,
        kind: 'simpleImage',
        sender,
        receiver,
        imageData: fullImageUrl,
        imageId
      })

      // Step 3: Send image URL over WebSocket (short URL, much smaller payload)
    const imageMessage = {
        sender,
        receiver,
      type: 'image',
      hasImage: true,
        content: imageUrl, // Short URL: /api/images/{imageId}
        image: imageUrl,   // Short URL: /api/images/{imageId}
      isSimpleImage: true,
      cipher: null,
      highSecurity: false,
      codeWord: null,
        isImageStego: false,
        messageId,
        imageId // Store imageId for reference
      }

      console.log(`📤 [${sender}] Sending image URL to ${receiver} via WebSocket`, {
        messageId,
        imageId,
        imageUrl,
        imageUrlLength: imageUrl.length,
        receiver: imageMessage.receiver
      })

      clientRef.current.publish({
        destination: '/app/chat',
        body: JSON.stringify(imageMessage),
      })

      console.log(`✅ [${sender}] Image message published to WebSocket`)
      toast.success('Image sent successfully!', { position: 'top-center', autoClose: 2000 })
      resetSimpleImageSelection()
    } catch (err) {
      console.error(`❌ [${sender}] Failed to send image:`, err)
      const errorMsg = err.response?.data?.error || err.message || 'Unknown error'
      toast.error(`Failed to send image: ${errorMsg}`, {
        position: 'top-center',
        autoClose: 4000,
      })
    }
  }

  const send = async () => {
    if (!selectedUser) {
      toast.warning('Please select a user to send a message to', {
        position: 'top-center',
        autoClose: 3000,
      })
      return
    }

    const sender = currentUserRef.current
    const target = selectedUser.toLowerCase()
    const messageId = generateLocalId()

    if (hideImage) {
      if (!selectedStegoImageFile || !imageText.trim()) {
        toast.warning('Please select an image and enter text to hide', {
          position: 'top-center',
          autoClose: 3000,
        })
        return
      }

      if (!clientRef.current || !clientRef.current.connected) {
        toast.error('WebSocket not connected. Please refresh the page.', {
          position: 'top-center',
          autoClose: 4000,
        })
        return
      }
      
      try {
        // Step 1: Get recipient's public key
        console.log(`🔐 [${sender}] Getting public key for ${target}...`)
        const res = await api.get(`/keys/${encodeURIComponent(target)}`)
        if (!res.data?.publicKeyPem) {
          throw new Error('Public key not found in response')
        }
        
        // Step 2: Encrypt text (Text → Morse → RSA Encrypt)
        console.log(`🔐 [${sender}] Encrypting text...`)
        const morseText = toMorse(imageText.trim())
        const pubKey = await importPublicKeyFromPem(res.data.publicKeyPem)
        const cipher = await encryptWithPublicKey(pubKey, morseText)
        console.log(`✅ [${sender}] Text encrypted (cipher length: ${cipher.length})`)

        // Step 3: Hide encrypted text in image (Steganography)
        console.log(`🖼️ [${sender}] Hiding encrypted text in image...`)
        const imageWithTextBase64 = await hideTextInImage(selectedStegoImageFile, cipher)
        console.log(`✅ [${sender}] Text hidden in image`)

        // Step 4: Convert base64 to Blob and upload via HTTP
        console.log(`📤 [${sender}] Uploading stego image to server...`)
        const base64Data = imageWithTextBase64.split(',')[1]
        const byteCharacters = atob(base64Data)
        const byteNumbers = new Array(byteCharacters.length)
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i)
        }
        const byteArray = new Uint8Array(byteNumbers)
        const blob = new Blob([byteArray], { type: 'image/png' })
        const stegoImageFile = new File([blob], 'stego-image.png', { type: 'image/png' })

        const formData = new FormData()
        formData.append('file', stegoImageFile)

        const uploadResponse = await api.post('/images/upload', formData, {
          headers: {
            'Content-Type': 'multipart/form-data'
          }
        })

        const imageUrl = uploadResponse.data.imageUrl
        const imageId = uploadResponse.data.imageId

        if (!imageUrl || !imageId) {
          throw new Error('Server did not return image URL or ID')
        }

        console.log(`✅ [${sender}] Stego image uploaded. Image ID: ${imageId}, URL: ${imageUrl}`)

        // Step 5: Show image in sender's chat (optimistic update)
        const fullImageUrl = imageUrl.startsWith('http') ? imageUrl : `${window.location.origin}${imageUrl}`
        addMessage({
          id: messageId,
          kind: 'stegoImage',
          sender,
          receiver: target,
          imageData: fullImageUrl,
          imageId,
          cipher: null // Don't store cipher, it's in the image
        })

        // Step 6: Send image URL over WebSocket (short URL, much smaller)
        const imageMessage = {
          sender,
          receiver: target,
          type: 'image-stego',
          hasImage: true,
          content: imageUrl, // Short URL: /api/images/{imageId}
          image: imageUrl,   // Short URL: /api/images/{imageId}
          isImageStego: true,
          isSimpleImage: false,
          cipher: null, // Cipher is hidden in the image, not sent separately
          highSecurity: null,
          codeWord: null,
          messageId,
          imageId
        }

        console.log(`📤 [${sender}] Sending stego image URL to ${target} via WebSocket`, {
          messageId,
          imageId,
          imageUrl,
          receiver: imageMessage.receiver
        })
        
        try {
          clientRef.current.publish({
            destination: '/app/chat',
            body: JSON.stringify(imageMessage),
          })
          console.log(`✅ [${sender}] Stego image message published to WebSocket`)
        } catch (err) {
          console.error(`❌ [${sender}] WebSocket publish failed:`, err)
          toast.error('Failed to send image message: ' + err.message, {
            position: 'top-center',
            autoClose: 4000,
          })
        }

        resetStegoSelection()
        setInput('')
        toast.success('Image with hidden text sent successfully!', {
          position: 'top-center',
          autoClose: 2000,
        })
        console.log(`✅ [${sender}] Image with hidden text sent to ${target}`)
      } catch (err) {
        toast.error(`Failed to send image: ${err.message || 'Unknown error'}`, {
          position: 'top-center',
          autoClose: 4000,
        })
        console.error(`❌ [${sender}] Failed to send stego image:`, err)
      }
      return
    }
    
    const trimmed = input.trim()
    if (!trimmed || !clientRef.current || !clientRef.current.connected) return
    
    const payload = highSecurity ? toMorse(trimmed) : trimmed
    
    try {
      const res = await api.get(`/keys/${encodeURIComponent(target)}`)
      if (!res.data?.publicKeyPem) {
        throw new Error('Public key not found in response')
      }
      
      const pubKey = await importPublicKeyFromPem(res.data.publicKeyPem)
      const cipher = await encryptWithPublicKey(pubKey, payload)
      
      const codeWord = customCodeWord.trim() || 'secured'

      if (highSecurity) {
        addMessage({
          id: messageId,
          kind: 'secured',
          sender,
          receiver: target,
          cipher,
          codeWord,
          displayText: `[${codeWord}]`
        })
      } else {
        addMessage({
          id: messageId,
          kind: 'text',
          sender,
          receiver: target,
          text: trimmed
        })
      }

      clientRef.current.publish({
        destination: '/app/chat',
        body: JSON.stringify({ 
          sender,
          receiver: target,
          cipher, 
          content: null,
          highSecurity,
          codeWord: highSecurity ? codeWord : null,
          messageId,
          payload: null
        }),
      })
      console.log('Encrypted message sent to', target)
    } catch (err) {
      const errorMsg = err.response?.status === 404 
        ? `Recipient "${target}" not found. Please ensure they have logged in.`
        : `Failed to encrypt message: ${err.message || 'Unknown error'}`
      toast.error(errorMsg, {
        position: 'top-center',
        autoClose: 4000,
      })
      console.error('Failed to send encrypted message:', err)
      return
    }
    toast.success('Message sent!', { position: 'top-center', autoClose: 2000 })
    setInput('')
  }

  const handleSecureMessageClick = (messageIndex) => {
    const message = messages[messageIndex]
    if (!message || message.kind !== 'secured' || !message.cipher) return

    const activeUser = currentUserRef.current

    if (message.sender === activeUser) {
      setMessagePopup({ 
        content: 'This is a secured message you sent. Only the recipient can decrypt it.', 
        sender: activeUser
      })
      return
    }
    
    pendingDecryptRef.current = { messageIndex, cipher: message.cipher, isImageStego: false, imageData: null }
    setOtpPrompt(true)
  }
  
  const handleImageClick = async (messageIndex) => {
    const message = messages[messageIndex]
    if (!message || message.kind !== 'stegoImage') return
    
    const activeUser = currentUserRef.current

    if (message.sender === activeUser) {
      setMessagePopup({
        content: 'This is a secured image you sent. Only the recipient can decrypt it.',
        sender: activeUser
      })
      return
    }
    
    // For stego images, we need to fetch the image first if it's a URL
    let imageDataForExtraction = message.imageData
    
    // If it's a URL (not a data URL), fetch it first
    if (imageDataForExtraction && !imageDataForExtraction.startsWith('data:image')) {
      try {
        console.log(`[${activeUser}] Fetching stego image from URL: ${imageDataForExtraction}`)
        const response = await fetch(imageDataForExtraction)
        const blob = await response.blob()
        const reader = new FileReader()
        imageDataForExtraction = await new Promise((resolve, reject) => {
          reader.onload = (e) => resolve(e.target.result)
          reader.onerror = reject
          reader.readAsDataURL(blob)
        })
        console.log(`[${activeUser}] ✅ Stego image fetched and converted to data URL`)
      } catch (err) {
        console.error(`[${activeUser}] Failed to fetch stego image:`, err)
        toast.error('Failed to load image. Please try again.', {
          position: 'top-center',
          autoClose: 3000,
        })
        return
      }
    }

    pendingDecryptRef.current = { 
      messageIndex, 
      cipher: null, // Cipher is in the image, will be extracted
      isImageStego: true, 
      imageData: imageDataForExtraction 
    }
    setOtpPrompt(true)
  }

  const handleOtpSubmit = async () => {
    if (!otpInput || !pendingDecryptRef.current) return
    
    try {
      const res = await api.post('/auth/validate-otp', { username: currentUserRef.current, otp: otpInput })
      if (res.data.valid) {
        const pending = pendingDecryptRef.current
        if (!pending) {
          toast.error('Message data lost. Please try again.', {
            position: 'top-center',
            autoClose: 3000,
          })
          setOtpPrompt(false)
          setOtpInput('')
          pendingDecryptRef.current = null
          return
        }
        
        let cipherToDecrypt = pending.cipher
        
        // For stego images, extract cipher from the image
        if (pending.isImageStego && pending.imageData) {
          try {
            console.log(`🔓 [${currentUserRef.current}] Extracting encrypted text from stego image...`)
            const extractedCipher = await extractTextFromImage(pending.imageData)
            cipherToDecrypt = extractedCipher
            console.log(`✅ [${currentUserRef.current}] Text extracted from image (cipher length: ${extractedCipher.length})`)
          } catch (err) {
            console.error(`❌ [${currentUserRef.current}] Failed to extract text from image:`, err)
            toast.error('Failed to extract text from image: ' + err.message, {
              position: 'top-center',
              autoClose: 4000,
            })
            setOtpPrompt(false)
            setOtpInput('')
            pendingDecryptRef.current = null
            return
          }
        }
        
        if (!cipherToDecrypt) {
          toast.error('No cipher text found. Please try again.', {
            position: 'top-center',
            autoClose: 3000,
          })
          setOtpPrompt(false)
          setOtpInput('')
          pendingDecryptRef.current = null
          return
        }
        
        // Decrypt the cipher
        console.log(`🔓 [${currentUserRef.current}] Decrypting cipher text...`)
        const decryptedText = await decryptWithPrivateKey(privKeyRef.current, cipherToDecrypt)
        console.log(`✅ [${currentUserRef.current}] Cipher decrypted`)
        
        // Convert from Morse code if needed
        const finalText = looksLikeMorse(decryptedText) ? fromMorse(decryptedText) : decryptedText
        console.log(`✅ [${currentUserRef.current}] Final text ready (Morse decoded: ${looksLikeMorse(decryptedText)})`)
        
        toast.success('Message decrypted successfully!', {
          position: 'top-center',
          autoClose: 2000,
        })
        setMessagePopup({ content: finalText, sender: messages[pending.messageIndex]?.sender || 'Unknown' })
        setOtpPrompt(false)
        setOtpInput('')
        pendingDecryptRef.current = null
      } else {
        toast.error('Invalid OTP. Please try again.', {
          position: 'top-center',
          autoClose: 3000,
        })
        setOtpInput('')
      }
    } catch (err) {
      toast.error('Invalid OTP or validation failed. Please try again.', {
        position: 'top-center',
        autoClose: 3000,
      })
      console.error('OTP validation error:', err)
      setOtpInput('')
    }
  }

  const renderMessageContent = (message, index) => {
    switch (message.kind) {
      case 'simpleImage':
        return (
          <div className="simple-image-container">
            <img
              src={message.imageData}
              alt="Shared image"
              className="simple-image"
            />
          </div>
        )
      case 'stegoImage':
        return (
          <div className="stego-image-container">
            <div className="stego-badge">
              <span className="stego-icon">LOCK</span>
              <span>Hidden Text</span>
            </div>
            <img
              src={message.imageData}
              alt="Steganography"
              onClick={() => handleImageClick(index)}
              className="stego-image"
              title="Click to decrypt hidden text"
            />
            <div className="stego-hint">Click image to view hidden text</div>
          </div>
        )
      case 'secured':
        return (
          <div 
            className="secured-message" 
            onClick={() => handleSecureMessageClick(index)}
          >
            <span className="security-icon">LOCK</span>
            {message.displayText}
          </div>
        )
      case 'text':
      default:
        return <div>{message.text}</div>
    }
  }

  // Filter messages for selected user
  const filteredMessages = selectedUser
    ? messages.filter(m => {
        const senderNorm = normalizeUser(m.sender)
        const receiverNorm = normalizeUser(m.receiver)
        const selectedNorm = normalizeUser(selectedUser)
        const currentNorm = normalizeUser(currentUser)
        return (
          (senderNorm === selectedNorm && receiverNorm === currentNorm) ||
          (senderNorm === currentNorm && receiverNorm === selectedNorm)
        )
      })
    : []

  // Filter users by search query
  const filteredUsers = users.filter(user =>
    user.toLowerCase().includes(searchQuery.toLowerCase())
  )

  // Get last message for each user (for sidebar preview)
  const getUserLastMessage = (username) => {
    const userMessages = messages.filter(m => {
      const senderNorm = normalizeUser(m.sender)
      const receiverNorm = normalizeUser(m.receiver)
      const userNorm = normalizeUser(username)
      const currentNorm = normalizeUser(currentUser)
      return (
        (senderNorm === userNorm && receiverNorm === currentNorm) ||
        (senderNorm === currentNorm && receiverNorm === userNorm)
      )
    })
    return userMessages.length > 0 ? userMessages[userMessages.length - 1] : null
  }

  return (
    <div className="whatsapp-container">
      <ToastContainer position="top-center" autoClose={3000} />
      
      {/* Sidebar - User List */}
      <div className="sidebar">
        <div className="sidebar-header">
          <div className="current-user-info">
            <div className="user-avatar">{currentUser.charAt(0).toUpperCase()}</div>
            <div className="user-details">
              <div className="user-name">{currentUser}</div>
              <div className="user-status">Online</div>
            </div>
          </div>
        </div>
        
        <div className="search-container">
          <input
            type="text"
            className="search-input"
            placeholder="Search or start new chat"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="users-list">
          {filteredUsers.length === 0 ? (
            <div className="no-users">
              <p>No other users online</p>
            </div>
          ) : (
            filteredUsers.map((user) => {
              const lastMessage = getUserLastMessage(user)
              const isSelected = selectedUser && normalizeUser(selectedUser) === normalizeUser(user)
              return (
                <div
                  key={user}
                  className={`user-item ${isSelected ? 'active' : ''}`}
                  onClick={() => setSelectedUser(user)}
                >
                  <div className="user-avatar">{user.charAt(0).toUpperCase()}</div>
                  <div className="user-info">
                    <div className="user-item-name">{user}</div>
                    {lastMessage && (
                      <div className="user-last-message">
                        {lastMessage.kind === 'simpleImage' || lastMessage.kind === 'stegoImage'
                          ? 'Image'
                          : lastMessage.kind === 'secured'
                          ? lastMessage.displayText
                          : lastMessage.text || 'Message'}
                      </div>
                    )}
                  </div>
                  {lastMessage && (
                    <div className="user-meta">
                      <div className="user-time">{formatTime(lastMessage.timestamp)}</div>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="chat-main">
        {!selectedUser ? (
          <div className="no-chat-selected">
            <div className="no-chat-icon">CHAT</div>
            <h2>Select a user to start chatting</h2>
            <p>Choose a user from the sidebar to begin your conversation</p>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <div className="chat-header">
              <div className="chat-header-user">
                <div className="chat-avatar">{selectedUser.charAt(0).toUpperCase()}</div>
                <div className="chat-header-info">
                  <div className="chat-header-name">{selectedUser}</div>
                  <div className="chat-header-status">Online</div>
                </div>
              </div>
              <div className="chat-header-actions">
                <div className="security-controls-compact">
                  <label className="toggle-switch-compact">
                    <input 
                      type="checkbox" 
                      checked={highSecurity} 
                      onChange={(e) => { setHighSecurity(e.target.checked); if (e.target.checked) setHideImage(false) }} 
                    />
                    <span className="toggle-label-compact">High Security</span>
                  </label>
                  <label className="toggle-switch-compact">
                    <input 
                      type="checkbox" 
                      checked={hideImage} 
                      onChange={(e) => { setHideImage(e.target.checked); if (e.target.checked) setHighSecurity(false) }} 
                    />
                    <span className="toggle-label-compact">Hide Image</span>
                  </label>
                </div>
              </div>
            </div>

            {highSecurity && (
              <div className="codeword-section">
                <input
                  className="codeword-input"
                  type="text"
                  value={customCodeWord}
                  onChange={(e) => setCustomCodeWord(e.target.value)}
                  placeholder="Code word (e.g., codered)"
                />
              </div>
            )}

            {/* Messages List */}
            <div className="chat-list">
              {filteredMessages.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">MESSAGE</div>
                  <h3>No messages yet</h3>
                  <p>Start the conversation by sending a message!</p>
                </div>
              ) : (
                <>
                  {filteredMessages.map((m, i) => (
                    <div key={m.id || i} className={`chat-row ${m.sender === currentUser ? 'me' : 'other'}`}>
                      <div className={`chat-bubble ${m.sender === currentUser ? 'me' : 'other'}`}>
                        <div className="chat-meta">
                          <span className="sender-name">{m.sender}</span>
                          <span className="message-time">{formatTime(m.timestamp)}</span>
                        </div>
                        <div className="message-content">
                          {renderMessageContent(m, i)}
                        </div>
                        {m.kind === 'secured' && (
                          <div className="security-badge-message">
                            <span className="security-icon-small">LOCK</span>
                            <span>High Security</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  <div ref={messagesEndRef} />
                </>
              )}
            </div>

            {hideImage && (
              <div className="image-upload-section">
                <div className="upload-section-header">
                  <h3>Hide Text in Image (Steganography)</h3>
                </div>
                <div className="upload-field">
                  <label>Select Image:</label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleStegoImageSelect}
                  />
                  {selectedStegoPreview && (
                    <div className="image-preview">
                      <img src={selectedStegoPreview} alt="Preview" />
                    </div>
                  )}
                </div>
                <div className="upload-field">
                  <label>Text to Hide:</label>
                  <input
                    type="text"
                    value={imageText}
                    onChange={(e) => setImageText(e.target.value)}
                    placeholder="Enter secret text to hide in image"
                    onKeyDown={(e) => e.key === 'Enter' && send()}
                  />
                </div>
              </div>
            )}

            {/* Chat Input */}
            <div className="chat-input">
              {!hideImage && (
                <>
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && send()}
                    placeholder="Type a message"
                  />
                  <div className="image-upload-controls">
                    <label className="image-upload-button">
                      <span>IMAGE</span>
                      <input
                        id="simple-image-input"
                        type="file"
                        accept="image/*"
                        onChange={handleSimpleImageSelect}
                        style={{ display: 'none' }}
                      />
                    </label>
                    {simpleImageFile && (
                      <div className="image-button-group">
                        {simpleImagePreview && (
                          <img 
                            src={simpleImagePreview} 
                            alt="Preview" 
                            className="image-preview-small"
                          />
                        )}
                        <button onClick={sendSimpleImage} className="image-button send">
                          Send Image
                        </button>
                        <button onClick={resetSimpleImageSelection} className="image-button clear">
                          Clear
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
              <button onClick={send} disabled={hideImage && (!selectedStegoImageFile || !imageText.trim())}>
                {hideImage ? 'Send Image' : 'Send'}
              </button>
            </div>
          </>
        )}
      </div>

      {otpPrompt && (
        <div className="otp-modal">
          <div className="otp-modal-content">
            <h3>Enter OTP from Authenticator</h3>
            <input
              type="text"
              placeholder="6-digit OTP"
              value={otpInput}
              onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={(e) => e.key === 'Enter' && handleOtpSubmit()}
              maxLength={6}
              autoFocus
            />
            <div className="otp-modal-buttons">
              <button onClick={handleOtpSubmit}>Validate</button>
              <button onClick={() => { setOtpPrompt(false); setOtpInput(''); pendingDecryptRef.current = null }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
      {messagePopup && (
        <div className="message-popup-overlay">
          <div className="message-popup">
            <button 
              className="message-popup-close"
              onClick={() => setMessagePopup(null)}
            >
              ×
            </button>
            <div className="message-popup-sender">{messagePopup.sender}</div>
            <div className="message-popup-content">{messagePopup.content}</div>
          </div>
        </div>
      )}
    </div>
  )
}


