const TEXT_ENCODER = new TextEncoder()
const TEXT_DECODER = new TextDecoder()

const PUBLIC_KEY_STORAGE = 'chatapp_public_key_pem'
const PRIVATE_KEY_STORAGE = 'chatapp_private_key_jwk'

export async function ensureKeyPair() {
  const existingPem = localStorage.getItem(PUBLIC_KEY_STORAGE)
  const existingPriv = localStorage.getItem(PRIVATE_KEY_STORAGE)
  if (existingPem && existingPriv) {
    return { publicKeyPem: existingPem, privateKeyJwk: JSON.parse(existingPriv) }
  }
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['encrypt', 'decrypt']
  )
  const spki = await crypto.subtle.exportKey('spki', keyPair.publicKey)
  const pem = spkiToPem(new Uint8Array(spki))
  const privateJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey)
  localStorage.setItem(PUBLIC_KEY_STORAGE, pem)
  localStorage.setItem(PRIVATE_KEY_STORAGE, JSON.stringify(privateJwk))
  return { publicKeyPem: pem, privateKeyJwk: privateJwk }
}

export async function importPublicKeyFromPem(pem) {
  const b64 = pem
    .replace('-----BEGIN PUBLIC KEY-----', '')
    .replace('-----END PUBLIC KEY-----', '')
    .replace(/\s+/g, '')
  const der = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer
  return await crypto.subtle.importKey(
    'spki',
    der,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    true,
    ['encrypt']
  )
}

export async function importPrivateKeyFromJwk(jwk) {
  return await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    true,
    ['decrypt']
  )
}

export async function encryptWithPublicKey(publicKey, plaintext) {
  const data = TEXT_ENCODER.encode(plaintext)
  const buf = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, data)
  return arrayBufferToBase64(buf)
}

export async function decryptWithPrivateKey(privateKey, base64Cipher) {
  const cipherBytes = base64ToUint8Array(base64Cipher)
  const buf = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, privateKey, cipherBytes)
  return TEXT_DECODER.decode(buf)
}

function spkiToPem(spkiBytes) {
  const b64 = btoa(String.fromCharCode(...spkiBytes))
  const wrapped = b64.match(/.{1,64}/g).join('\n')
  return `-----BEGIN PUBLIC KEY-----\n${wrapped}\n-----END PUBLIC KEY-----`
}

function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return btoa(binary)
}

function base64ToUint8Array(base64) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}


