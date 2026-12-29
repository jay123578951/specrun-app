<script setup lang="ts">
import type { AiToolId, AiToolStatus } from '../api/ai-tools'
import { computed, ref, useId } from 'vue'
import { AI_TOOLS } from '../api/ai-tools'
import { useAiToolsStore } from '../stores/ai-tools'
import { useFocusFallback } from '../utils/focus-fallback'
import CopyNameButton from './CopyNameButton.vue'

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
      ? { hint: 'To install it, run this in your terminal:', text: tool.installCommand, copyLabel: `${tool.name} install command` }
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

const list = ref<HTMLElement | null>(null)
useFocusFallback(list, [() => aiTools.statuses, () => aiTools.login, () => Object.keys(aiTools.loginFailures).length])
</script>

<template>
  <div ref="list" role="radiogroup" aria-label="AI tool to use" class="outline-none" tabindex="-1">
    <div v-for="row in rows" :key="row.id" :data-testid="`ai-tool-${row.id}`">
      <div class="min-h-[42px] flex flex-wrap items-center gap-x-[12px]">
        <label class="min-h-[42px] w-[130px] flex shrink-0 items-center gap-[8px] text-ui-count text-text-2 has-[:enabled]:hover:text-text">
          <input
            class="kbd-focus h-[16px] w-[16px] accent-text-2 disabled:cursor-not-allowed"
            type="radio"
            :name="`ai-tool-${listId}`"
            :value="row.id"
            :checked="aiTools.active === row.id"
            :disabled="row.state !== 'logged-in' && aiTools.active !== row.id"
            :aria-describedby="`ai-tool-${row.id}-status-${listId}`"
            @change="aiTools.select(row.id)"
          >
          {{ row.name }}
        </label>

        <p :id="`ai-tool-${row.id}-status-${listId}`" class="text-ui-sm" :class="row.color" role="status">
          <span class="sr-only">{{ row.name }}: </span>{{ row.label }}<span v-if="row.login" class="sr-only">, waiting for the login to finish</span>
        </p>

        <div v-if="row.login || row.state === 'logged-out'" class="ml-auto flex shrink-0 gap-[8px]">
          <button
            type="button"
            class="btn text-text aria-disabled:cursor-not-allowed aria-disabled:opacity-55 aria-disabled:active:scale-100 aria-disabled:active:bg-control aria-disabled:hover:bg-control"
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
            class="btn text-text aria-disabled:cursor-not-allowed aria-disabled:opacity-55 aria-disabled:active:scale-100 aria-disabled:active:bg-control aria-disabled:hover:bg-control"
            :aria-label="`Cancel (${row.name})`"
            :aria-disabled="row.login.cancelling"
            @click="aiTools.cancelLogin()"
          >
            Cancel
          </button>
        </div>
      </div>

      <div class="pl-[24px] text-ui-sm">
        <div role="status">
          <div v-if="row.checkFailure || row.loginFailure" class="flex items-start gap-[8px] pb-[10px]">
            <span class="i-lucide-triangle-alert mt-[2px] h-[16px] w-[16px] shrink-0 text-error" aria-hidden="true" />
            <div class="min-w-0">
              <p v-if="row.checkFailure" class="text-pretty break-words text-text-3 font-mono">
                {{ row.checkFailure }}
              </p>
              <template v-if="row.loginFailure">
                <p class="text-text">
                  Login failed
                </p>
                <p class="mt-0.5 text-pretty break-words text-text-3 font-mono">
                  {{ row.loginFailure }}
                </p>
              </template>
            </div>
          </div>
        </div>

        <div v-if="row.command" class="pb-[10px]">
          <p class="text-text-2">
            {{ row.command.hint }}
          </p>
          <div class="min-h-[42px] flex items-center gap-[12px]">
            <code class="min-w-0 flex-1 select-text break-words text-text font-mono">{{ row.command.text }}</code>
            <CopyNameButton
              :key="row.command.text"
              :name="row.command.text"
              :label="row.command.copyLabel"
              class="h-[26px] w-[26px] before:-inset-[8px]"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
