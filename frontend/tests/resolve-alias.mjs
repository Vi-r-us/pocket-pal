import fs from "node:fs"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const testDistSrcRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "node_modules",
  ".tmp",
  "test-dist",
  "src",
)

const resolveWithExtension = (candidatePath) => {
  if (fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
    return pathToFileURL(candidatePath).href
  }
  const jsCandidate = `${candidatePath}.js`
  if (fs.existsSync(jsCandidate)) {
    return pathToFileURL(jsCandidate).href
  }
  const indexCandidate = path.join(candidatePath, "index.js")
  if (fs.existsSync(indexCandidate)) {
    return pathToFileURL(indexCandidate).href
  }
  return null
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const target = path.join(testDistSrcRoot, specifier.slice(2))
    const resolvedUrl = resolveWithExtension(target)
    if (resolvedUrl) {
      return { url: resolvedUrl, shortCircuit: true }
    }
  }

  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    context.parentURL?.startsWith("file:")
  ) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL))
    const target = path.resolve(parentDir, specifier)
    const resolvedUrl = resolveWithExtension(target)
    if (resolvedUrl) {
      return { url: resolvedUrl, shortCircuit: true }
    }
  }

  return nextResolve(specifier, context)
}

export async function load(url, context, nextLoad) {
  if (url.endsWith("/node_modules/.tmp/test-dist/src/config/env.js")) {
    const result = await nextLoad(url, context)
    const sourceText =
      typeof result.source === "string"
        ? result.source
        : Buffer.from(result.source).toString("utf8")
    const shim =
      "import.meta.env = import.meta.env ?? { MODE: 'test', DEV: false, PROD: false };\n"
    return {
      ...result,
      source: `${shim}${sourceText}`,
    }
  }

  return nextLoad(url, context)
}
