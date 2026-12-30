import type { AskFileHost, AskFolder } from './places'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

export interface TestFiles {
  root: string
  host: AskFileHost
  write: (files: Record<string, string>) => void
  link: (path: string, to: string) => void
  folder: (path: string, name?: string) => AskFolder
  destroy: () => void
}

export function createTestFiles(): TestFiles {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'specrun-ask-')))
  const resolve = (path: string) => realpath(path).catch(() => null)
  return {
    root,
    host: {
      openProject: resolve,
      realPath: resolve,
      isFile: async path => (await stat(path)).isFile(),
      async stat(path) {
        const found = await stat(path)
        return { isFile: found.isFile(), size: found.size, modifiedAt: found.mtimeMs }
      },
      readText: async path => new TextDecoder().decode(await readFile(path)),
      listFolder: async path => (await readdir(path, { withFileTypes: true })).map(entry => ({ name: entry.name, isDirectory: entry.isDirectory(), isFile: entry.isFile() })),
    },
    write(files) {
      for (const [path, content] of Object.entries(files)) {
        mkdirSync(dirname(join(root, path)), { recursive: true })
        writeFileSync(join(root, path), content)
      }
    },
    link: (path, to) => symlinkSync(join(root, to), join(root, path)),
    folder: (path, name = path) => ({ path: join(root, path), name, realPath: realpathSync(join(root, path)) }),
    destroy: () => rmSync(root, { recursive: true, force: true }),
  }
}
