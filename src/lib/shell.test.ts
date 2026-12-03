import { describe, expect, test } from 'bun:test'
import { cdCommand, familyOfShell, isPowerShell, quoteArg, unixPath } from './shell'

describe('quoteArg', () => {
  test('nomes simples vão sem aspas', () => {
    expect(quoteArg('--fix', 'pwsh')).toBe('--fix')
    expect(quoteArg('test:web', 'bash')).toBe('test:web')
    expect(quoteArg('a\\b', 'cmd')).toBe('a\\b')
  })

  test('cada shell com o seu jeito de citar', () => {
    expect(quoteArg("it's ok", 'pwsh')).toBe("'it''s ok'")
    expect(quoteArg('$(rm)', 'powershell')).toBe("'$(rm)'")
    expect(quoteArg("it's ok", 'bash')).toBe(`'it'\\''s ok'`)
    expect(quoteArg('`x`', 'wsl')).toBe("'`x`'")
    expect(quoteArg('a b', 'cmd')).toBe('"a b"')
  })

  test('@ no começo é splatting no PowerShell: vai citado', () => {
    expect(quoteArg('@scope/x', 'pwsh')).toBe("'@scope/x'")
    expect(quoteArg('@scope/x', 'bash')).toBe('@scope/x')
  })

  test('always cita mesmo o que não precisa', () => {
    expect(quoteArg('dev', 'pwsh', true)).toBe("'dev'")
    expect(quoteArg('dev', 'cmd', true)).toBe('"dev"')
  })

  test('recusa o que não dá para citar com segurança', () => {
    expect(quoteArg('a\nb', 'pwsh')).toBeNull()
    expect(quoteArg('a\0b', 'bash')).toBeNull()
    expect(quoteArg('a"b', 'cmd')).toBeNull()
    expect(quoteArg('%PATH%', 'cmd')).toBeNull()
    expect(quoteArg('oi!', 'cmd')).toBeNull()
  })
})

describe('cdCommand', () => {
  test('PowerShell usa -LiteralPath e escapa a aspa', () => {
    expect(cdCommand('D:\\estudos\\termo')).toBe("Set-Location -LiteralPath 'D:\\estudos\\termo'")
    expect(cdCommand("C:\\it's [x]", 'powershell')).toBe("Set-Location -LiteralPath 'C:\\it''s [x]'")
  })

  test('cmd troca de unidade junto', () => {
    expect(cdCommand('D:\\a b', 'cmd')).toBe('cd /d "D:\\a b"')
    expect(cdCommand('D:\\100%', 'cmd')).toBeNull()
  })

  test('bash e WSL recebem o caminho convertido', () => {
    expect(cdCommand('C:\\Users\\Ana', 'bash')).toBe("cd '/c/Users/Ana'")
    expect(cdCommand("C:\\O'Brien", 'wsl')).toBe(`cd '/mnt/c/O'\\''Brien'`)
  })
})

test('unixPath', () => {
  expect(unixPath('D:\\b\\c.png', '/')).toBe('/d/b/c.png')
  expect(unixPath('relativo\\x', '/mnt/')).toBe('relativo/x')
})

test('familyOfShell e isPowerShell', () => {
  expect(['pwsh', 'cmd', 'wsl:Ubuntu', 'ssh:h', 'auto', 'bash'].map(familyOfShell)).toEqual([
    'pwsh',
    'cmd',
    'wsl',
    null,
    'pwsh',
    'bash',
  ])
  expect(isPowerShell('powershell')).toBe(true)
  expect(isPowerShell('bash')).toBe(false)
  expect(isPowerShell(null)).toBe(false)
})
