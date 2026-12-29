const NO_REASON = 'The AI did not give a reason.'

export interface DraftAnswer {
  message: string
  leftOut: Map<string, string>
}

export function parseDraftAnswer(text: string, paths: string[]): DraftAnswer | null {
  const answer = parseObject(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  if (typeof answer?.message !== 'string' || !answer.message.trim())
    return null

  const listed = new Set(paths)
  const leftOut = new Map<string, string>()
  for (const entry of Array.isArray(answer.leftOut) ? answer.leftOut : []) {
    const { path, reason } = (entry ?? {}) as Record<string, unknown>
    if (typeof path === 'string' && listed.has(path))
      leftOut.set(path, typeof reason === 'string' && reason.trim() ? reason.trim() : NO_REASON)
  }
  return { message: answer.message.trim(), leftOut }
}

function parseObject(json: string): Record<string, unknown> | null {
  try {
    return JSON.parse(json) as Record<string, unknown> | null
  }
  catch {
    return null
  }
}
