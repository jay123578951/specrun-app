<script setup lang="ts">
import type { RoadmapGroup, RoadmapSummary } from '../api'
import { computed, onMounted, onUnmounted } from 'vue'
import { stripInlineMarkup } from '../api/normalize-roadmap'
import { useProjectsStore } from '../stores/projects'
import { useRoadmapStore } from '../stores/roadmap'
import { splitInlineCode } from '../utils/inline-code'
import { useNow } from '../utils/now'
import { formatAbsoluteTime, formatRelativeTime } from '../utils/time'
import CopyNameButton from './CopyNameButton.vue'
import ListHeading from './ListHeading.vue'
import ListPane from './ListPane.vue'
import ListRow from './ListRow.vue'
import ListSkeleton from './ListSkeleton.vue'
import StateNotice from './StateNotice.vue'
import StatusIcon from './StatusIcon.vue'

/**
 * Roadmap 頁：規劃檔的分組清單。進頁載入、離頁清空都綁在這個元件的生命週期上，
 * 沿用 Archived／Specs 頁的既有形狀（design D6）。
 */

const roadmap = useRoadmapStore()
const projects = useProjectsStore()
const now = useNow()

onMounted(() => {
  void roadmap.enter()
})

onUnmounted(() => {
  roadmap.reset()
})

/** 與 Archived／Specs 同一套分層：無專案排在所有錯誤分支之前 */
const noProject = computed(() => projects.loaded && !projects.hasProject)
const showSkeleton = computed(() => roadmap.firstLoadPending && !noProject.value)
const notOpenSpecProject = computed(() => roadmap.listError?.kind === 'not-openspec-project')
const loadFailed = computed(() => roadmap.listError?.kind === 'call-failed')
/** 專案停用 roadmap：目錄不存在但 roadmap.off 存在；目錄存在時以目錄為準，不看這個分支（Requirement 空與錯誤狀態） */
const offOnly = computed(() => !roadmap.listError && !roadmap.dirExists && roadmap.offExists)
/** 沒有 roadmap：不含 offOnly 的另一種「數量為零」——沒有目錄也沒有 off，或目錄存在但沒有 .md 檔，兩者文案相同 */
const isEmpty = computed(() => !roadmap.listError && roadmap.count === 0 && !offOnly.value)

const GROUPS: { key: RoadmapGroup, label: string }[] = [
  { key: 'in-progress', label: 'In progress' },
  { key: 'available', label: 'Available' },
  { key: 'blocked', label: 'Blocked' },
  { key: 'other', label: 'Other' },
]

/** items 已是分組＋組內排序完成的最終順序（design D2），這裡只依固定組序切段落，不重排 */
const visibleGroups = computed(() => GROUPS
  .map(g => ({ ...g, items: roadmap.items.filter(item => item.group === g.key) }))
  .filter(g => g.items.length > 0))

function toggle(file: string): void {
  // 點當前列＝收合，點其他列＝面板原地換內容（與 ChangeRow／ArchivedView 同一套語意）
  if (roadmap.openFileName === file)
    roadmap.close()
  else
    roadmap.openFile(file)
}

/** 清單標題與複製內容共用同一份去反引號純文字（Requirement 規劃檔每一筆的內容） */
function plainTitle(item: RoadmapSummary): string {
  return stripInlineMarkup(item.title)
}

function secondLine(item: RoadmapSummary): string | null {
  if (item.group === 'in-progress' && item.next)
    return `Next: ${item.next}`
  if (item.group === 'blocked' && item.needs)
    return `Needs: ${item.needs}`
  return null
}
</script>

<template>
  <ListPane title="Roadmap" :busy="roadmap.busy" :narrow="roadmap.isOpen" @refresh="roadmap.load()">
    <StateNotice
      v-if="noProject"
      icon="i-lucide-folder-plus"
      title="No project yet"
      body="Add a folder that contains an openspec/ directory and its roadmap shows up here."
    >
      <button type="button" class="btn" :disabled="projects.picking" @click="projects.startAdd()">
        <span class="i-lucide-plus h-4 w-4" aria-hidden="true" />
        Add project
      </button>
    </StateNotice>

    <ListSkeleton v-else-if="showSkeleton" grouped />

    <StateNotice
      v-else-if="notOpenSpecProject"
      icon="i-lucide-folder-x"
      title="Not an OpenSpec project"
      body="specrun found no openspec/ directory at this path. The folder may have moved — switch to another project, or remove this one from the list."
      :detail="roadmap.targetPath"
    />

    <StateNotice
      v-else-if="loadFailed"
      icon="i-lucide-file-warning"
      tone="error"
      title="Could not load the roadmap"
      body="Reading openspec/roadmap/ did not complete, so this list may be missing. This is usually temporary."
      :detail="roadmap.listError?.detail"
    >
      <button type="button" class="btn" :disabled="roadmap.busy" @click="roadmap.load()">
        Try again
      </button>
    </StateNotice>

    <StateNotice
      v-else-if="offOnly"
      icon="i-lucide-route-off"
      title="Roadmap is turned off for this project"
      body="This project has openspec/roadmap.off, so planning notes are not kept here."
    />

    <StateNotice
      v-else-if="isEmpty"
      icon="i-lucide-inbox"
      title="No roadmap yet"
      body="Planning notes live in openspec/roadmap/. They show up here once the folder has files."
    />

    <!-- 其餘狀態分支成立時 roadmap.items 恆為空，visibleGroups 自然不產生內容，不必再疊一層條件 -->
    <div class="flex flex-col gap-[26px]">
      <section v-for="group in visibleGroups" :key="group.key">
        <ListHeading :label="group.label" :count="group.items.length" />

        <ListRow
          v-for="item in group.items"
          :key="item.file"
          :name="plainTitle(item)"
          :current="roadmap.openFileName === item.file"
          :summary="secondLine(item)"
          @toggle="toggle(item.file)"
        >
          <template #icon>
            <StatusIcon v-if="group.key === 'in-progress' && item.progress" :completed="item.progress.completed" :total="item.progress.total" />
            <StatusIcon v-else-if="group.key === 'blocked'" kind="blocked" />
          </template>

          <template v-if="item.title.includes('`')" #name>
            <template v-for="(seg, i) in splitInlineCode(item.title)" :key="i">
              <code v-if="seg.code" class="rounded bg-code-bg px-[0.3em] text-[0.85em] text-code-text font-mono">{{ seg.text }}</code>
              <template v-else>
                {{ seg.text }}
              </template>
            </template>
          </template>

          <template #actions>
            <CopyNameButton
              :name="plainTitle(item)"
              label="title"
              class="icon-btn-row"
            />
          </template>

          <template v-if="item.partOf" #tag>
            part of <template v-for="(seg, i) in splitInlineCode(item.partOf)" :key="i">
              <code v-if="seg.code" class="font-mono">{{ seg.text }}</code>
              <template v-else>
                {{ seg.text }}
              </template>
            </template>
          </template>

          <template v-if="group.key === 'in-progress' && item.progress" #number>
            <span class="text-text-2">{{ item.progress.completed }}/{{ item.progress.total }}</span>
          </template>

          <template v-if="item.updatedAt !== null" #time>
            <time
              :datetime="new Date(item.updatedAt).toISOString()"
              :title="formatAbsoluteTime(item.updatedAt)"
            >
              {{ formatRelativeTime(item.updatedAt, now) }}
            </time>
          </template>
        </ListRow>
      </section>
    </div>
  </ListPane>
</template>
