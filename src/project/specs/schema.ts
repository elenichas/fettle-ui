/**
 * A small JSON Schema checker for the spec's own schema (specs/fixes.schema.json): the keywords that schema uses, and
 * nothing silently skipped. A keyword it does not know is an error, so the schema cannot say more than is checked.
 */
type Schema = Record<string, unknown>

const ANNOTATIONS = new Set(["$schema", "$id", "title", "description"])
const KNOWN = new Set([...ANNOTATIONS, "$defs", "$ref", "type", "properties", "required", "additionalProperties", "items", "minItems", "minLength", "minProperties", "pattern", "enum", "const", "anyOf"])

const typeOf = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v)
const isType = (v: unknown, t: string) => typeOf(v) === t || (t === "number" && typeOf(v) === "integer")

/** Every place `value` breaks `schema`, as "path: what is wrong". */
export function schemaErrors(schema: Schema, value: unknown): string[] {
  const root = schema
  const out: string[] = []
  const resolve = (ref: string): Schema => {
    const m = /^#\/\$defs\/(.+)$/.exec(ref)
    const def = m && (root.$defs as Record<string, Schema> | undefined)?.[m[1]]
    if (!def) throw new Error(`Unknown $ref in the schema: ${ref}`)
    return def
  }
  const check = (s: Schema, v: unknown, at: string, errs: string[]) => {
    for (const k of Object.keys(s)) if (!KNOWN.has(k)) throw new Error(`The schema uses "${k}", which the checker does not know (src/project/specs/schema.ts)`)
    if (s.$ref) check(resolve(s.$ref as string), v, at, errs)
    if (s.type !== undefined && !isType(v, s.type as string)) return void errs.push(`${at}: should be ${s.type as string}, is ${typeOf(v)}`)
    if (s.const !== undefined && v !== s.const) errs.push(`${at}: should be ${JSON.stringify(s.const)}`)
    if (s.enum && !(s.enum as unknown[]).includes(v)) errs.push(`${at}: ${JSON.stringify(v)} is not one of ${(s.enum as unknown[]).map((x) => JSON.stringify(x)).join(", ")}`)
    if (typeof v === "string") {
      if (s.minLength !== undefined && v.length < (s.minLength as number)) errs.push(`${at}: is empty`)
      if (s.pattern && !new RegExp(s.pattern as string, "u").test(v)) errs.push(`${at}: ${JSON.stringify(v)} does not match ${s.pattern as string}`)
    }
    if (Array.isArray(v)) {
      if (s.minItems !== undefined && v.length < (s.minItems as number)) errs.push(`${at}: needs at least ${s.minItems as number} item(s)`)
      if (s.items) v.forEach((x, i) => check(s.items as Schema, x, `${at}[${i}]`, errs))
    }
    if (typeOf(v) === "object") {
      const o = v as Record<string, unknown>
      const props = (s.properties ?? {}) as Record<string, Schema>
      if (s.minProperties !== undefined && Object.keys(o).length < (s.minProperties as number)) errs.push(`${at}: needs at least ${s.minProperties as number} key(s)`)
      for (const k of (s.required ?? []) as string[]) if (!(k in o)) errs.push(`${at}: missing "${k}"`)
      for (const [k, x] of Object.entries(o)) {
        const where = `${at}.${k}`
        if (props[k]) check(props[k], x, where, errs)
        else if (s.additionalProperties === false) errs.push(`${at}: unexpected key "${k}"`)
        else if (typeof s.additionalProperties === "object") check(s.additionalProperties as Schema, x, where, errs)
      }
    }
    if (s.anyOf) {
      const tries = (s.anyOf as Schema[]).map((alt) => {
        const e: string[] = []
        check(alt, v, at, e)
        return e
      })
      if (!tries.some((e) => !e.length)) errs.push(`${at}: matches none of its allowed shapes (${tries.map((e) => e[0]).join("; ")})`)
    }
  }
  check(schema, value, "$", out)
  return out
}
