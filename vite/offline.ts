import { createHash, type BinaryLike, type BinaryToTextEncoding } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { build, type Plugin, type ResolvedConfig } from 'vite'
import type { Build, BuildFile } from '../src/service-worker/types'

/** Browsers look for a new version at the address they got this one from, so it can never be renamed. */
const WORKER_FILE = 'service-worker.js'

const sha256 = (data: BinaryLike, encoding: BinaryToTextEncoding) =>
  createHash('sha256').update(data).digest(encoding)

async function describe(outDir: string, assetsDir: string): Promise<Build> {
  const found = await readdir(outDir, { recursive: true, withFileTypes: true })
  const paths = found
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(outDir, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .filter((file) => file !== WORKER_FILE)
    .sort()
  const files = await Promise.all(
    paths.map(async (file): Promise<BuildFile> => ({
      path: file === 'index.html' ? '' : file,
      integrity: `sha256-${sha256(await readFile(path.join(outDir, file)), 'base64')}`,
    })),
  )
  return { version: sha256(JSON.stringify(files), 'hex').slice(0, 12), assets: `${assetsDir}/`, files }
}

/**
 * Adds a service worker that keeps the whole build in the browser. It has a list of all files with their
 * hashes in it, so browsers see a new version whenever any of them has changed.
 */
export function offline(entry: string): Plugin {
  let config: ResolvedConfig
  return {
    name: 'har-viewer:offline',
    apply: 'build',
    configResolved(resolved) {
      config = resolved
    },
    writeBundle: {
      order: 'post',
      sequential: true,
      async handler() {
        const { root, build: options } = config
        const outDir = path.resolve(root, options.outDir)
        await build({
          root,
          configFile: false,
          publicDir: false,
          logLevel: 'warn',
          define: { __BUILD__: JSON.stringify(await describe(outDir, options.assetsDir)) },
          build: {
            outDir,
            emptyOutDir: false,
            target: options.target,
            rolldownOptions: { input: entry, output: { format: 'iife', entryFileNames: WORKER_FILE } },
          },
        })
      },
    },
  }
}
