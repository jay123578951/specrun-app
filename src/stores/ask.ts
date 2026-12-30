import type { AiToolId } from '../api/ai-tools'
import type { FoundStep } from '../api/ask/events'
import type { AskProject, AskRecord, AskRecordActionResult, AskResult, AskScope, AskSourceResult, EarlierTurn, Source, SourceNote, Turn } from '../api/ask/types'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { gateway } from '../api'
import { lastTurn } from '../api/ask/records'
import { projectNamesOf, secondsSince } from '../utils/ask-turn'
import { useAiToolsStore } from './ai-tools'
import { useChangesStore } from './changes'
import { useProjectIntrosStore } from './project-intros'
import { useProjectsStore } from './projects'

export type AskHistory
  = { kind: 'loading' }
    | { kind: 'ready' }
    | { kind: 'failed', reason: string }

export type AskSourceContent
  = { kind: 'loading' }
    | ({ kind: 'shown' } & Omit<Extract<AskSourceResult, { ok: true }>, 'ok'>)
    | { kind: 'failed', reason: string }

export interface AskSourceView {
  source: Source
  note: SourceNote | undefined
  answeredAt: number
  tab: 'answer' | 'source'
  content: AskSourceContent
}

type Asked = Pick<Turn, 'question' | 'scope' | 'tool'>

type Ending = { status: 'done', answer: Extract<AskResult, { kind: 'answered' }>['answer'] }
  | { status: 'failed', reason: string }
  | { status: 'stopped' }

const NEW_QUESTION = 'new'

