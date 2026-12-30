import type { Answer, Source, Turn } from './types'
import { describe, expect, it } from 'vitest'
import { handoffText } from './handoff'

const DS = { path: '/work/ds', name: 'ds' }

const SOURCE: Source = {
  project: DS,
  path: 'openspec/specs/review/spec.md',
  name: 'review',
  notes: [{ text: '複審的條件', line: 12 }],
}

function done(question: string, answer: Partial<Answer> = {}): Turn {
  return {
    question,
    scope: 'auto',
    tool: 'claude',
    askedAt: 0,
    steps: [{ kind: 'read', project: 'ds', label: 'secret-step', at: 1 }],
    status: 'done',
    seconds: 3,
    answer: { projects: [DS], conclusion: `${question} 的結論`, body: '', sources: [SOURCE], ...answer },
  }
}

function stopped(question: string): Turn {
  return { question, scope: 'auto', tool: 'claude', askedAt: 0, steps: [], status: 'stopped', seconds: 1 }
}

describe('帶過去的內容', () => {
  it('依序是說明、問題、回答與來源', () => {
    const text = handoffText([done('誰要複審', { body: '只有新案。' })])
    expect(text).toBe([
      'Below is what I looked up in Specrun. An AI wrote the answers, so they may be wrong. Read the sources first and check them. Then ask me what I want to do next, and act only after you have confirmed what I mean. Do not change any file until I ask you to. Reply in the language I use.',
      '## My question\n誰要複審',
      '## Answer\n誰要複審 的結論\n\n只有新案。',
      '## Sources\n- /work/ds/openspec/specs/review/spec.md:12（複審的條件）',
    ].join('\n\n'))
  })

  it('特殊符號原樣保留', () => {
    const question = '-n "雙" \'單\' $(touch x) `id`\n第二行 $HOME'
    const text = handoffText([done(question, { conclusion: question })])
    expect(text).toContain(`## My question\n${question}\n\n## Answer\n${question}`)
    expect(text).not.toMatch(/^[-/]/)
  })
})

describe('帶過去前面的問答', () => {
  it('只帶到按下的那一次，不帶查詢過程', () => {
    const turns = [done('第一問'), done('第二問'), done('第三問'), done('第四問')]
    const text = handoffText(turns.slice(0, 3))
    expect(text).toContain([
      '## Earlier questions',
      '',
      '### 1. 第一問',
      '第一問 的結論',
      'Sources:',
      '- /work/ds/openspec/specs/review/spec.md:12（複審的條件）',
      '',
      '### 2. 第二問',
      '第二問 的結論',
    ].join('\n'))
    expect(text).toContain('## My question\n第三問')
    expect(text).not.toContain('第四問')
    expect(text).not.toContain('secret-step')
  })

  it('前面沒有回答成功的那一次寫明沒有回答', () => {
    const text = handoffText([done('第一問'), stopped('第二問'), done('第三問')])
    expect(text).toContain('### 2. 第二問\n(no answer)\n\n## My question')
  })

  it('第一次提問沒有前面的問答那一段', () => {
    expect(handoffText([done('第一問')])).not.toContain('Earlier questions')
  })

  it('要帶過去的那一次沒有回答成功時丟出錯誤', () => {
    expect(() => handoffText([stopped('第一問')])).toThrow('Only an answered question')
  })
})

describe('前面每一次的內容', () => {
  const sourceOf = (file: string): Source => ({ project: DS, path: file, name: file, notes: [{ text: file, line: 1 }] })

  it('每一次都帶自己的問題、回答與來源', () => {
    const turns = [
      done('第一問', { conclusion: '甲', sources: [sourceOf('a.md')] }),
      done('第二問', { conclusion: '乙', body: '## 細節', sources: [sourceOf('b.md')] }),
      done('第三問', { sources: [sourceOf('c.md')] }),
    ]
    expect(handoffText(turns)).toContain([
      '### 1. 第一問\n甲\nSources:\n- /work/ds/a.md:1（a.md）',
      '### 2. 第二問\n乙\n\n### 細節\nSources:\n- /work/ds/b.md:1（b.md）',
      '## My question\n第三問',
    ].join('\n\n'))
  })

  it.each([
    ['失敗', { status: 'failed', seconds: 1, reason: 'secret-reason' }],
    ['還在查', { status: 'running' }],
    ['停止', { status: 'stopped', seconds: null }],
  ] as const)('%s的那一次寫明沒有回答', (_, state) => {
    const unanswered: Turn = { question: '沒答到', scope: 'auto', tool: 'claude', askedAt: 0, steps: [], ...state }
    const text = handoffText([unanswered, done('下一問')])
    expect(text).toContain('## Earlier questions\n\n### 1. 沒答到\n(no answer)\n\n## My question\n下一問')
    expect(text).not.toContain('secret-reason')
  })
})

