import type { AiToolAnswer, AiToolId } from '../ai-tools'
import type { GitIndexRunner, GitRepoState } from '../git/types'
import type { ChangeDocuments, RulesFile, RulesTexts } from './prompt'
import type { CommitDraftChange, CommitDraftFile, CommitDraftRequest, CommitDraftResult } from './types'
import { AI_TOOLS, toolOf } from '../ai-tools'
import { CHANGED } from '../git/actions'
import { RECENT_MESSAGES_ARGS } from '../git/args'
import { gitReader, readFailureOutput, readGitState } from '../git/read'
import { describeGitPanel, isBlocked } from '../git/rules'
import { parseDraftAnswer } from './answer'
import { readChanges, withoutContent } from './changes'
import { isSecretPath, leftOutByRule } from './left-out'
import { buildPrompt, pickRules } from './prompt'

const CHANGES_FOLDER = 'openspec/changes'

export interface CommitDraftHost {
  projectPath: string
  git: GitIndexRunner
  realPath: (path: string) => Promise<string | null>
  readText: (path: string) => Promise<string>
  listFolders: (path: string) => Promise<string[]>
  readPersonalRules: (tool: AiToolId) => Promise<string | null>
  answer: (tool: AiToolId, input: string, signal: AbortSignal) => Promise<AiToolAnswer>
}

export async function draftMessage(host: CommitDraftHost, { tool, change }: CommitDraftRequest, signal: AbortSignal): Promise<CommitDraftResult> {
  const failed = (reason: string): CommitDraftResult => ({ kind: 'failed', reason })
  try {
    const read = await readGitState(host.git)
    if (read.kind !== 'ready' || isBlocked(read.state) || !read.state.head)
      return failed(describeGitPanel(read).statusLines.join('  ·  '))
    const { branch } = read.state
    if (!branch)
      return failed(CHANGED)

    const folder = change && await changeFolder(host, change, read.state)
    if (change && !folder)
      return failed('This change is no longer in the list.')

    const changes = await readChanges(host.git, signal)
    signal.throwIfAborted()
    if (changes.kind !== 'ready')
      return failed(changes.output)
    if (changes.files.length === 0)
      return failed('There are no uncommitted files.')
    const files = changes.files.map(withoutContent)
    const byRule = leftOutByRule(files)
    if (byRule.size === files.length)
      return failed('None of the uncommitted files can be sent to an AI tool.')

    const [personal, project, commits, documents] = await Promise.all([
      personalRules(host, tool),
      projectRules(host, tool),
      recentMessages(host.git),
      folder ? changeDocuments(host, folder) : null,
    ])
    const prompt = buildPrompt({ tool, rules: { personal, project }, commits, change: documents, files: changes.files })
    if (!prompt)
      return failed(`There are too many files for ${toolOf(tool).name} to read at once.`)

    const answer = await host.answer(tool, prompt.text, signal)
    if (answer.kind !== 'answered')
      return answer
    const draft = parseDraftAnswer(answer.text, files.map(file => file.path))
    if (!draft)
      return failed(`${toolOf(tool).name} answered, but the answer has no commit message.`)

    const partlyRead = new Set(prompt.partlyRead)
    return {
      kind: 'written',
      tool,
      branch,
      message: draft.message,
      files: files.map((file): CommitDraftFile => {
        const reason = change ? draft.leftOut.get(file.path) : undefined
        return {
          ...file,
          leftOut: byRule.get(file.path) ?? (reason === undefined ? null : { kind: 'unrelated', reason }),
          partlyRead: partlyRead.has(file.path),
        }
      }),
    }
  }
  catch (error) {
    return signal.aborted ? { kind: 'cancelled' } : failed(readFailureOutput(error))
  }
}

async function changeFolder({ projectPath, listFolders }: CommitDraftHost, change: CommitDraftChange, { openArchives }: GitRepoState): Promise<{ name: string, path: string } | null> {
  if (change.kind === 'archived') {
    const dir = openArchives?.find(each => each.stage === 'uncommitted' && each.dir === change.dir)?.dir
    return dir === undefined ? null : { name: dir, path: `${CHANGES_FOLDER}/archive/${dir}` }
  }
  const name = (await listFolders(`${projectPath}/${CHANGES_FOLDER}`)).find(each => each === change.name && each !== 'archive' && !each.startsWith('.'))
  return name === undefined ? null : { name, path: `${CHANGES_FOLDER}/${name}` }
}

async function changeDocuments(host: CommitDraftHost, { name, path }: { name: string, path: string }): Promise<ChangeDocuments> {
  const [proposal, tasks] = await Promise.all(['proposal.md', 'tasks.md'].map(file => readProjectText(host, `${path}/${file}`)))
  return { name, proposal: proposal!, tasks: tasks! }
}

async function readProjectText({ projectPath, realPath, readText }: CommitDraftHost, path: string): Promise<string | null> {
  const real = await realPath(`${projectPath}/${path}`)
  if (!real?.startsWith(`${projectPath}/`))
    return null
  const inside = real.slice(projectPath.length)
  return inside.includes('/.') || isSecretPath(inside) ? null : readText(real)
}

function projectRules(host: CommitDraftHost, tool: AiToolId): Promise<RulesFile | null> {
  return rulesFrom(tool, id => readProjectText(host, toolOf(id).rulesFile))
}

function personalRules(host: CommitDraftHost, tool: AiToolId): Promise<RulesFile | null> {
  return rulesFrom(tool, host.readPersonalRules)
}

async function rulesFrom(tool: AiToolId, readRules: (id: AiToolId) => Promise<string | null>): Promise<RulesFile | null> {
  const texts = await Promise.all(AI_TOOLS.map(async ({ id }) => [id, await readRules(id)] as const))
  return pickRules(tool, Object.fromEntries(texts) as RulesTexts)
}

async function recentMessages(git: GitIndexRunner): Promise<string[]> {
  const output = await gitReader(git).read(RECENT_MESSAGES_ARGS)
  return output.split('\0').map(message => message.trim()).filter(Boolean)
}
