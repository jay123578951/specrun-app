import type { GitFailedAction, GitFailure, GitOperation } from '../api/git/types'

export function askClaudeText({ message, detail, projectPath }: { message: string, detail: string, projectPath?: string }): string {
  const opening = projectPath
    ? `In the project at ${projectPath}, Specrun showed this error:`
    : 'Specrun showed this error:'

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

const FAILED_STEPS: Record<GitFailedAction, (branch: string) => string> = {
  'merge': branch => `could not merge the branch ${branch}`,
  'push': branch => `could not push the branch ${branch}`,
  'commit': branch => `could not commit to the branch ${branch}`,
  'delete-branch': branch => `could not delete the branch ${branch}`,
  'update-files': branch => `merged the branch ${branch}, but some files differ from the merged branch`,
  'refresh-index': branch => `committed to the branch ${branch}, but git still shows some of the committed files as changed`,
}

export function askGitFailureText({ projectPath, branch, failure }: { projectPath: string, branch: string, failure: GitFailure }): string {
  return [
    `In the project at ${projectPath}, Specrun ${FAILED_STEPS[failure.action](branch)}.`,
    '',
    failure.reason,
    '',
    'git output:',
    failure.output || '(git printed nothing)',
    '',
    'Explain the cause and suggest a fix. Wait for my confirmation before changing anything.',
  ].join('\n')
}

const FOLLOW_RULES = 'Follow this project\'s merge rules.'

export function askGitMergeText({ projectPath, branch, target, deleteBranch, conflicts = [] }: { projectPath: string, branch: string, target: string, deleteBranch: boolean, conflicts?: string[] }): string {
  const opening = `In the project at ${projectPath}, merge ${branch} into ${target}.`
  return [
    ...conflicts.length > 0
      ? [
          `${opening} These files have conflicts:`,
          ...conflicts.map(file => `- ${file}`),
          '',
          `${FOLLOW_RULES} Show me each conflict first and do not decide on your own.`,
        ]
      : [
          `${opening} ${target} has commits that ${branch} does not.`,
          `${FOLLOW_RULES} If there are conflicts, show them to me first and do not decide on your own.`,
        ],
    ...deleteBranch ? [`After merging, delete the local branch ${branch}.`] : [],
    'Do not push yet.',
  ].join('\n')
}

export function askGitDivergedText({ projectPath, branch, remote, remoteBranch, current }: { projectPath: string, branch: string, remote: string, remoteBranch: string, current?: string }): string {
  const tracked = `${remote}/${remoteBranch}`
  return [
    `In the project at ${projectPath}, the branch ${branch} and ${tracked} each have commits the other does not.`,
    `Fetch ${remote} first, then merge ${tracked} into ${branch}.`,
    `${FOLLOW_RULES} If there are conflicts, show them to me first and do not decide on your own.`,
    ...current ? [`I am on ${current} now. Switch back to it when you are done.`] : [],
    'Do not push yet.',
  ].join('\n')
}

export function askGitBlockedText({ projectPath, branch, operation, conflicts }: { projectPath: string, branch: string | null, operation: GitOperation | null, conflicts: string[] }): string {
  const place = `In the project at ${projectPath}${branch ? `, on branch ${branch}` : ''}`
  const state = operation ? `a ${operation} is in progress.` : 'some files have unresolved conflicts.'
  const finish = operation ? ` Then finish the ${operation}.` : ''

  return [
    `${place}, ${state}`,
    '',
    ...conflicts.length > 0
      ? [
          'Files with conflicts:',
          ...conflicts.map(file => `- ${file}`),
          '',
          `First explain, file by file, what each side changed and how you suggest resolving it. Wait for my confirmation before changing anything.${finish}`,
        ]
      : [`All conflicts are resolved. First check for leftover conflict markers and tell me what you found. Wait for my confirmation before changing anything.${finish}`],
    'Do not push.',
  ].join('\n')
}
