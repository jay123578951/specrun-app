<script setup lang="ts">
import type { AiToolId, AiToolStatus } from '../api/ai-tools'
import { computed, ref, useId } from 'vue'
import { AI_TOOLS } from '../api/ai-tools'
import { useAiToolsStore } from '../stores/ai-tools'
import { useFocusFallback } from '../utils/focus-fallback'
import CommandHint from './CommandHint.vue'
import SettingsGroup from './SettingsGroup.vue'
import SettingsRow from './SettingsRow.vue'

defineProps<{ title?: string }>()

const aiTools = useAiToolsStore()
const listId = useId()

const STATUS = {
  'checking': { label: 'Checking…', color: 'text-text-3' },
  'logged-in': { label: 'Logged in', color: 'text-done' },
  'logged-out': { label: 'Not logged in', color: 'text-text-3' },
  'not-installed': { label: 'Not installed', color: 'text-text-3' },
  'unknown': { label: 'Couldn\'t check', color: 'text-error' },
} as const satisfies Record<AiToolStatus['state'] | 'checking', { label: string, color: string }>

const rows = computed(() => AI_TOOLS.map((tool) => {
  const status = aiTools.statuses?.[tool.id] ?? { state: 'checking' as const }
  const login = aiTools.login?.id === tool.id ? aiTools.login : null
  const loginFailure = aiTools.loginFailures[tool.id]
  return {
    ...tool,
    ...STATUS[status.state],
    state: status.state,
    checkFailure: status.state === 'unknown' ? status.reason : null,
    login,
    loginFailure,
    command: status.state === 'not-installed'
      ? { hint: `To install ${tool.product}, run this in your terminal:`, text: tool.installCommand, copyLabel: `${tool.product} install command` }
      : loginFailure
        ? { hint: 'You can also log in from your terminal:', text: tool.loginCommand, copyLabel: `${tool.name} login command` }
        : null,
  }
}))

function loginLabel(login: { cancelling: boolean } | null): string {
  if (!login)
    return 'Log in'
  return login.cancelling ? 'Cancelling…' : 'Waiting for browser…'
}

function logIn(id: AiToolId): void {
  if (!aiTools.login)
    void aiTools.logIn(id)
}

const root = ref<HTMLElement | null>(null)
const list = computed(() => root.value?.querySelector<HTMLElement>('[role="radiogroup"]') ?? null)
useFocusFallback(list, [() => aiTools.statuses, () => aiTools.login, () => Object.keys(aiTools.loginFailures).length])
</script>

<template>
  <div ref="root">
    <SettingsGroup :title="title" :box="{ 'role': 'radiogroup', 'aria-label': 'AI tool to use', 'tabindex': '-1', 'class': 'outline-none' }">
      <template #action>
        <slot name="action" />
      </template>

      <div v-for="row in rows" :key="row.id" :data-testid="`ai-tool-${row.id}`">
        <SettingsRow>
          <template #lead>
            <input
              :id="`ai-tool-${row.id}-${listId}`"
              class="kbd-focus m-0 h-[16px] w-[16px] shrink-0 accent-text-2 disabled:cursor-not-allowed disabled:opacity-35"
              type="radio"
              :name="`ai-tool-${listId}`"
              :value="row.id"
              :checked="aiTools.active === row.id"
              :disabled="row.state !== 'logged-in' && aiTools.active !== row.id"
              :aria-describedby="`ai-tool-${row.id}-status-${listId}`"
              @change="aiTools.select(row.id)"
            >
          </template>
          <template #label>
            <label class="block" :for="`ai-tool-${row.id}-${listId}`">{{ row.name }}</label>
          </template>
          <template #description>
            <span :id="`ai-tool-${row.id}-status-${listId}`" :class="row.color" role="status">
              <span class="sr-only">{{ row.name }}: </span>{{ row.label }}<span v-if="row.login" class="sr-only">, waiting for the login to finish</span>
            </span>
          </template>

          <div v-if="row.login || row.state === 'logged-out'" class="ml-auto flex shrink-0 flex-wrap justify-end btn-gap media-compact:max-w-[min(200px,100%)]">
            <button
              type="button"
              class="btn min-w-0 max-w-full media-compact:h-auto media-compact:min-h-[32px]"
              :aria-label="`${loginLabel(row.login)} (${row.name})`"
              :aria-disabled="aiTools.login !== null"
              :aria-busy="row.login !== null"
              @click="logIn(row.id)"
            >
              <span v-if="row.login" class="i-lucide-loader-circle h-[14px] w-[14px] animate-spin" aria-hidden="true" />
              {{ loginLabel(row.login) }}
            </button>
            <button
              v-if="row.login"
              type="button"
              class="btn shrink-0"
              :aria-label="`Cancel (${row.name})`"
              :aria-disabled="row.login.cancelling"
              @click="aiTools.cancelLogin()"
            >
              Cancel
            </button>
          </div>
        </SettingsRow>

        <div :class="{ 'settings-note pl-[28px]': row.checkFailure || row.loginFailure || row.command }">
          <div role="status">
            <p v-if="row.checkFailure" class="break-words">
              {{ row.checkFailure }}
            </p>
            <div v-if="row.loginFailure" class="flex items-start gap-[8px]" :class="{ 'mt-[4px]': row.checkFailure }">
              <span class="i-lucide-triangle-alert mt-[2px] h-[16px] w-[16px] shrink-0 text-error" aria-hidden="true" />
              <p class="min-w-0 break-words">
                <span class="text-text">Login failed.</span> {{ row.loginFailure }}
              </p>
            </div>
          </div>

          <CommandHint
            v-if="row.command"
            :class="{ 'mt-[4px]': row.checkFailure || row.loginFailure }"
            :hint="row.command.hint"
            :command="row.command.text"
            :copy-label="row.command.copyLabel"
          />
        </div>
      </div>
    </SettingsGroup>
  </div>
</template>
