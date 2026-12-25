<script setup lang="ts">
import { useDetailStore } from '../stores/detail'
import ArtifactSkeleton from './ArtifactSkeleton.vue'
import MarkdownView from './MarkdownView.vue'
import StateNotice from './StateNotice.vue'

defineEmits<{ rendered: [] }>()

const detail = useDetailStore()
</script>

<template>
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
        :interactive="detail.tasksEditable"
        :pending-lines="detail.pendingTaskLines"
        @toggle="detail.toggleTask($event)"
        @rendered="$emit('rendered')"
      />
    </article>
  </div>
</template>
