export function uncommittedNote(count: number): string {
  return count > 0 ? `Your ${count} uncommitted ${count === 1 ? 'file' : 'files'} will not be included.` : ''
}
