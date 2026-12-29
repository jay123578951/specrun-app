import type { GitUncommittedChange } from '../git/types'

export type LeftOut
  = { kind: 'secret' }
    | { kind: 'other-repo' }
    | { kind: 'unrelated', reason: string }

const SECRET_NAMES = [
  /^\.env(?!\.(?:example|sample|template)$)/i,
  /\.(?:pem|key|p12|pfx)$/i,
  /^id_(?:rsa|dsa|ecdsa|ed25519)/i,
  /credential|secret/i,
]

export function isSecretPath(path: string): boolean {
  const name = path.slice(path.lastIndexOf('/') + 1)
  return SECRET_NAMES.some(pattern => pattern.test(name))
}

export function leftOutByRule(files: GitUncommittedChange[]): Map<string, LeftOut> {
  const isSecret = ({ path, from }: GitUncommittedChange) => isSecretPath(path) || (from !== undefined && isSecretPath(from))
  // 沒有暫存的改名，git 列成一個刪除與一個新增，內容的代碼相同
  const movedAway = new Set(files.filter(isSecret).map(file => deletedContent(file.id)).filter(id => id !== undefined))
  return new Map(files.flatMap((file): [string, LeftOut][] => {
    if (isSecret(file) || movedAway.has(addedContent(file.id) ?? ''))
      return [[file.path, { kind: 'secret' }]]
    return file.otherRepo ? [[file.path, { kind: 'other-repo' }]] : []
  }))
}

// git 對空檔案算出的代碼，SHA-1 與 SHA-256 各一個
const EMPTY_CONTENT = [
  'e69de29bb2d1d6434b8b29ae775ad8c2e48c5391',
  '473a0f4c3be8a93681a267e3b1e9a7dcda1185436fe141f7749120a303721813',
]

function deletedContent(id: string): string | undefined {
  return contentIn(/deleted file mode \d+ index ([\da-f]+)\.\./, id)
}

function addedContent(id: string): string | undefined {
  return contentIn(/new file mode \d+ index 0+\.\.([\da-f]+)/, id)
}

function contentIn(pattern: RegExp, id: string): string | undefined {
  const content = pattern.exec(id)?.[1]
  return content && !EMPTY_CONTENT.includes(content) ? content : undefined
}
