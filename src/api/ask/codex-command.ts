import { join } from '../desktop/paths'

export type Lookup
  = { kind: 'read', path: string }
    | { kind: 'search', pattern: string | null, path: string | null }

interface SimpleCommand {
  words: string[]
  piped: boolean
}

interface Arguments {
  operands: string[]
  options: [name: string, value: string][]
}

interface Program {
  valued: string[]
  lookups: (given: Arguments) => Lookup[] | null
}

const PROGRAMS: Record<string, Program> = {
  cat: { valued: [], lookups: readEach },
  nl: { valued: ['-b', '-d', '-f', '-h', '-i', '-l', '-n', '-s', '-v', '-w'], lookups: readEach },
  head: { valued: ['-n', '-c', '--lines', '--bytes'], lookups: readEach },
  tail: { valued: ['-n', '-c', '--lines', '--bytes'], lookups: readEach },
  wc: { valued: [], lookups: readEach },
  sed: { valued: [], lookups: readWithSed },
  rg: {
    valued: ['-A', '-B', '-C', '-E', '-M', '-T', '-d', '-e', '-f', '-g', '-j', '-m', '-r', '-t', '--after-context', '--before-context', '--color', '--colors', '--context', '--encoding', '--engine', '--file', '--glob', '--iglob', '--max-columns', '--max-count', '--max-depth', '--max-filesize', '--regexp', '--replace', '--sort', '--sortr', '--threads', '--type', '--type-not'],
    lookups: searchText,
  },
  grep: { valued: ['-A', '-B', '-C', '-D', '-d', '-e', '-f', '-m', '--exclude', '--exclude-dir', '--include', '--regexp'], lookups: searchText },
  ls: { valued: [], lookups: ({ operands }) => searchEach(null, operands) },
}

// `sort -o` 與 `uniq` 的第二個檔名會寫檔
const PIPE_FILTERS: Record<string, (words: string[]) => boolean> = {
  column: () => true,
  cut: () => true,
  jq: () => true,
  sort: words => words.every(word => /^-[nru]+$/.test(word)),
  tr: () => true,
  uniq: words => words.every(word => /^-[cdu]+$/.test(word)),
}
const SILENT = ['echo', 'printf', 'pwd', 'true']

// Codex 印出的指令是 `/bin/zsh -lc '<腳本>'`
export function scriptIn(command: string): string {
  const words = splitScript(command)?.[0]?.words
  return words?.length === 3 && /(?:^|\/)(?:ba|z)?sh$/.test(words[0]!) && /^-l?c$/.test(words[1]!) ? words[2]! : command
}

export function lookupsIn(script: string): Lookup[] | null {
  const commands = splitScript(script)
  if (!commands)
    return null
  let folder: string | null = null
  const inFolder = (path: string | null) => path !== null && folder !== null && !path.startsWith('/') ? join(folder, path) : path ?? folder
  const found: Lookup[] = []
  for (const { words: [program = '', ...rest], piped } of commands) {
    const name = program.slice(program.lastIndexOf('/') + 1)
    if (name === 'cd') {
      folder = inFolder(rest.find(word => !word.startsWith('-')) ?? null)
      continue
    }
    if (SILENT.includes(name))
      continue
    if (piped && Object.hasOwn(PIPE_FILTERS, name)) {
      if (!PIPE_FILTERS[name]!(rest))
        return null
      continue
    }
    const lookups = name === 'find' ? findFiles(rest) : lookupsOf(name, rest)
    if (!lookups)
      return null
    for (const lookup of lookups) {
      if (lookup.kind === 'read')
        found.push({ ...lookup, path: inFolder(lookup.path)! })
      else if (!piped || lookup.path !== null)
        found.push({ ...lookup, path: inFolder(lookup.path) })
    }
  }
  return found.length > 0 ? found : null
}

function lookupsOf(name: string, words: string[]): Lookup[] | null {
  const program = Object.hasOwn(PROGRAMS, name) ? PROGRAMS[name] : undefined
  return program?.lookups(splitArguments(words, program.valued)) ?? null
}

function readEach({ operands }: Arguments): Lookup[] {
  return operands.filter(path => path !== '-').map(path => ({ kind: 'read', path }))
}

function readWithSed({ operands, options }: Arguments): Lookup[] | null {
  const [script = '', ...paths] = operands
  const onlyPrints = options.every(([name]) => name === '-n') && /^\d+(?:,(?:\d+|\$))?p$/.test(script)
  return onlyPrints ? readEach({ operands: paths, options }) : null
}

