export function homeFromConfigPath(configPath: string | null | undefined): string | null {
  const at = configPath?.indexOf('/Library/Application Support/') ?? -1
  return at > 0 ? configPath!.slice(0, at) : null
}

export function shortPath(path: string, home: string | null, max: number): string {
  const tilde = home && (path === home || path.startsWith(`${home}/`))
    ? `~${path.slice(home.length)}`
    : path
  if (tilde.length <= max)
    return tilde

  const parts = tilde.split('/')
  if (parts.length <= 3)
    return tilde

  const head = parts.slice(0, 2).join('/')
  const lastTwo = `${head}/…/${parts.slice(-2).join('/')}`
  if (parts.length > 4 && lastTwo.length <= max)
    return lastTwo
  return `${head}/…/${parts.at(-1)}`
}
