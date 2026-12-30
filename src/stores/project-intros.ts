import type { AiToolId } from '../api/ai-tools'
import type { AskRecordActionResult, ProjectIntro, ProjectIntroRequest, ProjectIntroResult } from '../api/ask/types'
import { defineStore } from 'pinia'
import { computed, ref, shallowReactive, watch } from 'vue'
import { gateway } from '../api'
import { useAiToolsStore } from './ai-tools'
import { useAskStore } from './ask'
import { useProjectsStore } from './projects'

export type ProjectIntrosRead
  = { kind: 'loading' }
    | { kind: 'ready' }
    | { kind: 'failed', reason: string }

const WRITING_AT_ONCE = 3

export const useProjectIntrosStore = defineStore('project-intros', () => {
  const aiTools = useAiToolsStore()

  const intros = ref<ProjectIntro[]>([])
  const read = ref<ProjectIntrosRead>({ kind: 'loading' })
  const waiting = ref<ProjectIntroRequest[]>([])
  const writing = shallowReactive(new Map<string, AbortController>())
  const failures = ref(new Map<string, string>())
  const lackingTool = ref(false)
  const refusals = ref(0)

  const findingTool = new Set<string>()
  const saving = new Map<string, { text: string, done: Promise<AskRecordActionResult> }>()
  let changes = 0

  const listsTools = computed(() => lackingTool.value && !aiTools.ready)

  function introOf(path: string): ProjectIntro | null {
    return intros.value.find(intro => intro.path === path) ?? null
  }

  function statusOf(path: string): 'waiting' | 'writing' | null {
    if (writing.has(path))
      return 'writing'
    return waiting.value.some(job => job.path === path) ? 'waiting' : null
  }

  function failureOf(path: string): string | null {
    return failures.value.get(path) ?? null
  }

  function isListed(path: string): boolean {
    return useProjectsStore().projects.some(project => project.path === path)
  }

  async function load(): Promise<boolean> {
    if (read.value.kind !== 'ready')
      read.value = { kind: 'loading' }
    let seen: number
    let result
    do {
      seen = changes
      result = await gateway.listProjectIntros()
    } while (seen !== changes)

    if (!result.ok) {
      intros.value = []
      waiting.value = []
      read.value = { kind: 'failed', reason: result.message }
      return false
    }
    intros.value = result.intros
    read.value = { kind: 'ready' }
    return true
  }

  async function fill(paths: string[], tool: AiToolId, question: string): Promise<void> {
    if (!await load())
      return
    for (const path of paths) {
      if (isListed(path) && !introOf(path) && !statusOf(path))
        waiting.value.push({ path, tool, sample: question, replace: false })
    }
    next()
  }

  async function rewrite(path: string): Promise<void> {
    if (statusOf(path) || findingTool.has(path))
      return
    const state = aiTools.active && aiTools.statuses?.[aiTools.active].state
    if (listsTools.value && (state === 'logged-out' || state === 'not-installed')) {
      refusals.value++
      return
    }
    findingTool.add(path)
    const tool = await aiTools.resolveActive().catch((error) => {
      findingTool.delete(path)
      throw error
    })
    if (!findingTool.delete(path))
      return
    lackingTool.value = !tool
    if (!tool)
      refusals.value++
    if (!tool || !isListed(path) || statusOf(path))
      return
    waiting.value.unshift({ path, tool, sample: introOf(path)?.text ?? latestQuestion(), replace: true })
    next()
  }

  function latestQuestion(): string | null {
    const turns = useAskStore().records.flatMap(record => record.turns)
    return turns.sort((a, b) => b.askedAt - a.askedAt)[0]?.question ?? null
  }

  function next(): void {
    while (writing.size < WRITING_AT_ONCE) {
      const job = waiting.value.find(each => each.replace)
        ?? useProjectsStore().projects.flatMap(project => waiting.value.find(each => each.path === project.path) ?? [])[0]
      if (!job)
        return
      waiting.value = waiting.value.filter(each => each.path !== job.path)
      void write(job)
    }
  }

  async function write(job: ProjectIntroRequest): Promise<void> {
    const { path } = job
    const controller = new AbortController()
    writing.set(path, controller)
    failures.value.delete(path)
    const result = await askForIntro({ ...job }, controller.signal)
    if (writing.get(path) !== controller)
      return
    writing.delete(path)
    if (result.kind === 'written')
      adopt(path, result.intro)
    else if (result.kind === 'failed')
      failures.value.set(path, result.reason)
    next()
    if (result.kind === 'failed' && result.toolFailed && job.replace)
      await checkLogin()
  }

  async function askForIntro(request: ProjectIntroRequest, signal: AbortSignal): Promise<ProjectIntroResult> {
    try {
      return await gateway.writeProjectIntro(request, signal)
    }
    catch (error) {
      return { kind: 'failed', reason: messageOf(error), toolFailed: false }
    }
  }

  async function checkLogin(): Promise<void> {
    await aiTools.check()
    if (!aiTools.ready)
      lackingTool.value = true
  }

  function hideTools(): void {
    lackingTool.value = false
  }

  function save(path: string, text: string): Promise<AskRecordActionResult | null> {
    const kept = text.trim() ? text : ''
    const pending = saving.get(path)
    if (kept === (pending?.text ?? introOf(path)?.text ?? ''))
      return pending?.done ?? Promise.resolve(null)
    const done: Promise<AskRecordActionResult> = persist(path, kept).finally(() => {
      if (saving.get(path)?.done === done)
        saving.delete(path)
    })
    saving.set(path, { text: kept, done })
    return done
  }

  async function persist(path: string, text: string): Promise<AskRecordActionResult> {
    const result = await gateway.saveProjectIntro(path, text)
      .catch(error => ({ ok: false as const, message: messageOf(error) }))
    if (!result.ok)
      return result
    adopt(path, text ? { path, text, by: 'user' } : undefined)
    if (text) {
      failures.value.delete(path)
      drop(path)
      next()
    }
    return result
  }

  function adopt(path: string, intro: ProjectIntro | undefined): void {
    changes++
    const others = intros.value.filter(each => each.path !== path)
    intros.value = intro ? [...others, intro] : others
  }

  function drop(path: string): void {
    findingTool.delete(path)
    waiting.value = waiting.value.filter(job => job.path !== path)
    writing.get(path)?.abort()
    writing.delete(path)
  }

  watch(() => useProjectsStore().projects, () => {
    const queued = [...waiting.value.map(job => job.path), ...writing.keys()]
    queued.filter(path => !isListed(path)).forEach(drop)
    next()
  }, { flush: 'sync' })

  return { read, listsTools, refusals, introOf, statusOf, failureOf, load, fill, rewrite, hideTools, save }
})

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
