<script setup lang="ts">
import { computed } from 'vue'
import { useArchivedStore } from '../stores/archived'
import ArtifactSkeleton from './ArtifactSkeleton.vue'
import ArtifactTabs from './ArtifactTabs.vue'
import DetailPane from './DetailPane.vue'
import MarkdownView from './MarkdownView.vue'
import StateNotice from './StateNotice.vue'
import StatusIcon from './StatusIcon.vue'

/**
 * 唯讀是雙防線：這裡的 MarkdownView 一律不開 interactive，
 * 加上 archived store 根本沒有寫入面——checkbox 點了不會有任何事發生。
 */

const archived = useArchivedStore()

/** 詳情讀成功卻一個檔案都沒有：目錄空了不是錯誤，但也不能靜默留白 */
const noFiles = computed(() =>
  !archived.loading && !archived.contentError && archived.artifacts.length === 0,
)
</script>

<template>
  <DetailPane
    collapse-label="archived change"
    :identity-key="archived.openDir ?? ''"
    :content-key="archived.currentTab ?? ''"
    :name="archived.openName"
    copy-label="change name"
    :stale="archived.staleWarning"
    @collapse="archived.close()"
  >
    <template v-if="archived.artifacts.length" #tabs>
      <ArtifactTabs
        :items="archived.artifacts"
        :current="archived.currentTab"
        id-prefix="archived-"
        @select="archived.selectTab($event)"
      />
    </template>

    <template #status>
      <span v-if="archived.openItem && archived.openItem.totalTasks > 0" class="flex items-center gap-[8px] text-text-2">
        <StatusIcon
          class="h-[16px] w-[16px]"
          kind="archived"
          :completed="archived.openItem.completedTasks"
          :total="archived.openItem.totalTasks"
        />
        {{ archived.openItem.completedTasks }} of {{ archived.openItem.totalTasks }} tasks done
      </span>
      <time v-if="archived.openItem?.archivedAt" :datetime="archived.openItem.archivedAt">
        Archived {{ archived.openItem.archivedAt }}
      </time>
    </template>

    <ArtifactSkeleton v-if="archived.loading" />

    <StateNotice
      v-else-if="archived.contentError"
      icon="i-lucide-file-warning"
      tone="error"
      title="Could not load this archived change"
      body="Reading this archived change did not complete. It may have been renamed or removed while open."
      :detail="archived.contentError.detail"
    >
      <button type="button" class="btn" @click="archived.loadContent()">
        Try again
      </button>
    </StateNotice>

    <StateNotice
      v-else-if="noFiles"
      icon="i-lucide-file-plus-2"
      title="No files here"
      body="This archived change has no Markdown files left in its folder."
    />

    <div
      v-else-if="archived.currentArtifact"
      :id="`archived-panel-${archived.currentArtifact.id}`"
      role="tabpanel"
      :aria-labelledby="`archived-tab-${archived.currentArtifact.id}`"
      tabindex="0"
      class="kbd-focus"
    >
      <!-- 唯讀渲染：同一個 MarkdownView，不開 interactive -->
      <MarkdownView
        v-for="file in archived.currentArtifact.files"
        :key="file.path"
        :source="file.content"
        :item-name="archived.openName"
      />
    </div>
  </DetailPane>
</template>
