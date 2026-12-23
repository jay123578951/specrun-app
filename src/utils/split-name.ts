export interface SplitName {
  head: string
  tail: string
}

export function splitName(name: string): SplitName {
  const match = /^([a-z\d-]+)(-[a-z\d]{1,14})$/i.exec(name)
  return match ? { head: match[1]!, tail: match[2]! } : { head: name, tail: '' }
}
