import { describe, expect, it } from 'vitest'
import { isAllowedRequest } from './local-request'

const APP_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:3210', 'http://127.0.0.1:3210']

describe('isAllowedRequest', () => {
  it.each(['localhost', 'localhost:3210', 'LOCALHOST:3210', '127.0.0.1', '127.0.0.1:5173', '[::1]', '[::1]:3210'])('本機的 Host %s、沒帶 Origin：放行', (host) => {
    expect(isAllowedRequest(host, undefined)).toBe(true)
  })

  it.each(APP_ORIGINS)('自己的 Origin %s：放行', (origin) => {
    expect(isAllowedRequest('localhost:3210', origin)).toBe(true)
  })

  it.each([
    undefined,
    '',
    'evil.example',
    'evil.example:3210',
    'localhost.evil.example',
    'localhost.evil.example:3210',
    '127.0.0.1.evil.example',
    'evil-localhost',
    'localhost:3210.evil.example',
    'evil.example@localhost',
    '0.0.0.0:3210',
    '192.168.0.10:3210',
  ])('偽造的 Host %j：拒絕，Origin 合法也一樣', (host) => {
    expect(isAllowedRequest(host, undefined)).toBe(false)
    expect(isAllowedRequest(host, APP_ORIGINS[0])).toBe(false)
  })

  it.each([
    'null',
    '',
    'http://evil.example',
    'http://localhost.evil.example',
    'http://localhost.evil.example:5173',
    'http://localhost:5173.evil.example',
    'http://localhost:5174',
    'http://localhost:4173',
    'http://127.0.0.1:8080',
    'http://localhost',
    'https://localhost:5173',
  ])('別處的 Origin %j：拒絕', (origin) => {
    expect(isAllowedRequest('localhost:3210', origin)).toBe(false)
  })
})
