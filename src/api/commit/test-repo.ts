import type { GitIndexRunner, GitRunOptions, GitRunOutcome } from '../git/types'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { GIT_ENV, GIT_MAX_OUTPUT_BYTES } from '../git/args'

export type Override = (args: string[], options: GitRunOptions) => GitRunOutcome | void | Promise<GitRunOutcome | void>

export type TestRepo = ReturnType<typeof createTestRepo>

export function createTestRepo() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'specrun-commit-')))
  const repo = join(root, 'repo')
  mkdirSync(repo)
  const env: Record<string, string> = {
    PATH: process.env.PATH!,
    HOME: root,
    GIT_CONFIG_GLOBAL: join(root, 'gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
  }

  const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd()
  const write = (path: string, content: string) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true })
    writeFileSync(join(repo, path), content)
  }
  const commitAll = (message = 'base') => {
    git('add', '-A')
    git('commit', '-q', '-m', message)
  }

  git('init', '-q', '-b', 'main')
  git('config', 'user.name', 't')
  git('config', 'user.email', 't@example.com')

  return {
    root,
    repo,
    env,
    git,
    write,
    commitAll,
    remove: (path: string) => rmSync(join(repo, path), { recursive: true }),
    read: (path: string) => readFileSync(join(repo, path), 'utf8'),
    exists: (path: string) => existsSync(join(repo, path)),
    status: () => git('-c', 'core.quotePath=false', '--no-optional-locks', 'status', '--porcelain', '-uall'),
    hook(name: string, script: string) {
      const path = join(repo, '.git/hooks', name)
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, `#!/bin/sh\n${script}\n`)
      chmodSync(path, 0o755)
    },
    destroy: () => rmSync(root, { recursive: true, force: true }),
    runner({ cwd = repo, override = () => {} }: { cwd?: string, override?: Override } = {}): GitIndexRunner & { calls: ({ args: string[] } & GitRunOptions)[] } {
      const calls: ({ args: string[] } & GitRunOptions)[] = []
      return {
        calls,
        async run(args, options) {
          calls.push({ args, ...options })
          const replaced = await override(args, options)
          if (replaced)
            return replaced
          const childEnv = Object.fromEntries(Object.entries({ ...env, ...GIT_ENV, ...options.env }).filter((entry): entry is [string, string] => entry[1] !== null))
          const { status, stdout, stderr, error } = spawnSync('git', args, { cwd, env: childEnv, input: options.input, encoding: 'utf8', maxBuffer: GIT_MAX_OUTPUT_BYTES })
          if ((error as NodeJS.ErrnoException | undefined)?.code === 'ENOBUFS')
            return { kind: 'failed', message: 'too long', tooLong: true }
          return { kind: 'exited', status: status!, stdout, stderr }
        },
        exists: async path => existsSync(path),
        readText: path => readFile(path, 'utf8'),
        stat: async path => existsSync(path) ? { mtimeMs: statSync(path).mtimeMs, size: statSync(path).size } : null,
        remove: async path => rmSync(path, { force: true }),
        list: async path => readdirSync(path),
      }
    },
  }
}
