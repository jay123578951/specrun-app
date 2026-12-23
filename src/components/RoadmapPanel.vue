<script setup lang="ts">
import { computed } from 'vue'
import { splitRoadmapSections, stripInlineMarkup } from '../api/normalize-roadmap'
import { useRoadmapStore } from '../stores/roadmap'
import { splitInlineCode } from '../utils/inline-code'
import { formatCreatedAt, formatCreatedAtFull } from '../utils/time'
import DetailPane from './DetailPane.vue'
import MarkdownView from './MarkdownView.vue'
import StatusIcon from './StatusIcon.vue'

/**
 * 規劃檔的唯讀詳情：內容依序為導言、關係欄、拆分與進度、
 * 其餘段落（Requirement 開頭段重排、拆分與進度提前）。全文已在清單裡（design D1），
 * 這裡只做顯示時的切段與渲染，不另發請求。
 */

const roadmap = useRoadmapStore()

const sections = computed(() => splitRoadmapSections(roadmap.openItem?.body ?? ''))
const plainTitle = computed(() => stripInlineMarkup(roadmap.openItem?.title ?? ''))
const titleSegments = computed(() => splitInlineCode(roadmap.openItem?.title ?? ''))

const refsKey = computed(() => JSON.stringify(roadmap.refContext))
const refOptions = computed(() => ({ resolveRef: roadmap.resolveRef, key: refsKey.value }))
const splitOptions = computed(() => ({ resolveRef: roadmap.resolveRef, splitTable: true, key: refsKey.value }))
</script>

<template>
  <DetailPane
    collapse-label="roadmap item"
    :identity-key="roadmap.openFileName ?? ''"
    content-key=""
    :name="plainTitle"
    copy-label="title"
    :stale="roadmap.staleWarning"
    @collapse="roadmap.close()"
  >
    <template #name>
      <template v-for="(seg, i) in titleSegments" :key="i">
        <code v-if="seg.code" class="rounded bg-code-bg px-[0.3em] text-[0.85em] text-code-text font-mono">{{ seg.text }}</code>
        <template v-else>
          {{ seg.text }}
        </template>
      </template>
    </template>

    <template v-if="roadmap.openItem" #status>
      <span
        v-if="roadmap.openItem.group === 'in-progress' && roadmap.openItem.progress"
        class="flex items-center gap-[8px] text-text-2"
      >
        <StatusIcon
          class="h-[16px] w-[16px]"
          :completed="roadmap.openItem.progress.completed"
          :total="roadmap.openItem.progress.total"
        />
        {{ roadmap.openItem.progress.completed }} of {{ roadmap.openItem.progress.total }} done
      </span>
      <span v-else-if="roadmap.openItem.group === 'blocked'" class="flex items-center gap-[8px] text-text-2">
        <StatusIcon class="h-[16px] w-[16px]" kind="blocked" aria-hidden="true" />
        Blocked
      </span>
      <span v-else-if="roadmap.openItem.group === 'available'">Available</span>
      <span v-else-if="roadmap.openItem.group === 'other'">Other</span>

      <span v-if="roadmap.openItem.partOf">part of {{ stripInlineMarkup(roadmap.openItem.partOf) }}</span>

      <time
        v-if="roadmap.openItem.updatedAt !== null"
        :datetime="new Date(roadmap.openItem.updatedAt).toISOString()"
        :title="formatCreatedAtFull(roadmap.openItem.updatedAt)"
      >
        Updated {{ formatCreatedAt(roadmap.openItem.updatedAt) }}
      </time>
    </template>

    <template v-if="roadmap.openItem">
      <MarkdownView v-if="sections.lead" class="md-lead" :source="sections.lead" :item-name="plainTitle" :roadmap="refOptions" @ref="roadmap.handleRef($event)" />

      <div v-if="sections.relations.length" class="md-relations">
        <div v-for="(row, i) in sections.relations" :key="i" class="md-relation-row">
          <div class="md-relation-key">
            {{ row.label }}
          </div>
          <MarkdownView class="md-relation-value" :source="row.value" :roadmap="refOptions" @ref="roadmap.handleRef($event)" />
        </div>
      </div>

      <MarkdownView v-if="sections.split" :source="sections.split" :roadmap="splitOptions" @ref="roadmap.handleRef($event)" />
      <MarkdownView v-if="sections.rest" :source="sections.rest" :roadmap="refOptions" @ref="roadmap.handleRef($event)" />
    </template>
  </DetailPane>
</template>