function searchText({ operands, options }: Arguments): Lookup[] | null {
  // ripgrep 的 `--pre` 與 `--hostname-bin` 會執行指定的程式
  if (options.some(([name]) => name === '--pre' || name === '--hostname-bin'))
    return null
  const valuesOf = (...names: string[]) => options.filter(([name]) => names.includes(name)).map(([, value]) => value)
  if (options.some(([name]) => name === '--files'))
    return searchEach(valuesOf('-g', '--glob', '--iglob').join(' ') || null, operands)
  const patterns = valuesOf('-e', '--regexp')
  return patterns.length > 0 ? searchEach(patterns.join(' '), operands) : searchEach(operands[0] ?? null, operands.slice(1))
}

function findFiles(words: string[]): Lookup[] | null {
  if (words.some(word => /^-(?:delete|exec|execdir|ok|okdir|fls|fprint|fprint0|fprintf)$/.test(word)))
    return null
  const end = words.findIndex(word => /^[-(!]/.test(word))
  const names = words.filter((_, index) => /^-i?(?:name|path)$/.test(words[index - 1] ?? ''))
  return searchEach(names.join(' ') || null, end === -1 ? words : words.slice(0, end))
}

function searchEach(pattern: string | null, paths: string[]): Lookup[] {
  return (paths.length > 0 ? paths : [null]).map(path => ({ kind: 'search', pattern, path }))
}

function splitArguments(words: string[], valued: string[]): Arguments {
  const operands: string[] = []
  const options: Arguments['options'] = []
  const rest = [...words]
  while (rest.length > 0) {
    const word = rest.shift()!
    if (word === '--') {
      operands.push(...rest)
      break
    }
    if (word.startsWith('--')) {
      const equals = word.indexOf('=')
      if (equals !== -1)
        options.push([word.slice(0, equals), word.slice(equals + 1)])
      else
        options.push([word, valued.includes(word) ? rest.shift() ?? '' : ''])
    }
    else if (word.length > 1 && word.startsWith('-')) {
      const letters = word.slice(1)
      const at = [...letters].findIndex(letter => valued.includes(`-${letter}`))
      const flags = at === -1 ? letters : letters.slice(0, at)
      options.push(...[...flags].map((letter): [string, string] => [`-${letter}`, '']))
      if (at !== -1)
        options.push([`-${letters[at]}`, letters.slice(at + 1) || (rest.shift() ?? '')])
    }
    else {
      operands.push(word)
    }
  }
  return { operands, options }
}

const GAP = /(?:[ \t]|\\\n)*/y
const DROPPED_OUTPUT = /(?:\d|&)?>{1,2}(?:&\d|[ \t]*\/dev\/null)/y
const OPERATOR = /\|\||&&|[|;\n]/y
const WORD = /(?!#)(?:'[^']*'|"(?:[^"\\]|\\[\s\S])*"|\\[\s\S]|[^\s'"\\|&;<>()$`])+/y

function splitScript(script: string): SimpleCommand[] | null {
  const commands: SimpleCommand[] = [{ words: [], piped: false }]
  let at = 0
  const take = (pattern: RegExp): string | null => {
    pattern.lastIndex = at
    const text = pattern.exec(script)?.[0] ?? null
    at += text?.length ?? 0
    return text
  }
  for (;;) {
    take(GAP)
    if (at === script.length)
      return commands.filter(command => command.words.length > 0)
    if (take(DROPPED_OUTPUT))
      continue
    const operator = take(OPERATOR)
    if (operator) {
      commands.push({ words: [], piped: operator === '|' })
      continue
    }
    const word = unquote(take(WORD))
    if (word === null)
      return null
    commands.at(-1)!.words.push(word)
  }
}

function unquote(word: string | null): string | null {
  if (!word)
    return null
  let expands = false
  const text = word.replace(/'([^']*)'|"((?:[^"\\]|\\[\s\S])*)"|\\([\s\S])/g, (_, single?: string, double?: string, escaped?: string) => {
    if (double === undefined)
      return single ?? escaped!
    expands ||= /`|\$[\w({]/.test(double.replace(/\\[\s\S]/g, ''))
    return double.replace(/\\([\\"$`])/g, '$1')
  })
  return expands ? null : text
}
