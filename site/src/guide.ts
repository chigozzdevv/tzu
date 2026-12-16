const screens = document.querySelectorAll<HTMLAnchorElement>('.preview a')
const dialog = document.querySelector('dialog')
const image = dialog?.querySelector('img')
const title = document.getElementById('enlarged-title')
const copy = document.getElementById('copy-summary')
const sample = document.getElementById('sample')
const copyStatus = document.querySelector('.copy-row [role="status"]')
if (copy && sample && copyStatus && navigator.clipboard?.writeText) {
  copy.hidden = false
  sample.hidden = true
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(sample.textContent ?? '')
      copyStatus.textContent = 'Copied'
    } catch {
      sample.hidden = false
      copy.hidden = true
      copyStatus.textContent = 'Select and copy the summary below.'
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
function showTopic() {
  const target = document.getElementById(location.hash.slice(1))
  if (target instanceof HTMLDetailsElement) target.open = true
}
showTopic()
window.addEventListener('hashchange', showTopic)

for (const step of document.querySelectorAll<HTMLDetailsElement>('.step')) {
  step.querySelector('summary')?.addEventListener('click', (event) => {
    if (step.open) event.preventDefault()
  })
  step.addEventListener('toggle', () => {
    if (step.open && step.matches(':focus-within') && step.getBoundingClientRect().top < 0) {
      step.scrollIntoView({ block: 'start' })
    }
  })
}
