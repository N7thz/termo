// Download: o botão já leva à página da última release sem JS. Aqui ele passa a baixar o instalador
// direto e mostra versão e tamanho. Se a API do GitHub falhar (limite de 60 pedidos/hora por IP) ou a
// release ainda não tiver o .exe, tudo continua apontando para a página da release.
const REPO = 'N7thz/termo'
const RELEASES = `https://github.com/${REPO}/releases/latest`

const meta = document.querySelector('[data-download-meta]')
const note = document.querySelector('[data-download-note]')
const links = document.querySelectorAll('[data-download-link]')

function isWindows() {
  const platform = navigator.userAgentData?.platform ?? navigator.platform ?? ''
  return /win/i.test(platform) || /Windows/.test(navigator.userAgent)
}
function isMobile() {
  return navigator.userAgentData?.mobile ?? /Android|iPhone|iPad|Mobile/.test(navigator.userAgent)
}
function formatSize(bytes) {
  return `${(bytes / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`
}

if (!isWindows()) {
  note.textContent = isMobile()
    ? 'Abra esta página no computador para instalar. O Termo é só para Windows 10/11.'
    : 'O Termo é só para Windows 10/11.'
}

async function loadRelease() {
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const release = await res.json()
    const asset = release.assets?.find((a) => /_x64-setup\.exe$/.test(a.name))
    if (!asset) throw new Error('release sem instalador')
    for (const link of links) {
      link.href = asset.browser_download_url
      link.dataset.file = asset.name
    }
    meta.textContent = `${release.tag_name} · ${formatSize(asset.size)} · Windows 10/11 · x64`
    meta.classList.add('is-ready')
  } catch {
    for (const link of links) link.href = RELEASES
    meta.textContent = 'Última versão no GitHub · Windows 10/11'
    meta.classList.add('is-ready')
  }
}
loadRelease()

for (const link of links) {
  link.addEventListener('click', () => {
    const file = link.dataset.file
    if (!file || !isWindows()) return
    note.replaceChildren(
      'Abra o ',
      Object.assign(document.createElement('code'), { textContent: file }),
      ' que baixou para instalar.',
    )
  })
}

// Vídeo: toca sozinho só quando aparece e quando a pessoa não pediu para reduzir movimento.
const video = document.querySelector('[data-demo]')
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
if (video) {
  if (reduce.matches) {
    video.controls = true
  } else {
    new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting)
          video.play().catch(() => {
            video.controls = true
          })
        else video.pause()
      },
      { threshold: 0.4 },
    ).observe(video)
  }
}

// Topo: linha e sombra só depois que a página rola.
const header = document.querySelector('[data-top]')
const onScroll = () => header?.classList.toggle('is-scrolled', window.scrollY > 8)
addEventListener('scroll', onScroll, { passive: true })
onScroll()

// Menu: destaca a seção em que você está e desliza o traço até o item dela.
const nav = document.querySelector('[data-nav]')
const indicator = document.querySelector('[data-nav-indicator]')
const navLinks = [...(nav?.querySelectorAll('a[href^="#"]') ?? [])]
const sections = navLinks.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean)
const visible = new Set()

function setActive(id) {
  let current = null
  for (const a of navLinks) {
    const on = a.getAttribute('href') === `#${id}`
    if (on) a.setAttribute('aria-current', 'true')
    else a.removeAttribute('aria-current')
    if (on) current = a
  }
  if (!indicator) return
  // Só com o menu à vista (no celular os itens de seção ficam escondidos).
  if (!current || current.offsetParent === null) {
    indicator.classList.remove('is-on')
    return
  }
  indicator.style.setProperty('--x', `${current.offsetLeft}px`)
  indicator.style.setProperty('--w', `${current.offsetWidth}px`)
  indicator.classList.add('is-on')
}

// Depois de um clique no menu (ou de um link direto), vale a seção escolhida até a rolagem parar:
// as duas últimas seções terminam juntas no fim da página e o observador sozinho erraria.
let chosen = null
let chosenTimer = 0
function choose(id) {
  chosen = id
  setActive(id)
  clearTimeout(chosenTimer)
  chosenTimer = setTimeout(() => {
    chosen = null
  }, 1500)
}
addEventListener('scrollend', () => {
  if (chosen) chosenTimer = setTimeout(() => (chosen = null), 150)
})
for (const a of navLinks) a.addEventListener('click', () => choose(a.getAttribute('href').slice(1)))
if (sections.some((sec) => `#${sec.id}` === location.hash)) choose(location.hash.slice(1))

// No fim da página a última seção não chega ao alto da tela: ela vale como a atual.
const atBottom = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
const pickActive = () =>
  chosen ?? (atBottom() ? sections.at(-1)?.id : (sections.find((s) => visible.has(s.id))?.id ?? null))

if ('IntersectionObserver' in window && sections.length) {
  // A seção "atual" é a que cruza a faixa logo abaixo do topo.
  const spy = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) visible.add(e.target.id)
        else visible.delete(e.target.id)
      }
      setActive(pickActive())
    },
    { rootMargin: '-35% 0px -55% 0px' },
  )
  for (const s of sections) spy.observe(s)
  addEventListener('scroll', () => atBottom() && setActive(pickActive()), { passive: true })
}
// O traço só ganha transição depois da primeira posição, para não deslizar do canto ao abrir.
requestAnimationFrame(() => requestAnimationFrame(() => indicator?.classList.add('is-ready')))
addEventListener('resize', () =>
  setActive(
    navLinks
      .find((a) => a.hasAttribute('aria-current'))
      ?.getAttribute('href')
      .slice(1),
  ),
)

// Revelar ao rolar: cada bloco sobe e aparece uma vez; filhos de uma lista entram escalonados.
const html = document.documentElement
if (html.classList.contains('reveal')) {
  for (const list of document.querySelectorAll('[data-reveal-children]')) {
    for (const [i, child] of [...list.children].entries()) child.style.setProperty('--delay', `${i * 60}ms`)
  }
  const reveal = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        e.target.classList.add('is-in')
        reveal.unobserve(e.target)
      }
    },
    { rootMargin: '0px 0px -10% 0px', threshold: 0.12 },
  )
  for (const el of document.querySelectorAll('[data-reveal], [data-reveal-children]')) reveal.observe(el)
  html.classList.add('reveal-ready')
}
