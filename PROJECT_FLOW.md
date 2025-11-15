# ChatApp - Complete Project Flow Documentation

## 📋 Project Overview

**ChatApp** is a secure, real-time messaging application with end-to-end encryption, two-factor authentication (2FA), and advanced security features including steganography. The project consists of:

- **Backend**: Spring Boot (Java 21) REST API with WebSocket support
- **Frontend**: React + Vite application
- **Database**: MySQL for user and key storage
- **Security**: RSA encryption, TOTP authentication, steganography

---

## 🏗️ Architecture Overview

```
┌─────────────────┐         ┌─────────────────┐         ┌─────────────────┐
│   React Client  │ ◄─────► │  Spring Boot    │ ◄─────► │     MySQL       │
│   (Port 5173)   │  HTTP   │   API (8080)    │  JDBC   │   Database      │
│                 │  WebSocket│                 │         │                 │
└─────────────────┘         └─────────────────┘         └─────────────────┘
```

---

## 🔐 Security Features Implemented

### 1. **Two-Factor Authentication (2FA) with TOTP**
   - Uses Time-based One-Time Password (TOTP) algorithm
   - QR code generation for authenticator apps (Google Authenticator, Microsoft Authenticator)
   - OTP validation required for decrypting secure messages

### 2. **End-to-End Encryption (RSA-OAEP)**
   - RSA-2048 key pairs generated per user
   - Public keys stored on server, private keys stored in browser localStorage
   - Messages encrypted with recipient's public key
   - Only recipient can decrypt with their private key

### 3. **Morse Code Encoding (Optional)**
   - Additional layer of obfuscation
   - Text → Morse Code → RSA Encryption
   - Used in "High Security" mode

### 4. **Steganography (Image Hiding)**
   - LSB (Least Significant Bit) steganography
   - Encrypted text hidden inside image pixels
   - Invisible to naked eye, requires decryption to extract

---

## 📁 Project Structure

```
ChatApp/
├── api/                          # Spring Boot Backend
│   ├── src/main/java/com/chatapp/api/
│   │   ├── ApiApplication.java   # Main Spring Boot application
│   │   ├── config/
│   │   │   ├── CorsConfig.java           # CORS configuration
│   │   │   ├── SecurityConfig.java       # Spring Security setup
│   │   │   └── WebSocketConfig.java      # WebSocket/STOMP configuration
│   │   ├── controller/
│   │   │   ├── AuthController.java       # Authentication endpoints
│   │   │   ├── ChatController.java       # WebSocket message handler
│   │   │   ├── ImageController.java      # Image upload/download
│   │   │   ├── PublicKeyController.java  # Public key management
│   │   │   ├── UserController.java       # User list endpoint
│   │   │   └── HealthController.java     # Health check
│   │   ├── model/
│   │   │   ├── User.java                 # User entity (username, password, TOTP secret)
│   │   │   └── UserPublicKey.java        # Public key entity
│   │   ├── repository/
│   │   │   ├── UserRepository.java       # User JPA repository
│   │   │   └── UserPublicKeyRepository.java # Public key JPA repository
│   │   └── service/
│   │       └── TotpService.java          # TOTP generation & validation
│   ├── src/main/resources/
│   │   └── application.properties        # Database & server config
│   └── pom.xml                           # Maven dependencies
│
└── client/                      # React Frontend
    ├── src/
    │   ├── App.jsx              # Main app component
    │   ├── components/
    │   │   ├── Auth.jsx         # Login/Register component
    │   │   └── Chat.jsx         # Chat interface component
    │   └── lib/
    │       ├── api.js           # Axios HTTP client
    │       ├── crypto.js        # RSA encryption/decryption
    │       ├── morse.js         # Morse code conversion
    │       └── steganography.js # Image steganography
    ├── package.json
    └── vite.config.js           # Vite dev server config
```

---

## 🔄 Complete Application Flow

### **Phase 1: User Registration & Setup**

