import { describe, expect, it } from 'vitest'
import { askClaudeText, askGitBlockedText, askGitDivergedText, askGitFailureText, askGitMergeText } from './ask-claude'

const detail = '"openspec list --json" did not finish within 15000ms.'

describe('askClaudeText', () => {
  it('有專案時含路徑、提示文字與完整原因', () => {
    expect(askClaudeText({ message: 'Refresh failed.', detail, projectPath: '/Users/me/code/ds' })).toBe(
      `In the project at /Users/me/code/ds, Specrun showed this error:

Refresh failed.

Details:
"openspec list --json" did not finish within 15000ms.

Explain the cause and suggest a fix. Wait for my confirmation before changing anything.`,
    )
  })

  it('沒有專案時沒有路徑那一句', () => {
    expect(askClaudeText({ message: 'Refresh failed.', detail })).toBe(
      `Specrun showed this error:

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

describe('git 的三種請求文字', () => {
  const projectPath = '/Users/me/code/ds'

  it('動作失敗含路徑、分支、動作、原因與完整輸出', () => {
    const failure = { action: 'push' as const, reason: 'The remote has new commits.', output: 'line 1\nline 2' }

    expect(askGitFailureText({ projectPath, branch: 'dev', failure })).toBe(
      `In the project at /Users/me/code/ds, Specrun could not push the branch dev.

The remote has new commits.

git output:
line 1
line 2

Explain the cause and suggest a fix. Wait for my confirmation before changing anything.`,
    )
  })

  it.each<['commit' | 'refresh-index', string]>([
    ['commit', 'could not commit to the branch dev'],
    ['refresh-index', 'committed to the branch dev, but git still shows some of the committed files as changed'],
  ])('%s 失敗：路徑、分支、完整輸出與先說明再等確認', (action, step) => {
    const text = askGitFailureText({ projectPath, branch: 'dev', failure: { action, reason: 'r', output: 'lint 1\nlint 2' } })

    expect(text.split('\n')[0]).toBe(`In the project at ${projectPath}, Specrun ${step}.`)
    expect(text).toContain('git output:\nlint 1\nlint 2\n')
    expect(text).toContain('Wait for my confirmation before changing anything.')
  })

  it('git 沒有輸出時寫明', () => {
    const failure = { action: 'merge' as const, reason: 'It did not finish.', output: '' }

    expect(askGitFailureText({ projectPath, branch: 'x', failure })).toContain('git output:\n(git printed nothing)')
  })

  it('有檔案沒更新：句子寫合併完成但檔案沒更新', () => {
    const failure = { action: 'update-files' as const, reason: 'r', output: 'ro/new' }
    const text = askGitFailureText({ projectPath, branch: 'feat/x', failure })

    expect(text.split('\n')[0]).toBe(`In the project at ${projectPath}, Specrun merged the branch feat/x, but some files differ from the merged branch.`)
    expect(text).toContain('ro/new')
    expect(text).toContain('Wait for my confirmation')
  })

  it('接不上去：不刪分支時不提刪除', () => {
    const text = askGitMergeText({ projectPath, branch: 'feat/x', target: 'dev', deleteBranch: false })

    expect(text).toContain('merge feat/x into dev')
    expect(text).not.toContain('delete')
    expect(text).toContain('Do not push yet.')
  })

  it('有衝突時列出檔案，要求先給使用者看', () => {
    expect(askGitMergeText({ projectPath, branch: 'feat/x', target: 'dev', deleteBranch: true, conflicts: ['src/a.ts', '檔 案'] })).toBe(
      `In the project at ${projectPath}, merge feat/x into dev. These files have conflicts:
- src/a.ts
- 檔 案

Follow this project's merge rules. Show me each conflict first and do not decide on your own.
After merging, delete the local branch feat/x.
Do not push yet.`,
    )
    expect(askGitMergeText({ projectPath, branch: 'feat/x', target: 'dev', deleteBranch: false, conflicts: ['a'] })).not.toContain('delete')
  })

  it('本地與遠端各有新 commit：先 fetch 再合併', () => {
    expect(askGitDivergedText({ projectPath, branch: 'dev', remote: 'origin', remoteBranch: 'dev' })).toBe(
      `In the project at ${projectPath}, the branch dev and origin/dev each have commits the other does not.
Fetch origin first, then merge origin/dev into dev.
Follow this project's merge rules. If there are conflicts, show them to me first and do not decide on your own.
Do not push yet.`,
    )
  })

  it('不指定要貼給哪一個工具', () => {
    const failure = { action: 'push' as const, reason: 'x', output: '' }
    const texts = [
      askClaudeText({ message: 'x', detail, projectPath }),
      askGitFailureText({ projectPath, branch: 'dev', failure }),
      askGitMergeText({ projectPath, branch: 'feat/x', target: 'dev', deleteBranch: true }),
      askGitBlockedText({ projectPath, branch: 'dev', operation: 'merge', conflicts: ['a'] }),
      askGitDivergedText({ projectPath, branch: 'dev', remote: 'origin', remoteBranch: 'dev' }),
      askGitMergeText({ projectPath, branch: 'feat/x', target: 'dev', deleteBranch: true, conflicts: ['a'] }),
    ]

    for (const text of texts)
      expect(text).not.toMatch(/claude/i)
    expect(texts[2]).toContain('Follow this project\'s merge rules.')
  })

  it('做到一半且衝突已解完仍要求先回報再動手', () => {
    const text = askGitBlockedText({ projectPath, branch: 'dev', operation: 'rebase', conflicts: [] })

    expect(text).toContain('All conflicts are resolved.')
    expect(text).toContain('Wait for my confirmation')
    expect(text).toContain('Do not push.')
  })
})
