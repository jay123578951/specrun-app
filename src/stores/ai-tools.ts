import type { AiToolId, AiToolStatuses } from '../api/ai-tools'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { gateway } from '../api'
import { activeAiTool, AI_TOOLS } from '../api/ai-tools'
import { useChangesStore } from './changes'

export const useAiToolsStore = defineStore('ai-tools', () => {
  const statuses = ref<AiToolStatuses | null>(null)
  const selected = ref<AiToolId | null>(null)
  const checking = ref(false)
  const login = ref<{ id: AiToolId, cancelling: boolean } | null>(null)
  const loginFailures = ref<Partial<Record<AiToolId, string>>>({})

  const completedLogins = ref(0)

  const active = computed(() => selected.value ?? (statuses.value && activeAiTool(null, statuses.value)))

  const ready = computed(() => active.value !== null && (!statuses.value || statuses.value[active.value].state === 'logged-in'))

  let checkSeq = 0
  let selectSeq = 0
  let checked: Promise<void> = Promise.resolve()

  function check(): Promise<void> {
    if (!checking.value)
      checked = runCheck()
    return checked
  }

  async function resolveActive(): Promise<AiToolId | null> {
    const selectedBefore = selectSeq
    const saved = await gateway.getSelectedAiTool()
    if (saved && selectedBefore === selectSeq)
      selected.value = saved
    if (!selected.value)
      await check()
    return active.value
  }

  async function runCheck(): Promise<void> {
    const mine = ++checkSeq
    const selectedBefore = selectSeq
    checking.value = true
    const result = await gateway.checkAiTools()
    if (mine !== checkSeq)
      return

    checking.value = false
    if (!result.ok) {
      const status = { state: 'unknown', reason: result.message } as const
      statuses.value = Object.fromEntries(AI_TOOLS.map(({ id }) => [id, status])) as AiToolStatuses
      return
    }
    adopt(result.statuses)
    if (selectedBefore === selectSeq)
      selected.value = result.selected
  }

  function adopt(next: AiToolStatuses): void {
    statuses.value = next
    for (const { id } of AI_TOOLS) {
      if (next[id].state === 'logged-in')
        delete loginFailures.value[id]
    }
  }

  async function select(id: AiToolId): Promise<void> {
    const mine = ++selectSeq
    const previous = selected.value
    selected.value = id
    const result = await gateway.selectAiTool(id)
    if (result.ok || mine !== selectSeq)
      return
    selected.value = previous
    useChangesStore().notify(result.message)
  }

  async function logIn(id: AiToolId): Promise<void> {
    if (login.value)
      return

    delete loginFailures.value[id]
    login.value = { id, cancelling: false }
    const result = await gateway.loginAiTool(id)
    login.value = null

    if (result.kind === 'logged-in') {
      checkSeq++
      selectSeq++
      checking.value = false
      selected.value = id
      adopt(result.statuses)
      completedLogins.value++
      return
    }
    if (result.kind === 'failed')
      loginFailures.value[id] = result.reason
    checked = runCheck()
    await checked
  }

  async function cancelLogin(): Promise<void> {
    const current = login.value
    if (!current || current.cancelling)
      return
    current.cancelling = true
    try {
      await gateway.cancelAiToolLogin()
    }
    catch (error) {
      useChangesStore().notify(`Could not cancel the login: ${error instanceof Error ? error.message : String(error)}`)
    }
    finally {
      current.cancelling = false
    }
  }

  return { statuses, selected, checking, login, loginFailures, completedLogins, active, ready, check, resolveActive, select, logIn, cancelLogin }
})
