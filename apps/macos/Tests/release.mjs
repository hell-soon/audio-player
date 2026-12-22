import assert from 'node:assert/strict'
import { plan } from '../scripts/release.mjs'

const feature = { subject: 'feat(mac): media keys', body: 'Details\nRelease-note: Медиаклавиши\nRelease-note: Пауза' }
const fix = { subject: 'fix: playback', body: '' }
assert.equal(plan(null, '0.1.1', [feature]).version, '0.1.1')
const next = (commits, bump) => plan('0.1.1', '0.1.1', commits, bump)
assert.equal(next([fix]).version, '0.1.2')
assert.equal(next([feature, fix]).version, '0.2.0')
assert.equal(next([{ ...fix, subject: 'feat(mac)!: change' }]).version, '1.0.0')
assert.equal(next([{ ...fix, body: 'BREAKING CHANGE: new format' }]).version, '1.0.0')
assert.equal(next([feature], 'patch').version, '0.1.2')
assert.equal(next([], 'major').version, '1.0.0')
assert.match(next([feature, fix]).notes, /- Медиаклавиши\n- Пауза\n- fix: playback/)
assert.doesNotMatch(next([feature]).notes, /Details/)
assert.throws(() => next([], 'invalid'))
console.log('PASS: macOS versions and release notes')
