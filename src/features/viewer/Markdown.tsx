/**
 * Prévia de Markdown. O react-markdown não usa HTML cru: tags do arquivo aparecem como texto. Links
 * http(s) abrem pelo Termo, os relativos abrem no visualizador; imagens viram o texto alternativo.
 */
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { openLink } from '../browser/links'
import { folderOf } from './files'
import { openViewer } from './store'

export default function Markdown({ path, text }: { path: string; text: string }) {
  const follow = (href: string, choose: boolean) => {
    if (/^https?:\/\//i.test(href)) return openLink(href, choose)
    // Âncoras e outros esquemas (mailto:, file:) não fazem nada.
    if (href.startsWith('#') || /^[a-z][a-z0-9+.-]+:/i.test(href)) return
    const file = href.split(/[?#]/)[0]
    openViewer({ path: decodeURIComponent(file), cwd: folderOf(path) })
  }
  return (
    <div className="termo-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a
              href={href}
              title={href}
              onClick={(e) => {
                e.preventDefault()
                if (href) follow(href, e.ctrlKey || e.metaKey)
              }}
              onAuxClick={(e) => e.preventDefault()}
            >
              {children}
            </a>
          ),
          img: ({ alt }) => <span className="text-muted">[imagem{alt ? `: ${alt}` : ''}]</span>,
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
}
