import fs from "node:fs"
import path from "node:path"
import { run } from "node:test"
import { spec } from "node:test/reporters"
import { fileURLToPath } from "node:url"

const testsDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "node_modules",
  ".tmp",
  "test-dist",
  "tests",
)

const collectTestFiles = (dir) => {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectTestFiles(fullPath))
    } else if (entry.isFile() && entry.name.endsWith(".test.js")) {
      files.push(fullPath)
    }
  }
  return files.sort()
}

const files = collectTestFiles(testsDir)
let hasFailure = false

const stream = run({ files })
stream.on("test:fail", () => {
  hasFailure = true
})
stream.compose(spec).pipe(process.stdout)
stream.on("end", () => {
  process.exitCode = hasFailure ? 1 : 0
})
