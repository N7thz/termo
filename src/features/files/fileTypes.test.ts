import { describe, expect, test } from 'bun:test'
import { fileType, formatModified } from './fileTypes'

describe('fileType', () => {
  test('rótulo, tom e se o visualizador mostra', () => {
    expect(fileType('C:\\docs\\Relatório.PDF')).toEqual({ icon: 'text', label: 'PDF', tone: 'red', viewable: false })
    expect(fileType('dados/vendas.xlsx')).toMatchObject({ icon: 'sheet', label: 'Planilha', viewable: false })
    expect(fileType('vendas.csv')).toMatchObject({ icon: 'sheet', label: 'CSV', viewable: true })
    expect(fileType('src/App.tsx')).toMatchObject({ icon: 'code', label: 'Código TSX', viewable: true })
    expect(fileType('foto.jpeg')).toMatchObject({ icon: 'image', label: 'Imagem JPEG', viewable: true })
    expect(fileType('build.zip')).toMatchObject({ icon: 'archive', label: 'Compactado ZIP' })
    expect(fileType('setup.exe')).toMatchObject({ icon: 'run', label: 'Programa', tone: 'red' })
    expect(fileType('deploy.ps1')).toMatchObject({ icon: 'run', label: 'Script PS1' })
  })

  test('sem extensão conhecida', () => {
    expect(fileType('Dockerfile')).toMatchObject({ icon: 'config', viewable: true })
    expect(fileType('.env.local')).toMatchObject({ icon: 'config', viewable: true })
    expect(fileType('dados.bin')).toEqual({ icon: 'file', label: 'Arquivo BIN', tone: 'muted', viewable: false })
    expect(fileType('.bashrc')).toMatchObject({ label: 'Arquivo', viewable: false })
  })
})

describe('formatModified', () => {
  const now = new Date(2026, 11, 8, 18, 30)
  test('hoje, ontem, este ano e outro ano', () => {
    expect(formatModified(new Date(2026, 11, 8, 9, 5).getTime(), now)).toBe('hoje às 09:05')
    expect(formatModified(new Date(2026, 11, 7, 23, 59).getTime(), now)).toBe('ontem às 23:59')
    expect(formatModified(new Date(2026, 10, 12).getTime(), now)).toMatch(/^12 de nov/)
    expect(formatModified(new Date(2025, 2, 3).getTime(), now)).toMatch(/2025/)
  })
})