describe('請 AI 先問使用者想做什麼', () => {
  it('先核對來源，再問接下來想做什麼，確認後才動手', () => {
    const [intro] = handoffText([done('誰要複審')]).split('\n\n')
    expect(intro).toMatch(/may be wrong\. Read the sources first and check them\. Then ask me what I want to do next, and act only after you have confirmed what I mean\./)
    expect(intro).toContain('Do not change any file until I ask you to. Reply in the language I use.')
  })
})

describe('回答的格式', () => {
  it('沒有照格式的回答整段當作回答，沒有來源那一段', () => {
    const text = handoffText([done('誰要複審', { conclusion: '', body: '就是一段話', sources: [] })])
    expect(text.endsWith('## Answer\n就是一段話')).toBe(true)
  })

  it('沒有行號、行號範圍、一個檔案有好幾條說明', () => {
    const sources: Source[] = [
      { project: DS, path: 'a.md', name: 'a.md', notes: [] },
      { project: DS, path: 'b.md', name: 'b.md', notes: [{ text: '整個檔案' }] },
      { project: { path: '/work/ui', name: 'ui' }, path: 'src/c.ts', name: 'c.ts', notes: [{ text: '範圍', line: 3, endLine: 9 }, { text: '', line: 20 }] },
    ]
    const text = handoffText([done('來源', { sources })])
    expect(text.split('## Sources\n')[1]).toBe([
      '- /work/ds/a.md',
      '- /work/ds/b.md（整個檔案）',
      '- /work/ui/src/c.ts:3-9（範圍）',
      '- /work/ui/src/c.ts:20',
    ].join('\n'))
  })

  it('回答裡的 `##` 降一級，程式碼區塊裡的 `#` 不動', () => {
    const body = '## 流程\n\n```sh\n## 註解\n# 另一個\n```\n\n> ## 引用\n\n### 細節'
    const text = handoffText([done('標題', { conclusion: '', body })])
    expect(text).toContain('## Answer\n### 流程\n\n```sh\n## 註解\n# 另一個\n```\n\n> ### 引用\n\n#### 細節\n\n## Sources')
  })

  const answered = (body: string) =>
    handoffText([done('標題', { conclusion: '', body, sources: [] })]).split('## Answer\n')[1]

  it('第六級標題沒有更低一級，原樣保留', () => {
    expect(answered('###### 最小\n\n##### 次小')).toBe('###### 最小\n\n###### 次小')
  })

  it('底線寫的二級標題降一級，引用裡的也是', () => {
    expect(answered('流程\n---\n\n內文\n\n> 引用\n> ---\n> 引文'))
      .toBe('### 流程\n\n內文\n\n> ### 引用\n> 引文')
  })

  it('底線寫的二級標題有兩行時併成一行', () => {
    expect(answered('第一行\n第二行\n---\n內文')).toBe('### 第一行 第二行\n內文')
  })

  it.each([
    ['底線寫的一級標題', '總覽\n===\n\n內文'],
    ['單獨的分隔線', '上段\n\n---\n\n下段'],
  ])('%s不動', (_, body) => {
    expect(answered(body)).toBe(body)
  })

  it('圖保留 Mermaid 原文', () => {
    const body = '```mermaid\nflowchart TD\n  A["申請"] --> B["複審"]\n```'
    expect(handoffText([done('圖', { body })])).toContain(body)
  })
})
