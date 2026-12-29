import type { GitUncommittedChange } from '../git/types'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readUncommittedChanges } from './changes'
import { isSecretPath, leftOutByRule } from './left-out'
import { createTestRepo } from './test-repo'

describe('像密碼的檔名', () => {
  it.each(['.env', '.env.local', '.env.example.local', '.envrc', '.ENV', 'apps/web/.env.production', 'server.pem', 'a.key', 'a.p12', 'a.PFX', 'id_rsa', 'id_ed25519.pub', '.ssh/id_ecdsa_work', 'credentials.json', 'aws-credential', 'useSecret.ts', 'client_SECRET.json'])('%s', (path) => {
    expect(isSecretPath(path)).toBe(true)
  })

  it.each(['.env.example', 'a/.env.sample', '.env.template', 'src/env.ts', 'secret/readme.md', 'credentials/list.ts', '.env/config.ts', 'keyboard.ts', 'monkey', 'grid_rsa.ts'])('%s 照一般檔案處理', (path) => {
    expect(isSecretPath(path)).toBe(false)
  })
})

describe('不靠 AI 就不勾選的檔案', () => {
  let t: ReturnType<typeof createTestRepo>
  beforeEach(() => t = createTestRepo())
  afterEach(() => t.destroy())

  async function leftOut() {
    const read = await readUncommittedChanges(t.runner())
    if (read.kind !== 'ready')
      throw new Error(read.output)
    return Object.fromEntries([...leftOutByRule(read.files)].map(([path, { kind }]) => [path, kind]))
  }

  it('新增、修改、刪除都算；資料夾本身是另一個 repo 時另外標明', async () => {
    t.write('.env', 'A=1\n')
    t.write('server.key', 'k\n')
    t.write('a.ts', 'a\n')
    t.commitAll()
    t.write('a.ts', 'b\n')
    t.write('server.key', 'k2\n')
    t.remove('.env')
    t.write('credentials.json', '{}')
    t.write('vendor/nested/x.ts', 'x')
    t.git('init', '-q', 'vendor/nested')
    t.git('-C', 'vendor/nested', '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'x')

    expect(await leftOut()).toEqual({ '.env': 'secret', 'server.key': 'secret', 'credentials.json': 'secret', 'vendor/nested/': 'other-repo' })
  })

  it('用 git mv 改名：舊名或新名像密碼都算', async () => {
    t.write('.env', 'TOKEN=abc\n')
    t.write('plain.txt', 'hello\n')
    t.commitAll()
    t.git('mv', '.env', 'settings.txt')
    t.git('mv', 'plain.txt', 'secret.txt')

    expect(await leftOut()).toEqual({ 'settings.txt': 'secret', 'secret.txt': 'secret' })
  })

  it('沒有暫存的改名，結果跟 git mv 相同；空檔案與其他新檔案不受影響', async () => {
    t.write('.env', 'TOKEN=abc\n')
    t.write('.env.local', '')
    t.commitAll()
    t.remove('.env')
    t.remove('.env.local')
    t.write('settings.txt', 'TOKEN=abc\n')
    t.write('empty.txt', '')
    t.write('b.ts', 'b\n')

    expect(await leftOut()).toEqual({ '.env': 'secret', '.env.local': 'secret', 'settings.txt': 'secret' })
  })

  it('同樣內容的 .env 還在時，.env.example 照一般檔案處理', () => {
    const file = (path: string): GitUncommittedChange => ({ path, status: 'A', otherRepo: false, id: `new file mode 100644 index ${'0'.repeat(40)}..${'a'.repeat(40)}` })
    expect([...leftOutByRule([file('.env'), file('.env.example')]).keys()]).toEqual(['.env'])
  })
})
