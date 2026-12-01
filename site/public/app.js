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
  } catch {
    for (const link of links) link.href = RELEASES
    meta.textContent = 'Última versão no GitHub · Windows 10/11'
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
