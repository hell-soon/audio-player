import assert from 'node:assert/strict'
import vm from 'node:vm'
import fs from 'node:fs'
const calls = []
let timestamp = 0
class Session {
  handlers = new Map()
  setActionHandler(action, handler) { this.handlers.set(action, handler) }
  setPositionState() {}
}
const session = new Session()
const context = { window: {}, navigator: {mediaSession: session},
  location: {origin: 'https://autio-player.vercel.app', href: 'https://autio-player.vercel.app/'},
  document: {images: []}, performance: {now: () => timestamp}, URL }
vm.runInNewContext(fs.readFileSync(new URL('../Resources/MediaBridge.js', import.meta.url),'utf8'), context)
const bridge = context.window.__audioMacMedia
assert.equal(bridge.snapshot(), null)
for (const action of ['play', 'pause', 'nexttrack', 'previoustrack']) session.setActionHandler(action, event => calls.push(event.action))
session.metadata = { title: 'Fixture 1', artist:'Fixture Artist', album:'Fixture Album', artwork:[] }
session.playbackState = 'playing'
session.setPositionState({ duration: 100, position: 10, playbackRate: 1 })
assert.equal(bridge.snapshot().position,10)
assert.equal(bridge.dispatch('nexttrack'), true)
timestamp = 40
session.handlers.get('nexttrack')({ action:'nexttrack' })
assert.deepEqual(calls,['nexttrack']) // duplicate WebKit/native delivery suppressed
timestamp = 210
assert.equal(bridge.dispatch('previoustrack'),true)
assert.equal(bridge.dispatch('toggle'),true)
session.playbackState = 'paused'
assert.equal(bridge.dispatch('toggle'),true)
assert.deepEqual(calls,['nexttrack','previoustrack','pause','play'])
assert.equal(bridge.snapshot().playing,false)
assert.equal(bridge.dispatch('unknown'), false)
session.setActionHandler('nexttrack', null)
assert.equal(bridge.dispatch('nexttrack'),false)
session.metadata = null
assert.equal(bridge.snapshot(),null)
console.log('PASS: native next, previous, play/pause; snapshot and duplicate delivery')
