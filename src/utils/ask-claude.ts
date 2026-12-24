export function askClaudeText({ message, detail, projectPath }: { message: string, detail: string, projectPath?: string }): string {
  const opening = projectPath
    ? `In the project at ${projectPath}, specrun showed this error:`
    : 'specrun showed this error:'

  return [
    opening,
    '',
    message,
    '',
    'Details:',
    detail,
    '',
    'Explain the cause and suggest a fix. Wait for my confirmation before changing anything.',
  ].join('\n')
}