#### 1.1 User Registration
```
User → Frontend (Auth.jsx)
  ↓
POST /api/auth/register
  {
    "username": "alice",
    "password": "password123"
  }
  ↓
Backend (AuthController.java)
  ↓
- Validates username/password
- Generates TOTP secret (TotpService.generateSecret())
- Hashes password (BCrypt)
- Saves User to database
  ↓
- Generates QR code (TotpService.generateQrCodeBase64())
- Returns QR code image (base64)
  ↓
Frontend displays QR code
  ↓
User scans QR code with authenticator app
```

#### 1.2 Public Key Registration
```
After login, Frontend (Chat.jsx)
  ↓
- Generates RSA key pair (crypto.js - ensureKeyPair())
- Stores private key in localStorage
- Extracts public key as PEM
  ↓
POST /api/keys/{username}
  Body: Public Key (PEM format)
  ↓
Backend (PublicKeyController.java)
  ↓
- Saves UserPublicKey to database
  ↓
User is now ready to chat
```

---

### **Phase 2: User Login**

```
User → Frontend (Auth.jsx)
  ↓
POST /api/auth/login
  {
    "username": "alice",
    "password": "password123"
  }
  ↓
Backend (AuthController.java)
  ↓
- Validates username/password
- Returns success
  ↓
Frontend redirects to Chat interface
  ↓
Chat.jsx:
  - Loads private key from localStorage
  - Registers public key with server
  - Establishes WebSocket connection
  - Fetches list of online users
```

---

### **Phase 3: Real-Time Messaging**

#### 3.1 WebSocket Connection Setup
```
Frontend (Chat.jsx)
  ↓
Creates STOMP client (SockJS + @stomp/stompjs)
  ↓
Connects to: ws://localhost:8080/ws
  ↓
Subscribes to: /topic/messages
  ↓
Backend (WebSocketConfig.java)
  - Configures STOMP endpoints
  - Sets up message broker
  - Increases message size limit (10MB for images)
```

#### 3.2 Sending a Regular Encrypted Message
```
User types message → Frontend (Chat.jsx)
  ↓
User selects recipient
  ↓
GET /api/keys/{recipient}
  ↓
Backend returns recipient's public key
  ↓
Frontend:
  - Imports public key (crypto.js)
  - Encrypts message (RSA-OAEP)
  - Shows message optimistically in chat
  ↓
Publishes to WebSocket:
  destination: /app/chat
  body: {
    "sender": "alice",
    "receiver": "bob",
    "cipher": "<encrypted_base64>",
    "highSecurity": false,
    "messageId": "<uuid>"
  }
  ↓
Backend (ChatController.java)
  - Receives message via @MessageMapping("/chat")
  - Normalizes message structure
  - Broadcasts to /topic/messages
  ↓
All subscribers receive message
  ↓
Recipient's Frontend:
  - Checks if message is for them (receiver field)
  - Decrypts with private key
  - Displays decrypted message
```

#### 3.3 High Security Mode (Morse + Encryption)
```
User enables "High Security" toggle
  ↓
User enters custom code word (e.g., "codered")
  ↓
Message flow:
  1. Text → Morse Code (morse.js - toMorse())
  2. Morse → RSA Encryption
  3. Message sent with highSecurity: true
  ↓
Recipient sees: [codered] (encrypted badge)
  ↓
Recipient clicks message
  ↓
OTP prompt appears
  ↓
POST /api/auth/validate-otp
  {
    "username": "bob",
    "otp": "123456"
  }
  ↓
Backend validates TOTP (TotpService.validateTotp())
  ↓
If valid:
  - Decrypts message
  - Converts Morse → Text
  - Shows decrypted message in popup
```

---

### **Phase 4: Image Sharing**

