// Bundle a shareable HTML file that needs no web server, CDN or build tools to run.
import fs from 'node:fs'
const read = (path) => fs.readFileSync('docs/' + path, 'utf8')
const data = (path, type) => 'data:' + type + ';base64,' + fs.readFileSync('docs/' + path).toString('base64')
const resources = {}
for (const [dir, type] of [
  ['art', 'image/webp'],
  ['voice', 'audio/mpeg'],
]) {
  for (const name of fs.readdirSync('docs/' + dir)) resources[name] = data(dir + '/' + name, type)
}
let html = read('index.html')
const js = read(html.match(/<script.*?src="\.\/([^"]+)"/)[1])
const css = read(html.match(/stylesheet.*?href="\.\/([^"]+)"/)[1]).replace(
  /(\.\.\/|\.\/|\/)rounded\.woff2/g,
  data('rounded.woff2', 'font/woff2'),
)
html = html
  .replace(/<script[^>]*><\/script>/, '')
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
