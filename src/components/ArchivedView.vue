<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { useArchivedStore } from '../stores/archived'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import ListPane from './ListPane.vue'
import ListRow from './ListRow.vue'
import ListSkeleton from './ListSkeleton.vue'
import StateNotice from './StateNotice.vue'
import StatusIcon from './StatusIcon.vue'

/**
 * Archived 頁：已歸檔 change 的回顧清單。
 * 進頁載入、離頁清空都綁在這個元件的生命週期上，所以「切頁即關、進頁重載」不需要
 * 額外的 watcher（archive 目錄也不進 watcher 的監看範圍）。
 */

const archived = useArchivedStore()
const projects = useProjectsStore()
const settings = useSettingsStore()

onMounted(() => {
  void archived.enter()
})

onUnmounted(() => {
  archived.reset()
})

/** 與 ChangeList／SpecsView 同一套分層：無專案是「還沒開始」，排在所有錯誤分支之前 */
const noProject = computed(() => projects.loaded && !projects.hasProject)
const showSkeleton = computed(() => archived.firstLoadPending && !noProject.value)
const notOpenSpecProject = computed(() => archived.listError?.kind === 'not-openspec-project')
const loadFailed = computed(() => archived.listError?.kind === 'call-failed')
const isEmpty = computed(() => !archived.listError && archived.count === 0)
/** 載入中與錯誤時不報數字 */
const showCount = computed(() => !showSkeleton.value && !archived.listError)

function toggle(dir: string): void {
  // 點當前列＝收合，點其他列＝面板原地換內容（與 ChangeRow 同一套語意）
  if (archived.openDir === dir)
    archived.close()
  else
    void archived.open(dir)
}

/** 歸檔時沒做完是回顧時的異常訊號，講出數字比只給顏色可靠 */
function progressTitle(completed: number, total: number): string {
  return completed >= total
    ? `All ${total} tasks were complete when archived`
    : `${completed} of ${total} tasks were complete when archived`
}
</script>

<template>
  <ListPane title="Archived" :count="showCount ? archived.count : undefined" :busy="archived.busy" :narrow="archived.isOpen" @refresh="archived.refresh()">
    <StateNotice
      v-if="noProject"
      icon="i-lucide-folder-plus"
      title="No project yet"
      body="Add a folder that contains an openspec/ directory and its archived changes show up here."
    >
      <button type="button" class="btn" :disabled="projects.picking" @click="projects.startAdd()">
        <span class="i-lucide-plus h-4 w-4" aria-hidden="true" />
        Add project
      </button>
    </StateNotice>

    <ListSkeleton v-else-if="showSkeleton" />

    <StateNotice
      v-else-if="notOpenSpecProject"
      icon="i-lucide-folder-x"
      title="Not an OpenSpec project"
      body="specrun found no openspec/ directory at this path. The folder may have moved — switch to another project, or remove this one from the list."
      :detail="archived.targetPath"
    />

    <StateNotice
      v-else-if="archived.cliUnavailable"
      icon="i-lucide-unplug"
      tone="error"
      title="openspec CLI not available"
      body="specrun could not run the openspec command. Point it at the executable in settings, or install openspec if it is missing."
      :detail="archived.listError?.detail"
    >
      <button type="button" class="btn" @click="settings.open('connection')">
        <span class="i-lucide-settings h-4 w-4" aria-hidden="true" />
        Open settings
      </button>
    </StateNotice>

    <StateNotice
      v-else-if="archived.cliOutdated"
      icon="i-lucide-circle-arrow-up"
      tone="error"
      title="openspec CLI is too old"
      body="The Archived page needs openspec 1.14 or later. Upgrade openspec, or point specrun at a newer executable in settings."
      :detail="archived.listError?.detail"
    >
      <button type="button" class="btn" @click="settings.open('updates')">
        <span class="i-lucide-settings h-4 w-4" aria-hidden="true" />
        Open settings
      </button>
    </StateNotice>

    <StateNotice
      v-else-if="loadFailed"
      icon="i-lucide-file-warning"
      tone="error"
      title="Could not load archived changes"
      body="The openspec CLI call or its response could not be read, so this list may be missing. This is usually temporary."
      :detail="archived.listError?.detail"
    >
      <button type="button" class="btn" :disabled="archived.busy" @click="archived.refresh()">
        Try again
      </button>
    </StateNotice>

    <StateNotice
      v-else-if="isEmpty"
      icon="i-lucide-inbox"
      title="Nothing archived yet"
      body="Changes you archive with the openspec CLI move to openspec/changes/archive/ and show up here."
    />

    <!-- 順序為歸檔日期新→舊，資料層已排好（normalize-archived）；UI 不提供排序切換 -->
    <ListRow
      v-for="item in archived.items"
      :key="item.dir"
      :name="item.name"
      :current="archived.openDir === item.dir"
      @toggle="toggle(item.dir)"
    >
      <template #icon>
        <StatusIcon kind="archived" :completed="item.completedTasks" :total="item.totalTasks" />
      </template>

      <template v-if="item.totalTasks > 0" #number>
        <span class="text-text-2" :title="progressTitle(item.completedTasks, item.totalTasks)">
          {{ item.completedTasks }}/{{ item.totalTasks }}
        </span>
      </template>

      <!-- 目錄名前綴解析不到就整欄不出現，不編佔位日期 -->
      <template v-if="item.archivedAt" #time>
        <time :datetime="item.archivedAt">{{ item.archivedAt }}</time>
      </template>
    </ListRow>
  </ListPane>
</template>
