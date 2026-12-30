import { useChangesStore } from '../stores/changes'

const SOURCE = 'ask-copy'

export async function toastCopy(copying: Promise<void>, done: string, failed: string): Promise<void> {
  const changes = useChangesStore()
  try {
    await copying
  }
  catch (error) {
    changes.notify(failed, error instanceof Error ? error.message : String(error), SOURCE)
    return
  }
  changes.notifySuccess(done, SOURCE)
}
