import type { AiToolId } from '../ai-tools'
import { describe, expect, it } from 'vitest'
import { readAnswerRun } from '../ai-tools'
import { parseDraftAnswer } from './answer'

const PATHS = ['a.ts', 'new.ts', 'README.md']
const ANSWER = JSON.stringify({ message: 'feat: 新增\n\n- 細項', leftOut: [{ path: 'README.md', reason: '跟這次無關' }] })
const PARSED = { message: 'feat: 新增\n\n- 細項', leftOut: new Map([['README.md', '跟這次無關']]) }

describe('解析 AI 的回答', () => {
  it.each([
    ['正常的 JSON', ANSWER],
    ['前後夾雜文字', `Here is the message:\n${ANSWER}\nLet me know.`],
    ['包在程式碼區塊裡', `\`\`\`json\n${ANSWER}\n\`\`\``],
  ])('%s', (_, text) => {
    expect(parseDraftAnswer(text, PATHS)).toEqual(PARSED)
  })

  it.each([
    ['沒有訊息', '{"leftOut": []}'],
    ['訊息是空的', '{"message": " \\n ", "leftOut": []}'],
    ['訊息不是文字', '{"message": ["a"]}'],
    ['沒有 JSON', 'I cannot do that.'],
    ['JSON 不完整', '{"message": "a"'],
    ['空的回答', ''],
    ['只有陣列', '[1]'],
  ])('%s：算沒寫成', (_, text) => {
    expect(parseDraftAnswer(text, PATHS)).toBeNull()
  })

  it('排除不存在的檔案時忽略；改名的檔案以新的路徑為準', () => {
    const leftOut = [{ path: 'nope.ts', reason: 'x' }, { path: 'old.ts', reason: 'x' }, { path: 'new.ts', reason: '改名' }]
    expect(parseDraftAnswer(JSON.stringify({ message: 'm', leftOut }), PATHS)).toEqual({ message: 'm', leftOut: new Map([['new.ts', '改名']]) })
  })

  it('leftOut 的形狀不對時只留看得懂的；沒寫原因時補上說明', () => {
    const parse = (leftOut: unknown) => parseDraftAnswer(JSON.stringify({ message: 'm', leftOut }), PATHS)!.leftOut
    expect(parse(undefined).size).toBe(0)
    expect(parse('a.ts').size).toBe(0)
    expect(parse([null, 'a.ts', { path: 1 }, { path: 'a.ts' }])).toEqual(new Map([['a.ts', 'The AI did not give a reason.']]))
  })
})

describe('從兩家的輸出取得回答', () => {
  const MARK = '\n__specrun_ai_tool__ answer\n'
  const NOISE = 'Welcome! {"type":"result","result":"noise"}\n{"type":"item.completed","item":{"type":"agent_message","text":"noise"}}'
  const read = (id: AiToolId, { stdout = '', stderr = '', exitCode = 0 as number | null, timedOut = false }) =>
    readAnswerRun(id, { stdout: `${NOISE}${MARK}${stdout}`, stderr: `Error: from zshrc${MARK}${stderr}`, exitCode, timedOut })
  const lines = (...events: unknown[]) => events.map(event => JSON.stringify(event)).join('\n')
  const message = (text: string) => ({ type: 'item.completed', item: { type: 'agent_message', text } })

  it('claude Code：取 result，略過前後的其他文字', () => {
    const result = { type: 'result', subtype: 'success', is_error: false, result: ANSWER }
    expect(read('claude', { stdout: `${lines(result)}\nBye` })).toEqual({ kind: 'answered', text: ANSWER })
    expect(read('claude', { stdout: lines([{ type: 'system' }, result]) })).toEqual({ kind: 'answered', text: ANSWER })
  })

  it('codex：取最後一個 agent_message，提醒不算失敗，拿掉 U+200B', () => {
    const stdout = lines(
      { type: 'thread.started' },
      { type: 'item.completed', item: { type: 'error', message: 'Code Mode is unavailable' } },
      message('thinking'),
      message(ANSWER.replace('細項', '$\u200Bskill 細項')),
      { type: 'turn.completed' },
    )
    expect(read('codex', { stdout: `not json\n{broken\n${stdout}` })).toEqual({ kind: 'answered', text: ANSWER.replace('細項', '$skill 細項') })
  })

  it('額度用完、登入過期：取工具自己寫的說明', () => {
    const limit = 'You\'ve hit your limit · resets 3pm'
    expect(read('claude', { exitCode: 1, stdout: lines({ type: 'result', subtype: 'success', is_error: true, result: limit }) })).toEqual({ kind: 'failed', reason: limit })
    const events = [message('half'), { type: 'error', message: 'x' }, { type: 'turn.failed', error: { message: 'You\'ve hit your usage limit.' } }]
    expect(read('codex', { exitCode: 1, stdout: lines(...events), stderr: 'Error: other' })).toEqual({ kind: 'failed', reason: 'You\'ve hit your usage limit.' })
  })

  it('沒有說明時：Codex 取 stderr 最後一行 Error，Claude Code 取最後一段', () => {
    expect(read('codex', { exitCode: 1, stderr: 'Error: first\n\u001B[31mError loading config.toml: bad\u001B[0m\nhint\n' })).toEqual({ kind: 'failed', reason: 'Error loading config.toml: bad' })
    expect(read('claude', { exitCode: 1, stderr: 'warning\n\nerror: unknown option\nrun --help\n' })).toEqual({ kind: 'failed', reason: 'error: unknown option\nrun --help' })
  })

  it('原因最多 300 字，遮住網址裡的密碼與 API key，不會切出半個字', () => {
    const reason = (result: string) => {
      const answer = read('claude', { exitCode: 1, stdout: lines({ type: 'result', is_error: true, result }) })
      return answer.kind === 'failed' ? answer.reason : ''
    }
    expect(reason('x'.repeat(500))).toHaveLength(300)
    expect(reason(`${'x'.repeat(299)}😀`)).toBe('x'.repeat(299))
    expect(reason('proxy http://user:pa/ss@example.com failed, key sk-ant-abc_123')).toBe('proxy http://***@example.com failed, key sk-***')
    expect(reason(`${'x'.repeat(280)} http://user:password-that-is-long@example.com`)).not.toContain('password')
  })

  it.each(['claude', 'codex'] as const)('%s 什麼都沒印、被停掉、逾時', (id) => {
    const name = { claude: 'Claude Code', codex: 'Codex' }[id]
    expect(read(id, {})).toEqual({ kind: 'failed', reason: `${name} stopped without an answer (exit code 0).` })
    expect(read(id, { exitCode: null })).toEqual({ kind: 'failed', reason: `${name} stopped without an answer.` })
    expect(read(id, { exitCode: null, timedOut: true })).toEqual({ kind: 'failed', reason: `${name} did not finish within 2 minutes.` })
  })

  it('設定檔載入時就停掉：不把設定檔印的文字當成回答或原因', () => {
    expect(readAnswerRun('codex', { stdout: NOISE, stderr: 'Error: from zshrc', exitCode: 1, timedOut: false })).toEqual({ kind: 'failed', reason: 'Codex stopped without an answer (exit code 1).' })
  })

  it('結束代碼不是 0 時，印了回答也算沒寫成', () => {
    expect(read('claude', { exitCode: 1, stdout: lines({ type: 'result', is_error: false, result: ANSWER }) })).toEqual({ kind: 'failed', reason: 'Claude Code stopped without an answer (exit code 1).' })
  })
})
