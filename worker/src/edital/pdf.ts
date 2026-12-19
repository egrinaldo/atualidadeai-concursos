/**
 * Texto do PDF do edital (pdfjs-dist, puro JavaScript — sem serviços externos).
 * Reconstrói as linhas pela posição vertical dos trechos, para manter títulos e itens separados.
 */
export async function pdfText(data: Uint8Array, opts: { maxPages?: number } = {}): Promise<{ text: string; pages: number }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = pdfjs.getDocument({ data, useSystemFonts: false, disableFontFace: true, verbosity: 0 })
  const doc = await task.promise
  const total = doc.numPages
  const limit = Math.min(total, opts.maxPages ?? 400)
  const out: string[] = []
  for (let p = 1; p <= limit; p++) {
    const page = await doc.getPage(p)
    const content = await page.getTextContent()
    let lastY: number | null = null
    let line = ''
    const lines: string[] = []
    for (const it of content.items as { str?: string; transform?: number[]; hasEOL?: boolean }[]) {
      if (typeof it.str !== 'string') continue
      const y: number | null = it.transform ? Math.round(it.transform[5]) : lastY
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && line.trim()) {
        lines.push(line.trim())
        line = ''
      }
      line += (line && !line.endsWith(' ') && !it.str.startsWith(' ') ? ' ' : '') + it.str
      lastY = y
      if (it.hasEOL && line.trim()) {
        lines.push(line.trim())
        line = ''
      }
    }
    if (line.trim()) lines.push(line.trim())
    out.push(lines.join('\n'))
    page.cleanup()
  }
  await task.destroy()
  return { text: normalizeText(out.join('\n\n')), pages: total }
}

export function normalizeText(t: string): string {
  return t
    .replace(/­/g, '') // hífen opcional
    .replace(/[ \t ]+/g, ' ')
    .replace(/-\n(?=[a-zà-ú])/g, '') // palavra quebrada no fim da linha
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
