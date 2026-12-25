import { describe, expect, it } from 'vitest'
import { outputOf, redactCredentials } from './output'

const REJECTED = 'URL rejected: Port number was not a decimal number between 0 and 65535'
const access = (url: string, rest: string) => `fatal: unable to access '${url}': ${rest}`

describe('redactCredentials', () => {
  it.each(['se/cret', 'se\'cret', 'se"cret', 'se?cret', 'se#cret', 'se\'/cret', 'se"/?#cret'])('hides the password %j in a URL', (password) => {
    const text = redactCredentials(access(`http://user:${password}@example.com/x.git/`, REJECTED))

    expect(text).toBe(access('http://***@example.com/x.git/', REJECTED))
  })

  it.each([
    ['http://user:12/cret@example.com/x.git/', 'Could not resolve host: user', 'user'],
    ['http://us?er:cret@example.com/x.git/', 'Could not resolve host: us', 'us'],
    ['http://example.com/x.git/', 'Could not resolve host: user', 'user'],
    ['http://12:34/cret@example.com/x.git/', 'Failed to connect to 0.0.0.12 port 34 after 0 ms: Couldn\'t connect to server', '0.0.0.12'],
  ])('hides the fragment curl took for a host: %s %s', (url, rest, fragment) => {
    const text = redactCredentials(access(url, rest))

    expect(text.split('\': ')[1]).not.toContain(fragment)
    expect(text.split('\': ')[1]).toContain('***')
    expect(text).not.toContain('cret')
  })

  it('hides the fragment ssh took for a host name', () => {
    expect(redactCredentials('ssh: Could not resolve hostname user:se: nodename nor servname provided, or not known'))
      .toBe('ssh: Could not resolve hostname ***: nodename nor servname provided, or not known')
  })

  it.each([
    access('https://example.com/x.git/', 'Could not resolve host: example.com'),
    access('https://Example.COM/x.git/', 'Could not resolve host: example.com'),
    access('https://example.com/x.git/', 'Failed to connect to Example.com port 443 after 3 ms: Couldn\'t connect to server'),
    access('http://[::1]:1/x.git/', 'Failed to connect to ::1 port 1 after 0 ms: Couldn\'t connect to server'),
    access('http://127.0.0.1:1/x.git/', 'Failed to connect to 127.0.0.1 port 1 after 0 ms: Couldn\'t connect to server'),
    'ssh: Could not resolve hostname github.com: nodename nor servname provided, or not known',
  ])('leaves the right host alone: %s', (line) => {
    expect(redactCredentials(line)).toBe(line)
  })

  it('keeps the right host when the URL carried credentials', () => {
    const rest = 'Failed to connect to ::1 port 1 after 0 ms: Couldn\'t connect to server'

    expect(redactCredentials(access('http://user:secret@[::1]:1/x.git/', rest))).toBe(access('http://***@[::1]:1/x.git/', rest))
  })

  it('applies to both streams and to failed runs', () => {
    const line = access('http://user:se/cret@example.com/x.git/', REJECTED)

    expect(outputOf({ kind: 'timed-out', stdout: line, stderr: line })).not.toContain('cret')
    expect(outputOf({ kind: 'failed', message: line })).not.toContain('cret')
  })
})
