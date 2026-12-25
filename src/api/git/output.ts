import type { GitRunOutcome } from './types'

const CURL_HOST = /(unable to access '([^\n]*)': (?:Could not resolve host: |Failed to connect to ))(\S+)(?: port \d+)?/g

export function redactCredentials(text: string): string {
  return text
    // git 解析不了含 `/` 的密碼時，會把網址連同密碼原樣印出來
    .replace(/(\b[a-z][a-z\d+.-]*:\/\/)\S*@/gi, '$1***@')
    // 密碼含 `/`、`?`、`#` 時，curl 會把帳號或密碼的片段當成主機或 port 印出來
    .replace(CURL_HOST, (line, start: string, url: string, host: string) =>
      host.toLowerCase() === hostOf(url) ? line : `${start}***`)
    // ssh 不收網址裡的密碼，密碼含 `/` 時會把 `帳號:密碼前段` 當成主機名稱印出來
    .replace(/(Could not resolve hostname )[^\s:]*:\S*(?=: )/g, '$1***')
}

function hostOf(url: string): string {
  const authority = url.slice(url.indexOf('://') + 3).replace(/^.*@/, '')
  return (/^\[([^\]]*)\]/.exec(authority)?.[1] ?? authority.split(/[/?#:]/)[0]!).toLowerCase()
}

export function outputOf(outcome: GitRunOutcome): string {
  switch (outcome.kind) {
    case 'exited':
    case 'timed-out':
      return redactCredentials([outcome.stdout, outcome.stderr].map(text => text.trim()).filter(Boolean).join('\n'))
    case 'failed':
      return redactCredentials(outcome.message)
    case 'not-installed':
      return ''
  }
}

export function succeeded(outcome: GitRunOutcome): outcome is Extract<GitRunOutcome, { kind: 'exited' }> & { status: 0 } {
  return outcome.kind === 'exited' && outcome.status === 0
}
