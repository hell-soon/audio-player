import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function plan(previous, initial, commits, bump = 'auto') {
  if (!['auto', 'patch', 'minor', 'major'].includes(bump)) throw new Error('Недопустимый тип версии')
  let version = initial
  if (previous) {
    const [major, minor, patch] = previous.split('.').map(Number)
    if (bump === 'auto') {
      const breaking = commits.some(c => /^\w+(?:\([^)]+\))?!:/.test(c.subject) || /^BREAKING[ -]CHANGE:/m.test(c.body))
      bump = breaking ? 'major' : commits.some(c => /^feat(?:\([^)]+\))?:/.test(c.subject)) ? 'minor' : 'patch'
    }
    version = (bump === 'major' ? [major + 1, 0, 0] : bump === 'minor' ? [major, minor + 1, 0] : [major, minor, patch + 1]).join('.')
  }
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Некорректная версия macOS')
  const lines = commits.flatMap(({ subject, body }) => {
    const notes = [...body.matchAll(/^Release-note:[ \t]*(.+)$/gmi)].map(m => m[1].trim()).filter(Boolean)
    return notes.length ? notes : [subject]
  })
  const notes = [...new Set(lines)].map(line => '- ' + line).join('\n') || 'Ручная сборка Audio для macOS.'
  return { version, notes: notes + '\n\nApple Silicon · macOS 14+. Подпись ad-hoc, без нотарификации Apple.' }
}

function run() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  const env = process.env
  const initial = execFileSync('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', 'Resources/Info.plist'], { encoding: 'utf8' }).trim()
  const minimum = execFileSync('plutil', ['-extract', 'LSMinimumSystemVersion', 'raw', 'Resources/Info.plist'], { encoding: 'utf8' }).trim()
  if (!/^\d+\.\d+(\.\d+)?$/.test(minimum)) throw new Error('Invalid minimum macOS version')
  const tags = git('tag', '--list', 'macos-v*', '--sort=-version:refname').split('\n').filter(t => /^macos-v\d+\.\d+\.\d+$/.test(t))
  const last = tags[0]
  const head = git('rev-parse', 'HEAD')
  const existing = tags.find(tag => git('rev-list', '-1', tag) === head)
  const main = env.GITHUB_REF === 'refs/heads/main'
  const manual = env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.PUBLISH === 'true'
  const push = env.GITHUB_EVENT_NAME === 'push' && env.BEFORE && !/^0+$/.test(env.BEFORE)
  const changed = push && git('diff', '--name-only', env.BEFORE, 'HEAD', '--', '.')
  const publish = Boolean(main && (manual || changed) && !existing)
  if (publish && last) git('merge-base', '--is-ancestor', last, 'HEAD')
  const raw = git('log', '--no-merges', '--format=%s%x00%b%x00', last ? last + '..HEAD' : 'HEAD', '--', '.')
  const fields = raw.split('\0')
  const commits = []
  for (let i = 0; i + 1 < fields.length; i += 2) commits.push({ subject: fields[i].trim(), body: fields[i + 1] })
  const result = plan(last?.slice(7), initial, commits, manual ? env.BUMP || 'auto' : 'auto')
  const version = existing?.slice(7) || (publish ? result.version : last?.slice(7) || initial)
  const outputs = {
    version, publish, build: Number(git('rev-list', '--count', 'HEAD')) + 2,
    notes: Buffer.from(result.notes + '\n\nAudio-Minimum-macOS: ' + (minimum.split('.').length === 2 ? minimum + '.0' : minimum)).toString('base64'),
  }
  for (const [key, value] of Object.entries(outputs)) appendFileSync(env.GITHUB_OUTPUT, key + '=' + value + '\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run()
