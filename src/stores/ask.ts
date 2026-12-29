import type { AiToolId } from '../api/ai-tools'
import type { FoundStep } from '../api/ask/events'
import type { AskProject, AskRecord, AskRecordActionResult, AskResult, AskScope, Turn } from '../api/ask/types'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { gateway } from '../api'
import { secondsSince } from '../utils/ask-turn'
import { useAiToolsStore } from './ai-tools'
import { useChangesStore } from './changes'
import { useProjectsStore } from './projects'

export type AskHistory
  = { kind: 'loading' }
    | { kind: 'ready' }
    | { kind: 'failed', reason: string }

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
  const draft = ref('')
  const chosenPaths = ref<string[]>([])
  const unseen = ref(new Set<string>())
  const onPage = ref(false)
  const starting = ref(new Set<string>())
  const lackingTool = ref(new Set<string>())

  const running = new Map<string, AbortController>()
  const writes = new Map<string, Promise<AskRecordActionResult>>()
  const removed = new Set<string>()

  const opened = computed(() => openId.value === null ? null : recordOf(openId.value))
  const scope = computed<AskScope>(() => {
    const chosen = listedProjects().filter(project => chosenPaths.value.includes(project.path))
    return chosen.length > 0 ? chosen : 'auto'
  })
  const sending = computed(() => starting.value.has(NEW_QUESTION))
  const sidebarStatus = computed<'running' | 'unseen' | null>(() => {
    if (records.value.some(record => record.turns[0].status === 'running'))
      return 'running'
    return unseen.value.size > 0 ? 'unseen' : null
  })
  const toolReady = computed(() => {
    const { active, statuses } = aiTools
    return active !== null && (!statuses || statuses[active].state === 'logged-in')
  })
  const listsTools = computed(() => lackingTool.value.has(openId.value ?? NEW_QUESTION) && !toolReady.value)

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
  }

  function open(id: string): void {
    if (recordOf(id))
      openId.value = id
  }

  function newQuestion(): void {
    openId.value = null
    chosenPaths.value = []
  }

  function chooseProjects(paths: string[]): void {
    chosenPaths.value = paths
  }

  async function submit(): Promise<void> {
    const question = draft.value
    const asked = scope.value
    if (!question.trim())
      return
    const tool = await findTool(NEW_QUESTION)
    if (!tool)
      return

    if (draft.value === question)
      draft.value = ''
    chosenPaths.value = []
    const id = crypto.randomUUID()
    void ask(id, { question, scope: asked, tool })
    openId.value ??= id
  }

  async function askAgain(id: string): Promise<void> {
    if (!canAskAgain(id))
      return
    const tool = await findTool(id)
    if (!tool || !canAskAgain(id))
      return

    const { question, scope: asked } = recordOf(id)!.turns[0]
    void ask(id, { question, scope: asked, tool })
  }

  function canAskAgain(id: string): boolean {
    const status = recordOf(id)?.turns[0].status
    return (status === 'failed' || status === 'stopped') && !removed.has(id)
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
    const record: AskRecord = { version: 1, id, turns: [{ ...asked, askedAt, steps: [], status: 'running' }] }
    records.value = [record, ...records.value.filter(each => each.id !== id)]
    unseen.value.delete(id)
    void save(id)

    const result = await askListed(id, asked, (step) => {
      if (isCurrent())
        recordOf(id)!.turns[0].steps.push({ ...step, at: secondsSince(askedAt) })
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

  async function askListed(id: string, { question, scope: asked, tool }: Asked, onStep: (step: FoundStep) => void, signal: AbortSignal): Promise<AskResult> {
    const listed = listedProjects()
    const paths = asked === 'auto' ? asked : asked.map(project => project.path).filter(path => listed.some(project => project.path === path))
    if (asked !== 'auto' && paths.length === 0)
      return { kind: 'failed', reason: notListed(asked), toolFailed: false }
    try {
      return await gateway.askQuestion({ id, tool, question, scope: paths }, onStep, signal)
    }
    catch (error) {
      return { kind: 'failed', reason: messageOf(error), toolFailed: false }
    }
  }

  async function checkLogin(id: string): Promise<void> {
    await aiTools.check()
    if (!toolReady.value && recordOf(id)?.turns[0].status === 'failed')
      lackingTool.value.add(id)
  }

  function end(id: string, ending: Ending): void {
    running.delete(id)
    const record = recordOf(id)!
    const { question, scope: asked, tool, askedAt, steps } = record.turns[0]
    record.turns = [{ question, scope: asked, tool, askedAt, steps, seconds: secondsSince(askedAt), ...ending }]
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

  watch([onPage, openId], () => {
    if (onPage.value && openId.value !== null)
      unseen.value.delete(openId.value)
  }, { flush: 'sync' })

  return { records, history, openId, opened, draft, scope, sending, starting, unseen, sidebarStatus, listsTools, load, enter, leave, open, newQuestion, chooseProjects, submit, askAgain, stop, remove }
})

function notListed(projects: AskProject[]): string {
  return `${projects.map(project => project.name).join(', ')} ${projects.length === 1 ? 'is' : 'are'} no longer in the project list.`
}

function saveToastOf(id: string): string {
  return `ask-save:${id}`
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
