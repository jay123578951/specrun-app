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

  const active = computed(() => statuses.value && activeAiTool(selected.value, statuses.value))

  let checkSeq = 0
  let selectSeq = 0

  async function check(): Promise<void> {
    if (!checking.value)
      await runCheck()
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
      return
    }
    if (result.kind === 'failed')
      loginFailures.value[id] = result.reason
    await runCheck()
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

  return { statuses, selected, checking, login, loginFailures, active, check, select, logIn, cancelLogin }
})
