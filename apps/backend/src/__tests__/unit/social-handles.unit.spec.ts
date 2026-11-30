import { isBlank, normalizeInstagram, normalizeUntappd } from "../../lib/util/social-handles"

describe("social-handles", () => {
  it("normalizes instagram handles, @ and URLs", () => {
    expect(normalizeInstagram("hopbois")).toBe("hopbois")
    expect(normalizeInstagram("@hop.bois_1")).toBe("hop.bois_1")
    expect(normalizeInstagram("https://www.instagram.com/hopbois/?hl=en")).toBe("hopbois")
    expect(normalizeInstagram("instagram.com/hopbois")).toBe("hopbois")
  })

  it("rejects invalid instagram handles", () => {
    expect(normalizeInstagram("has space")).toBeNull()
    expect(normalizeInstagram("a".repeat(31))).toBeNull()
    expect(normalizeInstagram("bad!char")).toBeNull()
    expect(normalizeInstagram("")).toBeNull()
  })

  it("normalizes untappd usernames, @ and URLs", () => {
    expect(normalizeUntappd("beer-fan")).toBe("beer-fan")
    expect(normalizeUntappd("@beer-fan")).toBe("beer-fan")
    expect(normalizeUntappd("https://untappd.com/user/beer-fan")).toBe("beer-fan")
  })

  it("rejects invalid untappd usernames", () => {
    expect(normalizeUntappd("bad name")).toBeNull()
    expect(normalizeUntappd("a".repeat(41))).toBeNull()
  })

  it("detects blank input", () => {
    expect(isBlank(undefined)).toBe(true)
    expect(isBlank("  ")).toBe(true)
    expect(isBlank("x")).toBe(false)
  })
})
