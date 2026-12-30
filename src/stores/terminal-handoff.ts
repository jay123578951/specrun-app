import type { AskProject, Turn } from '../api/ask/types'
import type { TerminalId } from '../api/terminals'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { gateway } from '../api'
import { handoffText } from '../api/ask/handoff'
import { TERMINALS } from '../api/terminals'
import { useChangesStore } from './changes'
import { useProjectsStore } from './projects'

export interface AskedTurn {
  record: string
  turn: number
}

const TOAST_SOURCE = 'ask-handoff'

export const useTerminalHandoffStore = defineStore('terminal-handoff', () => {
  const terminals = ref<TerminalId[] | null>(null)
  const remembered = ref<TerminalId | null>(null)
  const opening = ref<AskedTurn | null>(null)

  let reads = 0
  let selections = 0
  let unsaved = false

  const terminal = computed<TerminalId>(() => {
    const id = remembered.value
    return id && terminals.value?.includes(id) ? id : 'terminal'
  })

  function folderOf(turn: Turn): AskProject | null {
    const { projects, currentProject } = useProjectsStore()
    const chosen = turn.scope === 'auto' ? [] : turn.scope
    const answered = turn.status === 'done' ? turn.answer.projects : []
    const lookedIn = turn.steps.flatMap(({ project }) => [...chosen, ...projects].find(each => each.name === project) ?? [])
    return answered[0] ?? lookedIn[0] ?? chosen[0] ?? currentProject ?? null
  }

  async function load(): Promise<void> {
    const mine = ++reads
    const selectionsBefore = selections
    let result: { terminals: TerminalId[], selected: TerminalId | null }
    try {
      result = await gateway.listTerminals()
    }
    catch {
      result = { terminals: ['terminal'], selected: remembered.value }
    }
    if (mine !== reads)
      return
    terminals.value = result.terminals
    if (selectionsBefore === selections && !unsaved)
      remembered.value = result.selected
  }

  async function select(id: TerminalId): Promise<void> {
    const mine = ++selections
    remembered.value = id
    const result = await gateway.selectTerminal(id).catch(() => ({ ok: false as const }))
    if (mine === selections)
      unsaved = !result.ok
  }

  async function open(asked: AskedTurn, turns: Turn[], project: string): Promise<void> {
    if (opening.value)
      return
    opening.value = asked
    const id = terminal.value
    const changes = useChangesStore()
    const fail = (reason: string) => {
      changes.resolveToasts(TOAST_SOURCE)
      changes.notify(reason, undefined, TOAST_SOURCE)
    }
    try {
      const selected = await gateway.getSelectedAiTool().catch(() => null)
      const result = await gateway.openInTerminal({ terminal: id, tool: selected ?? turns.at(-1)!.tool, project, text: handoffText(turns) })
      if (result.ok)
        changes.notifySuccess(`Opened in ${TERMINALS.find(each => each.id === id)!.name}`, TOAST_SOURCE)
      else
        fail(result.reason)
    }
    catch (error) {
      fail(error instanceof Error ? error.message : String(error))
    }
    finally {
      opening.value = null
    }
  }

  return { terminals, terminal, opening, folderOf, load, select, open }
})
