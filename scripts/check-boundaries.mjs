import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Проверяем и type-only импорты, которые исчезнут до сборки Vite.
const server = /(?:^|\/)(?:server|#server|@audio\/server|@neondatabase|@electric-sql|@simplewebauthn\/server|drizzle-orm|web-push)(?:[/?#]|$)/
const imports = /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"`]([^'"`]+)['"`]/g
for (const root of ['apps/web', 'packages/contracts']) {
  for (const file of readdirSync(root, { recursive: true })) {
    if (file.split('/').includes('node_modules')) continue
    if (!/\.(?:vue|[cm]?[jt]sx?)$/.test(file)) continue
    const path = join(root, file)
    for (const [, specifier] of readFileSync(path, 'utf8').matchAll(imports)) {
      if (server.test(specifier) || (root === 'packages/contracts' && /^(?:node:|@audio\/web|@\/|~\/)|\/apps\/web\//.test(specifier))) {
        console.error(`${path}: запрещён импорт ${specifier}`)
        process.exitCode = 1
      }
    }
  }
}