#### 4.1 Simple Image Upload
```
User selects image file
  ↓
Frontend validates:
  - File type (must be image)
  - File size (max 10MB)
  ↓
POST /api/images/upload
  Content-Type: multipart/form-data
  Body: FormData with image file
  ↓
Backend (ImageController.java)
  - Validates file
  - Generates unique image ID (UUID)
  - Saves to: uploads/images/{imageId}.{ext}
  - Stores content type
  - Returns: { imageId, imageUrl: "/api/images/{imageId}" }
  ↓
Frontend:
  - Shows image immediately (optimistic update)
  - Publishes WebSocket message:
    {
      "sender": "alice",
      "receiver": "bob",
      "type": "image",
      "content": "/api/images/{imageId}",
      "hasImage": true,
      "isSimpleImage": true
    }
  ↓
Recipient receives message
  ↓
Frontend fetches image:
  GET /api/images/{imageId}
  ↓
Backend returns image file
  ↓
Image displayed in chat
```

#### 4.2 Steganography (Hide Text in Image)
```
User enables "Hide Image" toggle
  ↓
User selects:
  1. Image file (cover image)
  2. Text to hide
  ↓
Frontend (Chat.jsx - send()):
  1. GET /api/keys/{recipient} (get public key)
  2. Text → Morse Code (optional)
  3. Morse/Text → RSA Encryption
  4. Encrypted text → Hide in image (steganography.js)
     - Uses LSB steganography
     - Embeds encrypted text in image pixels
     - Returns base64 image
  5. Upload stego image:
     POST /api/images/upload
  6. Publish WebSocket message:
     {
       "sender": "alice",
       "receiver": "bob",
       "type": "image-stego",
       "content": "/api/images/{imageId}",
       "isImageStego": true
     }
  ↓
Recipient sees image with "Hidden Text" badge
  ↓
Recipient clicks image
  ↓
OTP prompt appears
  ↓
After OTP validation:
  1. Fetch image from server
  2. Extract text from image (steganography.js - extractTextFromImage())
  3. Decrypt extracted text (RSA)
  4. Convert Morse → Text (if needed)
  5. Show decrypted message in popup
```

---

## 🔧 Technical Implementation Details

### **Backend Technologies**

1. **Spring Boot 3.3.5**
   - REST API endpoints
   - WebSocket/STOMP for real-time messaging
   - Spring Security for authentication
   - Spring Data JPA for database operations

2. **Dependencies**:
   - `totp` (1.7.1) - TOTP generation/validation
   - `zxing` (3.5.2) - QR code generation
   - `mysql-connector-j` - MySQL database driver
   - `lombok` - Reduces boilerplate code

3. **Database Schema**:
   ```sql
   users:
     - username (PK, VARCHAR(100))
     - password_hash (VARCHAR)
     - totp_secret (VARCHAR(32))
   
   user_public_keys:
     - username (PK, VARCHAR(100))
     - public_key_pem (TEXT)
   ```

### **Frontend Technologies**

1. **React 18.2**
   - Component-based UI
   - Hooks for state management
   - Real-time updates via WebSocket

2. **Libraries**:
   - `@stomp/stompjs` - STOMP WebSocket client
   - `sockjs-client` - WebSocket fallback
   - `axios` - HTTP client
   - `react-toastify` - Toast notifications
   - Web Crypto API - RSA encryption (native browser API)

3. **Key Storage**:
   - Public key: Stored on server (database)
   - Private key: Stored in browser localStorage (never sent to server)

---

## 🔒 Security Flow Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                    Message Encryption Flow                   │
└─────────────────────────────────────────────────────────────┘

