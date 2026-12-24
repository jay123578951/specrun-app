import { describe, expect, it } from 'vitest'
import { askClaudeText } from './ask-claude'

const detail = '"openspec list --json" did not finish within 15000ms.'

describe('askClaudeText', () => {
  it('有專案時含路徑、提示文字與完整原因', () => {
    expect(askClaudeText({ message: 'Refresh failed.', detail, projectPath: '/Users/me/code/ds' })).toBe(
      `In the project at /Users/me/code/ds, specrun showed this error:

Refresh failed.

Details:
"openspec list --json" did not finish within 15000ms.

Explain the cause and suggest a fix. Wait for my confirmation before changing anything.`,
    )
  })

  it('沒有專案時沒有路徑那一句', () => {
    expect(askClaudeText({ message: 'Refresh failed.', detail })).toBe(
      `specrun showed this error:

Refresh failed.

Details:
"openspec list --json" did not finish within 15000ms.

Explain the cause and suggest a fix. Wait for my confirmation before changing anything.`,
    )
  })

  it('200 行的原因一行都不少', () => {
    const long = Array.from({ length: 200 }, (_, i) => `line ${i + 1}`).join('\n')

    expect(askClaudeText({ message: 'Refresh failed.', detail: long })).toContain(`Details:\n${long}\n\nExplain`)
  })

  it('原因有多行時換行保留', () => {
    const text = askClaudeText({ message: 'Refresh failed.', detail: 'line 1\n  line 2\n\nline 4' })

    expect(text).toContain('Details:\nline 1\n  line 2\n\nline 4\n\nExplain')
  })
})
