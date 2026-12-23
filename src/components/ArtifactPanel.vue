<script setup lang="ts">
import { computed } from 'vue'
import { useChangesStore } from '../stores/changes'
import { useDetailStore } from '../stores/detail'
import { formatCreatedAt, formatCreatedAtFull } from '../utils/time'
import ArtifactSkeleton from './ArtifactSkeleton.vue'
import ArtifactTabs from './ArtifactTabs.vue'
import DetailPane from './DetailPane.vue'
import MarkdownView from './MarkdownView.vue'
import StateNotice from './StateNotice.vue'
import StatusIcon from './StatusIcon.vue'

const changes = useChangesStore()
const detail = useDetailStore()

/**
 * 任務進度與建立時刻：據目前開啟的 change 名稱回查清單，不打詳情端點。
 * 查的是原始清單（`changes.changes`／`changes.parked`）而非套過樂觀搬移層的 visible 版本
 * ——與「檢視中 change 消失自動關閉」（App.vue 的 syncWithChanges）用的是同一份基準，
 * 保持「面板開著就查得到」這條不變式的來源一致。取不到就是 null，狀態列不渲染這兩項。
 */
const summary = computed(() => {
  const list = detail.isParked ? changes.parked : changes.changes
  return list.find(item => item.name === detail.changeName) ?? null
})

/**
 * 勾選只在單檔 tasks tab 開放：其他 artifact、多檔 tasks（非預設 schema）
 * 與 custom schema 的任何 tab 一律維持唯讀。parked change 整份唯讀——渲染端把
 * checkbox 交回 markdown-it 的 disabled 預設（視覺與行為一次到位）。
 */
const interactiveTasks = computed(() =>
  !detail.isParked && detail.currentArtifact?.id === 'tasks' && detail.currentArtifact.files.length === 1,
)

/**
 * 批次入口的可用性：無未勾行就沒有可寫的目標；有任何寫入在飛時也停用——
 * 那時快取已是樂觀翻轉後的內容，批次算出的 expectedText 與磁碟必然不符、整批會被判衝突。
 * 停用不隱藏：勾完最後一項時該列不會突然少一塊。
 */
const tasksWriting = computed(() => detail.pendingTaskLines.length > 0)
const checkAllDisabled = computed(() => !detail.hasUncheckedTasks || tasksWriting.value)

/** 停用時說明「為什麼點不動」——灰掉的按鈕不自己解釋，就只剩猜 */
const checkAllTitle = computed(() => {
  if (tasksWriting.value)
    return 'Waiting for the current task update'
  return detail.hasUncheckedTasks
    ? 'Mark every remaining task as done'
    : 'Every task is already checked'
})
</script>

<template>
  <DetailPane
    collapse-label="detail"
    :identity-key="`${detail.isParked}/${detail.changeName}`"
    :content-key="detail.currentTab ?? ''"
    :name="detail.changeName ?? ''"
    copy-label="change name"
    :stale="detail.staleWarning"
    @collapse="detail.close()"
  >
    <template v-if="detail.artifacts.length" #tabs>
      <ArtifactTabs
        :items="detail.artifacts"
        :current="detail.currentTab"
        id-prefix=""
        @select="detail.selectTab($event)"
      />
    </template>

    <template v-if="interactiveTasks" #batch>
      <button
        type="button"
        class="btn-sm h-[32px]"
        :disabled="checkAllDisabled"
        :aria-busy="tasksWriting"
        :title="checkAllTitle"
        @click="detail.checkAllTasks()"
      >
        <span class="i-lucide-list-checks h-4 w-4" aria-hidden="true" />
        Check all
      </button>
    </template>

    <template #status>
      <span v-if="summary" class="flex items-center gap-[8px] text-text-2">
        <StatusIcon
          class="h-[16px] w-[16px]"
          :kind="detail.isParked ? 'parked' : 'active'"
          :completed="summary.completedTasks"
          :total="summary.totalTasks"
        />
        {{ summary.totalTasks > 0 ? `${summary.completedTasks} of ${summary.totalTasks} tasks done` : 'No tasks' }}
      </span>
      <time
        v-if="summary && summary.createdAt !== null"
        :datetime="new Date(summary.createdAt).toISOString()"
        :title="formatCreatedAtFull(summary.createdAt)"
      >
        Created {{ formatCreatedAt(summary.createdAt) }}
      </time>
      <span v-if="detail.isParked" class="text-text-2">Parked, read-only</span>
    </template>

    <ArtifactSkeleton v-if="detail.loading" />

    <StateNotice
      v-else-if="detail.error"
      icon="i-lucide-file-warning"
      tone="error"
      title="Could not load this change"
      body="Reading this change did not complete. It may have been archived or removed while open."
      :detail="detail.error.detail"
    >
      <button type="button" class="btn" @click="detail.load()">
        Try again
      </button>
    </StateNotice>

    <!-- 缺件不灰化、不當錯誤：文案與上面的失敗提示刻意分開 -->
    <StateNotice
      v-else-if="detail.currentArtifact?.missing"
      icon="i-lucide-file-plus-2"
      title="Not created yet"
      :body="`This change has no ${detail.currentArtifact.id} file yet. It shows up here once the openspec CLI writes it.`"
    />

    <div
      v-else-if="detail.currentArtifact"
      :id="`panel-${detail.currentArtifact.id}`"
      role="tabpanel"
      :aria-labelledby="`tab-${detail.currentArtifact.id}`"
      tabindex="0"
      class="kbd-focus"
    >
      <!-- 多檔 artifact（specs）串成一頁往下捲，各檔前掛檔名標頭 -->
      <article
        v-for="(file, index) in detail.currentArtifact.files"
        :key="file.path"
        :class="index > 0 ? 'mt-[40px] border-t border-line pt-[24px]' : ''"
      >
        <h3
          v-if="detail.currentArtifact.id === 'specs' || detail.currentArtifact.files.length > 1"
          class="mb-[34px] truncate text-ui-sm text-text-3 leading-[17px] font-mono"
          :title="file.path"
        >
          {{ file.path }}
        </h3>
        <MarkdownView
          :source="file.content"
          :item-name="detail.changeName ?? undefined"
          :interactive="interactiveTasks"
          :pending-lines="detail.pendingTaskLines"
          @toggle="detail.toggleTask($event)"
        />
      </article>
    </div>
  </DetailPane>
</template>
