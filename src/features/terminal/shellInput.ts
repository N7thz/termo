/** Bytes que o Termo manda para a linha do shell. */

/** Apaga o que foi digitado: End (vai para o fim da linha) + um Backspace por caractere. */
export const eraseInput = (typed: string) => `\x1b[F${'\x7f'.repeat(typed.length)}`

/** Várias linhas vão uma por vez, cada uma com Enter: o PSReadLine continua sozinho blocos e strings abertas. */
export const asTypedLines = (text: string) => `${text.split(/\r?\n/).join('\r')}\r`
