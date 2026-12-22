// Bundle a shareable HTML file that needs no web server, CDN or build tools to run.
import fs from 'node:fs'
import { buildSync } from 'esbuild'
const read = (path) => fs.readFileSync('docs/' + path, 'utf8')
const data = (path, type) => 'data:' + type + ';base64,' + fs.readFileSync('docs/' + path).toString('base64')
const resources = { cover: data('hiyori-apac.jpg', 'image/jpeg') }
for (const [dir, type] of [
  ['art', 'image/webp'],
  ['voice', 'audio/mpeg'],
]) {
  for (const name of fs.readdirSync('docs/' + dir)) resources[name] = data(dir + '/' + name, type)
}
let html = read('index.html')
// Inline all Vite chunks for a single offline file, including the shared React runtime.
const entry = html.match(/<script.*?src="\.\/([^"]+)"/)[1]
const js = buildSync({
  entryPoints: ['docs/' + entry],
  bundle: true,
  minify: true,
  charset: 'utf8',
  format: 'iife',
  write: false,
}).outputFiles[0].text
const css = read(html.match(/stylesheet.*?href="\.\/([^"]+)"/)[1]).replace(
  /(?:\.\.\/|\.\/|\/)(rounded(?:-more)?\.woff2)/g,
  (_, name) => data(name, 'font/woff2'),
)
html = html
  .replace(/<script[^>]*><\/script>/, '')
  .replace(/<link rel="modulepreload"[^>]*>/g, '')
  .replace(/<link rel="stylesheet"[^>]+>/, () => '<style>' + css + '</style>')
  .replace('./art/shiba.webp', resources['shiba.webp'])
  .replace(
    '</body>',
    () =>
      '<script>window.HIYORI=' +
      JSON.stringify(resources) +
      ';<\/script>\n<script>' +
      js.replaceAll('</script', '<\\/script') +
      '<\/script>\n</body>',
  )
fs.writeFileSync('Hiyori.html', html + '\n<!--\n' + read('OFL.txt') + '\n' + read('NOTICE.txt') + '\n-->\n')
