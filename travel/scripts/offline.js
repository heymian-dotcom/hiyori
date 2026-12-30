import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildSync } from 'esbuild'
const digest = (x) => createHash('sha256').update(x).digest('hex')
// Concatenate each route of recordings for the offline installer. Keep every
// original MP3 available for streaming and for older, already-open clients.
function voiceBatches(root, files) {
  const groups = new Map()
  for (const [name] of files) {
    if (!name.endsWith('.mp3')) continue
    const stop = /^audio\/([to])(\d\d)/.exec(name)
    const school = /^audio\/s([1-5])(\d\d)/.exec(name)
    const section = school
      ? 's' + school[1] + Math.floor((Number(school[2]) - 1) / 4)
      : stop
        ? stop[1] + Math.floor((Number(stop[2]) - 1) / 5)
        : name.split('/')[1][0]
    if (!groups.has(section)) groups.set(section, [])
    groups.get(section).push(name)
  }
  mkdirSync(join(root, 'packs'), { recursive: true })
  return [...groups.values()].map((names) => {
    const data = Buffer.concat(names.map((n) => readFileSync(join(root, n))))
    const hash = digest(data)
    writeFileSync(join(root, 'packs', hash + '.bin'), data)
    return [hash, names]
  })
}
export function buildPack() {
  return {
    name: 'travel-pack-index',
    apply: 'build',
    writeBundle(output, bundle) {
      const root = output.dir
      buildSync({
        bundle: true,
        entryPoints: [fileURLToPath(new URL('./worker.js', import.meta.url))],
        format: 'iife',
        minify: true,
        target: 'es2020',
        outfile: join(root, 'travel-worker.js'),
      })
      const paths = [
        ...Object.keys(bundle).filter((n) => /^assets\/.*\.(css|js)$/.test(n)),
        ...readdirSync(root, { recursive: true }).filter((n) =>
          /^(index.html|app.webmanifest|(?:audio|images)\/[\w.-]+|[\w.-]+\.(?:txt|woff2))$/.test(n),
        ),
      ]
      const files = Array.from(new Set(paths))
        .sort()
        .map((name) => {
          const bytes = readFileSync(join(root, name))
          return [name, bytes.length, digest(bytes)]
        })
      if (
        !files.some(([name]) => name === 'index.html') ||
        files.filter(([name]) => name.endsWith('.mp3')).length !== 2193
      )
        throw Error('Missing offline assets')
      writeFileSync(
        join(root, 'pack.json'),
        JSON.stringify({
          version: digest(JSON.stringify(files)),
          files,
          batches: voiceBatches(root, files),
        }),
      )
    },
  }
}