export const useAskStore = defineStore('ask', () => {
  const aiTools = useAiToolsStore()

  const records = ref<AskRecord[]>([])
  const history = ref<AskHistory>({ kind: 'loading' })
  const openId = ref<string | null>(null)
  const drafts = ref(new Map<string, string>())
  const chosenPaths = ref(new Map<string, string[]>())
  const unseen = ref(new Set<string>())
  const onPage = ref(false)
  const starting = ref(new Set<string>())
  const lackingTool = ref(new Set<string>())
  const composerHeight = ref(0)
  const viewed = ref<AskSourceView | null>(null)

  const running = new Map<string, AbortController>()
  const writes = new Map<string, Promise<AskRecordActionResult>>()
  const removed = new Set<string>()
  let reads = 0

  const opened = computed(() => openId.value === null ? null : recordOf(openId.value))
  const openKey = computed(() => openId.value ?? NEW_QUESTION)
  const draft = computed({
    get: () => drafts.value.get(openKey.value) ?? '',
    set: text => drafts.value.set(openKey.value, text),
  })
  const scope = computed<AskScope>(() => {
    const paths = chosenPaths.value.get(openKey.value) ?? []
    const chosen = listedProjects().filter(project => paths.includes(project.path))
    return chosen.length > 0 ? chosen : 'auto'
  })
  const sending = computed(() => starting.value.has(openKey.value))
  const sidebarStatus = computed<'running' | 'unseen' | null>(() => {
    if (records.value.some(record => lastTurn(record).status === 'running'))
      return 'running'
    return unseen.value.size > 0 ? 'unseen' : null
  })
  const listsTools = computed(() => lackingTool.value.has(openKey.value) && !aiTools.ready)

  function recordOf(id: string): AskRecord | null {
    return records.value.find(record => record.id === id) ?? null
  }

  function listedProjects(): AskProject[] {
    return useProjectsStore().projects.map(({ path, name }) => ({ path, name }))
  }

  async function load(): Promise<void> {
    if (history.value.kind === 'ready')
      return
    history.value = { kind: 'loading' }
    const result = await gateway.listAskRecords()
    if (!result.ok) {
      history.value = { kind: 'failed', reason: result.message }
      return
    }
    records.value = [...records.value, ...result.records.filter(({ id }) => !recordOf(id) && !removed.has(id))]
    history.value = { kind: 'ready' }
  }

  function enter(): void {
    onPage.value = true
  }

  function leave(): void {
    onPage.value = false
    closeSource()
  }

  function open(id: string): void {
    if (recordOf(id))
      openId.value = id
  }

  function newQuestion(): void {
    openId.value = null
    chosenPaths.value.delete(NEW_QUESTION)
  }

  function chooseProjects(paths: string[]): void {
    chosenPaths.value.set(openKey.value, paths)
  }

  async function openSource(source: Source, note: SourceNote | undefined, answeredAt: number): Promise<void> {
    const read = ++reads
    viewed.value = { source, note, answeredAt, tab: 'source', content: { kind: 'loading' } }
    const result = await gateway.readAskSource(source.project.path, source.path)
      .catch(error => ({ ok: false as const, reason: messageOf(error) }))
    if (read !== reads)
      return
    if (result.ok) {
      const { ok, ...file } = result
      viewed.value!.content = { kind: 'shown', ...file }
    }
    else {
      viewed.value!.content = { kind: 'failed', reason: result.reason }
    }
  }

  function showTab(tab: AskSourceView['tab']): void {
    if (viewed.value)
      viewed.value.tab = tab
  }

  function closeSource(): void {
    reads++
    viewed.value = null
  }

  async function submit(): Promise<void> {
    const key = openKey.value
    const question = draft.value
    const asked = scope.value
    if (!question.trim() || running.has(key) || removed.has(key))
      return
    const tool = await findTool(key)
    if (!tool || removed.has(key))
      return

    if (drafts.value.get(key) === question)
      drafts.value.delete(key)
    chosenPaths.value.delete(key)
    const id = key === NEW_QUESTION ? crypto.randomUUID() : key
    void ask(id, { question, scope: asked, tool })
    fillIntros(asked, tool, question)
    if (key === NEW_QUESTION)
      openId.value ??= id
  }

  function fillIntros(asked: AskScope, tool: AiToolId, question: string): void {
    const paths = (asked === 'auto' ? listedProjects() : asked).map(project => project.path)
    void useProjectIntrosStore().fill(paths, tool, question).catch(() => {})
  }

  async function findTool(key: string): Promise<AiToolId | null> {
    if (starting.value.has(key))
      return null
    starting.value.add(key)
    try {
      const tool = await aiTools.resolveActive()
      if (tool)
        lackingTool.value.delete(key)
      else
        lackingTool.value.add(key)
      return tool
    }
    finally {
      starting.value.delete(key)
    }
  }

  async function ask(id: string, asked: Asked): Promise<void> {
    const controller = new AbortController()
    const isCurrent = () => running.get(id) === controller
    running.set(id, controller)
    const askedAt = Date.now()
    const previous = recordOf(id)?.turns
    const earlier = earlierTurnsOf(previous ?? [])
    const turn: Turn = { ...asked, askedAt, steps: [], status: 'running' }
    const record: AskRecord = { version: 1, id, turns: previous ? [...previous, turn] : [turn] }
    records.value = [record, ...records.value.filter(each => each.id !== id)]
    unseen.value.delete(id)
    void save(id)

    const result = await askListed(id, asked, earlier, (step) => {
      if (isCurrent())
        lastTurn(recordOf(id)!).steps.push({ ...step, at: secondsSince(askedAt) })
    }, controller.signal)
    if (!isCurrent())
      return

    if (result.kind === 'cancelled') {
      end(id, { status: 'stopped' })
      return
    }
    if (!onPage.value || openId.value !== id)
      unseen.value.add(id)
    end(id, result.kind === 'answered' ? { status: 'done', answer: result.answer } : { status: 'failed', reason: result.reason })
    if (result.kind === 'failed' && result.toolFailed)
      await checkLogin(id)
  }

  async function askListed(id: string, { question, scope: asked, tool }: Asked, earlier: EarlierTurn[], onStep: (step: FoundStep) => void, signal: AbortSignal): Promise<AskResult> {
    const listed = listedProjects()
    const paths = asked === 'auto' ? asked : asked.map(project => project.path).filter(path => listed.some(project => project.path === path))
    if (asked !== 'auto' && paths.length === 0)
      return { kind: 'failed', reason: notListed(asked), toolFailed: false }
    try {
      return await gateway.askQuestion({ id, tool, question, scope: paths, earlier }, onStep, signal)
    }
    catch (error) {
      return { kind: 'failed', reason: messageOf(error), toolFailed: false }
    }
  }

  async function checkLogin(id: string): Promise<void> {
    await aiTools.check()
    const record = recordOf(id)
    if (!aiTools.ready && record && lastTurn(record).status === 'failed')
      lackingTool.value.add(id)
  }

  function end(id: string, ending: Ending): void {
    running.delete(id)
    const record = recordOf(id)!
    const { question, scope: asked, tool, askedAt, steps } = lastTurn(record)
    record.turns[record.turns.length - 1] = { question, scope: asked, tool, askedAt, steps, seconds: secondsSince(askedAt), ...ending }
    void save(id)
  }

  function stop(id: string): void {
    const controller = running.get(id)
    if (!controller)
      return
    controller.abort()
    end(id, { status: 'stopped' })
  }

  async function remove(id: string): Promise<void> {
    if (!recordOf(id) || removed.has(id))
      return
    removed.add(id)
    stop(id)
    const result = await afterEarlierWrites(id, () => gateway.deleteAskRecord(id))
    if (!result.ok) {
      removed.delete(id)
      useChangesStore().notify(result.message)
      return
    }
    records.value = records.value.filter(record => record.id !== id)
    unseen.value.delete(id)
    lackingTool.value.delete(id)
    drafts.value.delete(id)
    chosenPaths.value.delete(id)
    if (openId.value === id)
      openId.value = null
    useChangesStore().resolveToasts(saveToastOf(id))
  }

  async function save(id: string): Promise<void> {
    const result = await afterEarlierWrites(id, () => gateway.saveAskRecord(recordOf(id)!))
    if (result.ok)
      useChangesStore().resolveToasts(saveToastOf(id))
    else if (!removed.has(id))
      useChangesStore().notify('This question will not be kept after you reopen Specrun.', result.message, saveToastOf(id))
  }

  function afterEarlierWrites(id: string, write: () => Promise<AskRecordActionResult>): Promise<AskRecordActionResult> {
    const next = (writes.get(id) ?? Promise.resolve())
      .then(write)
      .catch(error => ({ ok: false as const, message: messageOf(error) }))
    writes.set(id, next)
    return next
  }

  watch(openId, closeSource, { flush: 'sync' })

  watch([onPage, openId], () => {
    if (onPage.value && openId.value !== null)
      unseen.value.delete(openId.value)
  }, { flush: 'sync' })

  return { records, history, openId, opened, draft, scope, sending, unseen, sidebarStatus, listsTools, composerHeight, source: viewed, load, enter, leave, open, newQuestion, chooseProjects, openSource, showTab, closeSource, submit, stop, remove }
})

function earlierTurnsOf(turns: Turn[]): EarlierTurn[] {
  return turns.map(turn => ({
    question: turn.question,
    scope: turn.scope === 'auto' ? turn.scope : turn.scope.map(project => project.name),
    projects: projectNamesOf({ ...turn, scope: 'auto' }),
    answer: turn.status === 'done' ? [turn.answer.conclusion, turn.answer.body].filter(Boolean).join('\n\n') : null,
  }))
}

function notListed(projects: AskProject[]): string {
  return `${projects.map(project => project.name).join(', ')} ${projects.length === 1 ? 'is' : 'are'} no longer in the project list.`
}

function saveToastOf(id: string): string {
  return `ask-save:${id}`
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
