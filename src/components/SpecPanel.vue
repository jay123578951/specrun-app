<script setup lang="ts">
import { useSpecsStore } from '../stores/specs'
import ArtifactSkeleton from './ArtifactSkeleton.vue'
import DetailPane from './DetailPane.vue'
import MarkdownView from './MarkdownView.vue'
import StateNotice from './StateNotice.vue'

const specs = useSpecsStore()
</script>

<template>
  <DetailPane
    collapse-label="spec"
    :identity-key="specs.openId ?? ''"
    content-key=""
    :name="specs.openId ?? ''"
    copy-label="spec name"
    :stale="specs.staleWarning"
    @collapse="specs.close()"
  >
    <template #status>
      <span v-if="specs.openItem">
        {{ specs.openItem.requirementCount }} {{ specs.openItem.requirementCount === 1 ? 'requirement' : 'requirements' }}
      </span>
    </template>

    <ArtifactSkeleton v-if="specs.loading" />

    <StateNotice
      v-else-if="specs.contentError"
      icon="i-lucide-file-warning"
      tone="error"
      title="Could not load this spec"
      body="Reading this spec did not complete. It may have been renamed or removed while open."
      :detail="specs.contentError.detail"
    >
      <button type="button" class="btn" @click="specs.loadContent()">
        Try again
      </button>
    </StateNotice>

    <!-- 唯讀渲染：同一個 MarkdownView，不開 interactive -->
    <MarkdownView v-else-if="specs.content !== null" :source="specs.content" :item-name="specs.openId ?? undefined" />
  </DetailPane>
</template>