Sender (Alice):
  1. Plain Text
  2. → [Optional] Morse Code Encoding
  3. → RSA Encryption (Bob's Public Key)
  4. → Base64 Cipher Text
  5. → [Optional] Steganography (Hide in Image)
  6. → Send via WebSocket

Receiver (Bob):
  1. Receive Cipher Text / Stego Image
  2. → [If Image] Extract Text (Steganography)
  3. → RSA Decryption (Bob's Private Key)
  4. → [If Morse] Decode Morse Code
  5. → Plain Text (Display)
```

---

## 📡 API Endpoints

### **Authentication**
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - Login user
- `POST /api/auth/validate-otp` - Validate TOTP code

### **Public Keys**
- `POST /api/keys/{username}` - Register public key
- `GET /api/keys/{username}` - Get user's public key

### **Users**
- `GET /api/users` - Get list of all users

### **Images**
- `POST /api/images/upload` - Upload image
- `GET /api/images/{imageId}` - Download image

### **WebSocket**
- `WS /ws` - WebSocket endpoint
- `SUBSCRIBE /topic/messages` - Receive messages
- `PUBLISH /app/chat` - Send message

---

## 🎯 Key Features Summary

### ✅ Implemented Features

1. **User Authentication**
   - Registration with password hashing (BCrypt)
   - Login validation
   - TOTP-based 2FA with QR code generation

2. **End-to-End Encryption**
   - RSA-2048 key pair generation
   - Public key exchange
   - Message encryption/decryption

3. **Real-Time Messaging**
   - WebSocket/STOMP for instant delivery
   - One-to-one messaging
   - Message filtering by recipient

4. **Image Sharing**
   - Image upload/download
   - Image preview
   - Support for multiple formats (PNG, JPG, GIF, WebP)

5. **Advanced Security**
   - High Security mode (Morse code + encryption)
   - Steganography (hide encrypted text in images)
   - OTP validation for secure message decryption

6. **User Interface**
   - WhatsApp-like chat interface
   - User list sidebar
   - Message search
   - Responsive design

---

## 🚀 How to Run

### **Backend Setup**
```bash
cd api
# Ensure MySQL is running
# Update application.properties with your MySQL credentials
mvn spring-boot:run
# Server starts on http://localhost:8080
```

### **Frontend Setup**
```bash
cd client
npm install
npm run dev
# App starts on http://localhost:5173
```

### **Database Setup**
- MySQL database: `chatapp`
- Tables auto-created by Hibernate (ddl-auto=update)
- Credentials in `application.properties`

---

## 🔍 Message Types

The application supports 4 message types:

1. **Text Message**: Plain encrypted text
2. **High Security Message**: Morse code + encryption (shows as `[codeword]`)
3. **Simple Image**: Regular image sharing
4. **Stego Image**: Image with hidden encrypted text

---

## 📝 Important Notes

1. **Private Keys**: Never leave the browser. Stored only in localStorage.
2. **Public Keys**: Stored on server for message encryption.
3. **TOTP Secrets**: Stored in database, used for OTP validation.
4. **Image Storage**: Images stored in `api/uploads/images/` directory.
5. **WebSocket**: All messages broadcast to all subscribers; filtering done on client-side.
6. **Message IDs**: UUIDs generated for message deduplication.

---

## 🎨 UI/UX Features

- **WhatsApp-like Interface**: Familiar chat layout
- **User Sidebar**: List of online users with last message preview
- **Search**: Filter users by name
- **Message Timestamps**: Relative time display
- **Toast Notifications**: User feedback for actions
- **OTP Modal**: Secure OTP input for decryption
- **Message Popup**: Display decrypted secure messages

---

## 🔐 Security Considerations

1. **Password Security**: BCrypt hashing with salt
2. **Encryption**: RSA-2048 (industry standard)
3. **2FA**: TOTP adds extra security layer
4. **Steganography**: Additional obfuscation layer
5. **CORS**: Configured for development (should be restricted in production)
6. **CSRF**: Disabled for API (stateless authentication)

---

## 📊 Data Flow Summary

```
Registration:
  User → Register → TOTP Secret → QR Code → Scan → Ready

Login:
  User → Login → Load Private Key → Register Public Key → Connect WebSocket → Chat

Send Message:
  Type → Select User → Get Public Key → Encrypt → Send WebSocket → Display

Receive Message:
  WebSocket → Check Receiver → Decrypt → Display

Send Image:
  Select File → Upload HTTP → Get URL → Send WebSocket → Display

Send Stego:
  Select Image + Text → Encrypt → Hide in Image → Upload → Send WebSocket → Display

Decrypt Secure:
  Click Message → Enter OTP → Validate → Decrypt → Show Popup
```

---

This document provides a complete overview of the ChatApp project, including all implemented features, security mechanisms, and the flow of data through the application.

