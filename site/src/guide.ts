import '@/site/navigation'

const screens = document.querySelectorAll<HTMLAnchorElement>('.preview a')
const dialog = document.querySelector('dialog')
const image = dialog?.querySelector('img')
const title = document.getElementById('enlarged-title')
for (const copy of document.querySelectorAll<HTMLButtonElement>('button[data-copy]')) {
  const sample = document.getElementById(copy.dataset.copy ?? '')
  const copyStatus = document.getElementById(copy.getAttribute('aria-describedby') ?? '')
  if (!sample || !copyStatus || !navigator.clipboard?.writeText) continue
  copy.hidden = false
  sample.hidden = true
  let reset: number | undefined
  copy.addEventListener('click', async () => {
    window.clearTimeout(reset)
    try {
      await navigator.clipboard.writeText(sample.textContent ?? '')
      copy.classList.add('copied')
      copyStatus.textContent = 'Copied'
      reset = window.setTimeout(() => {
        copy.classList.remove('copied')
        copyStatus.textContent = ''
      }, 1800)
    } catch {
      sample.hidden = false
      copy.hidden = true
      copyStatus.classList.add('manual')
      copyStatus.textContent =
        sample.id === 'sample'
          ? 'Select and copy the summary below.'
          : 'Select and copy the server URL below.'
    }
  })
}
if (dialog && image && title) {
  for (const screen of screens) {
    screen.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      image.src = screen.href
      image.alt = screen.querySelector('img')?.alt ?? ''
      title.textContent = screen.dataset.title ?? 'Tzu'
      dialog.showModal()
      image.parentElement?.scrollTo(0, 0)
    })
  }
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close()
  })
}
const contents = document.querySelector<HTMLElement>('.contents')
const menu = contents?.querySelector('button')
const links = [...document.querySelectorAll<HTMLAnchorElement>('#topics a')]
const sections = links.map((link) => document.getElementById(link.hash.slice(1)))
const compact = matchMedia('(max-width: 960px)')

function openTopic(hash: string) {
  const target = document.getElementById(hash.slice(1))
  if (target instanceof HTMLDetailsElement) target.open = true
}
function closeMenu() {
  menu?.setAttribute('aria-expanded', 'false')
}
function adaptMenu() {
  if (menu) menu.hidden = !compact.matches
  closeMenu()
}

let current: HTMLAnchorElement | undefined
function highlightTopic() {
  const root = document.documentElement
  const offset = Number.parseFloat(getComputedStyle(root).scrollPaddingTop)
  const bottom = window.scrollY + window.innerHeight >= root.scrollHeight - 2
  const active = sections.findLastIndex(
    (section) => section && section.getBoundingClientRect().top <= offset + 24,
  )
  const link = bottom
    ? (links.find((item, i) => item.hash === location.hash && i >= active) ?? links.at(-1))
    : (links[active] ?? links[0])
  if (link === current) return
  current?.removeAttribute('aria-current')
  link?.setAttribute('aria-current', 'location')
  current = link
}
adaptMenu()
compact.addEventListener('change', adaptMenu)
menu?.addEventListener('click', () => {
  menu.setAttribute('aria-expanded', String(menu.getAttribute('aria-expanded') !== 'true'))
})
contents?.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menu?.getAttribute('aria-expanded') === 'true') {
    closeMenu()
    menu.focus()
  }
})
for (const link of links) {
  link.addEventListener('click', () => {
    openTopic(link.hash)
    closeMenu()
  })
}
function closeOutside(event: Event) {
  if (event.target instanceof Node && !contents?.contains(event.target)) closeMenu()
}
document.addEventListener('click', closeOutside)
document.addEventListener('focusin', closeOutside)
function showTopic() {
  openTopic(location.hash)
  highlightTopic()
}
showTopic()
window.addEventListener('hashchange', showTopic)
window.addEventListener('scroll', highlightTopic, { passive: true })
window.addEventListener('resize', highlightTopic)
