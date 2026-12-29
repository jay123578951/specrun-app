import type { ProjectPage } from './view'
import { defineStore } from 'pinia'
import { computed, shallowRef, watch } from 'vue'
import { gateway } from '../api'
import { useArchivedStore } from './archived'
import { useChangesStore } from './changes'
import { useProjectsStore } from './projects'
import { useRoadmapStore } from './roadmap'
import { useSpecsStore } from './specs'

type FetchedPage = Exclude<ProjectPage, 'changes'>

const FETCH_COUNT: Record<FetchedPage, () => Promise<number | null>> = {
  specs: async () => {
    const result = await gateway.listSpecs()
    return result.ok ? result.specs.length : null
  },
  archived: async () => {
    const result = await gateway.listArchived()
    return result.ok ? result.items.length : null
  },
  roadmap: async () => {
    const result = await gateway.listRoadmap()
    return result.ok ? result.items.length : null
  },
}

const FETCH_ORDER: FetchedPage[] = ['specs', 'archived', 'roadmap']

const UNKNOWN: Record<FetchedPage, number | null> = { specs: null, archived: null, roadmap: null }

export const usePageCountsStore = defineStore('page-counts', () => {
  const projects = useProjectsStore()
  const changes = useChangesStore()

  const fetched = shallowRef(UNKNOWN)

  const counts = computed<Record<ProjectPage, number | null>>(() => ({
    changes: changes.firstLoadPending || changes.blockingError ? null : changes.activeCount,
    ...fetched.value,
  }))

  let generation = 0
  const pageLoads: Record<FetchedPage, number> = { specs: 0, archived: 0, roadmap: 0 }

  function record(page: FetchedPage, count: number | null): void {
    fetched.value = { ...fetched.value, [page]: count }
  }

  async function fetchAll(): Promise<void> {
    const mine = ++generation
    const loadsAtStart = { ...pageLoads }
    for (const page of FETCH_ORDER) {
      if (pageLoads[page] !== loadsAtStart[page])
        continue
      const count = await FETCH_COUNT[page]()
      if (mine !== generation)
        return
      if (pageLoads[page] === loadsAtStart[page])
        record(page, count)
    }
  }

  watch(() => projects.currentPath, () => {
    generation++
    fetched.value = UNKNOWN
  }, { flush: 'sync' })

  const changeNames = computed(() => projects.currentPath === null || changes.firstLoadPending
    ? null
    : JSON.stringify([projects.currentPath, ...changes.changes.map(change => change.name).sort()]))

  watch(changeNames, (names) => {
    if (names !== null)
      void fetchAll()
  }, { immediate: true })

  function followPage(page: FetchedPage, store: { firstLoadPending: boolean, listError: unknown, count: number }, items: () => unknown[]): void {
    watch([items, () => store.firstLoadPending, () => store.listError], () => {
      if (store.firstLoadPending || projects.currentPath === null)
        return
      pageLoads[page]++
      record(page, store.listError ? null : store.count)
    }, { immediate: true })
  }

  const specs = useSpecsStore()
  const archived = useArchivedStore()
  const roadmap = useRoadmapStore()
  followPage('specs', specs, () => specs.specs)
  followPage('archived', archived, () => archived.items)
  followPage('roadmap', roadmap, () => roadmap.items)

  return { counts }
})
