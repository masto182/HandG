const INSTAGRAM_RE = /^[A-Za-z0-9._]{1,30}$/
const UNTAPPD_RE = /^[A-Za-z0-9._-]{1,40}$/

function clean(input: string, hostRe: RegExp): string {
  let v = (input ?? "").trim()
  v = v.replace(hostRe, "")
  v = v.replace(/^@+/, "")
  v = v.split(/[/?#]/)[0] ?? ""
  return v.trim()
}

export function normalizeInstagram(input: string | null | undefined): string | null {
  const v = clean(input ?? "", /^(https?:\/\/)?(www\.)?instagram\.com\//i)
  return v && INSTAGRAM_RE.test(v) ? v : null
}

export function normalizeUntappd(input: string | null | undefined): string | null {
  const v = clean(input ?? "", /^(https?:\/\/)?(www\.)?untappd\.com\/user\//i)
  return v && UNTAPPD_RE.test(v) ? v : null
}

export function isBlank(input: string | null | undefined): boolean {
  return !input || !input.trim()
}
