import { createPublicKey, verify } from 'node:crypto'
import { readFileSync } from 'node:fs'

const [, , path, publicKey, signature] = process.argv
const key = createPublicKey({
  format: 'jwk',
  key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(publicKey, 'base64').toString('base64url') },
})
if (!verify(null, readFileSync(path), key, Buffer.from(signature, 'base64'))) {
  throw new Error('Подпись DMG не соответствует публичному ключу Audio')
}
