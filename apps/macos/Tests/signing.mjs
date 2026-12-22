// Одноразовая тестовая пара живёт в памяти процесса. Keychain и ключи выпуска не используются.
import { execFileSync, spawnSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

mkdirSync('.build', { recursive: true })
const scratch = mkdtempSync(resolve('.build/sign-test.'))
const cwd = resolve(scratch, 'apps/macos')
const env = { PATH: process.env.PATH, HOME: process.env.HOME, AUDIO_VERSION: '9.8.7', AUDIO_BUILD: '987' }
const run = (cmd, ...args) => execFileSync(cmd, args, { cwd, env, stdio: 'inherit' })
function pair() {
  const { privateKey } = generateKeyPairSync('ed25519')
  const { x, d } = privateKey.export({ format: 'jwk' })
  return [x, d].map(value => Buffer.from(value, 'base64url').toString('base64'))
}
function sign(secret) {
  const result = spawnSync('./scripts/sign-feed.sh', [], {
    cwd, env: { ...env, AUDIO_SPARKLE_PRIVATE_KEY: secret }, stdio: 'ignore',
  })
  return result.status === 0
}
try {
  mkdirSync(resolve(cwd, '.build'), { recursive: true })
  for (const file of ['../../LICENSE', 'Sources', 'Resources', 'scripts', 'build.sh']) {
    cpSync(file, resolve(cwd, file), { recursive: true })
  }
  const cache = '.build/Sparkle-2.11.0.tar.xz'
  if (existsSync(cache)) cpSync(cache, resolve(cwd, cache))
  const [pub, secret] = pair()
  writeFileSync(resolve(cwd, 'Resources/Sparkle.pub'), pub)
  run('./build.sh')
  run('codesign', '--verify', '--strict', '--deep', 'dist/Audio.app')
  mkdirSync(resolve(cwd, 'image'))
  run('ditto', 'dist/Audio.app', 'image/Audio.app')
  symlinkSync('/Applications', resolve(cwd, 'image/Applications'))
  run('hdiutil', 'create', '-volname', 'Audio', '-srcfolder', 'image', '-format', 'UDZO', 'dist/Audio-arm64.dmg')
  assert(!sign(''))
  assert(!sign(pair()[1]))
  assert(sign(secret), 'Sparkle did not validate the test feed')
  const feed = readFileSync(resolve(cwd, 'dist/appcast.xml'), 'utf8')
  assert(feed.includes('/macos-v9.8.7/Audio-arm64.dmg'))
  assert(feed.includes('sparkle:edSignature='))
  const tool = readFileSync(resolve(cwd, '.build/sparkle-path'), 'utf8').trim() + '/bin/sign_update'
  writeFileSync(resolve(cwd, 'dist/changed.xml'), feed.replace('9.8.7', '9.8.8'))
  const tampered = spawnSync(tool, ['--ed-key-file', '-', '--verify', 'dist/changed.xml'],
    { cwd, env, input: secret + '\n', stdio: ['pipe', 'ignore', 'ignore'] })
  assert(tampered.status > 0)
  console.log('PASS: signed DMG and appcast, missing/wrong key and tampered feed rejected')
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
