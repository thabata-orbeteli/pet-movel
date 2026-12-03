// Teste de fumaça do PostgREST (R48): roda cada `.from('tabela').select('…')` de web/src/dados/*.ts contra o
// /rest/v1 do Supabase local e falha se alguma resposta não for 200 (ex.: PGRST201, recurso embutido ambíguo).
// Uso (no Actions, depois de `supabase start`): API_URL=… SERVICE_ROLE_KEY=… node scripts/fumaca_postgrest.mjs
// Com --listar, só mostra as consultas encontradas (não precisa de banco).
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const pasta = join(raiz, 'web', 'src', 'dados')

/** Valor de uma expressão de texto do arquivo: literais '…' e `…` somados com +, e constantes do mesmo arquivo. */
function avaliar(expr, texto, fundo = 0) {
  if (fundo > 5) return null
  let resto = expr.trim()
  let saida = ''
  while (resto) {
    let m
    if ((m = /^'((?:[^'\\]|\\.)*)'/.exec(resto)) || (m = /^`([^`]*)`/.exec(resto))) {
      saida += m[1].replace(/\$\{\s*([A-Za-z_]\w*)\s*\}/g, (_, nome) => constante(nome, texto, fundo) ?? 'id')
    } else if ((m = /^([A-Za-z_]\w*)/.exec(resto))) {
      const v = constante(m[1], texto, fundo)
      if (v === null) return null
      saida += v
    } else {
      return null
    }
    resto = resto.slice(m[0].length).trim()
    if (resto.startsWith('+')) resto = resto.slice(1).trim()
    else if (resto) return null
  }
  return saida
}
function constante(nome, texto, fundo) {
  const m = new RegExp(`const ${nome}\\s*=\\s*([\\s\\S]*?)\\n(?=\\S|\\n)`).exec(texto)
  return m ? avaliar(m[1].trim().replace(/[;,]$/, ''), texto, fundo + 1) : null
}
/** Argumento de .select( até o parêntese que fecha (fora de textos). */
function argumento(texto, ini) {
  let d = 1, i = ini, aspas = null
  for (; i < texto.length && d > 0; i++) {
    const c = texto[i]
    if (aspas) { if (c === aspas && texto[i - 1] !== '\\') aspas = null; continue }
    if (c === "'" || c === '`') aspas = c
    else if (c === '(') d++
    else if (c === ')') d--
  }
  return texto.slice(ini, i - 1)
}

/** Consultas do front: { arquivo, tabela, select }. Select que não dá para ler sem rodar o código falha aqui. */
export function consultas() {
  const lista = []
  for (const nome of readdirSync(pasta).filter((n) => n.endsWith('.ts') && !n.endsWith('.test.ts'))) {
    const texto = readFileSync(join(pasta, nome), 'utf8')
    const re = /\.select\(/g
    let m
    while ((m = re.exec(texto))) {
      const antes = texto.slice(Math.max(0, m.index - 500), m.index)
      const froms = [...antes.matchAll(/\.from\(\s*'([a-z_]+)'\s*\)/g)]
      if (froms.length === 0) continue // select depois de insert/update/rpc sem from perto
      const arg = argumento(texto, m.index + m[0].length).split(/,\s*\{/)[0].trim().replace(/,\s*$/, '')
      if (!arg) continue
      const valor = avaliar(arg, texto)
      if (valor === null) throw new Error(`${nome}: não consegui ler o select ${arg.slice(0, 80)}`)
      lista.push({ arquivo: nome, tabela: froms[froms.length - 1][1], select: valor.replace(/\s+/g, ' ').trim() })
    }
  }
  // filtros em recurso embutido usados pelo front
  lista.push({
    arquivo: 'semana.ts (filtro)', tabela: 'comissao',
    select: 'id, atendimento!comissao_atendimento_id_fkey!inner(data, situacao)',
    extra: '&atendimento.situacao=eq.finalizado&atendimento.data=gte.2026-01-01&atendimento.data=lte.2026-12-31',
  })
  return lista
}

async function main() {
  const lista = consultas()
  if (process.argv.includes('--listar')) {
    for (const c of lista) console.log(`${c.arquivo}: ${c.tabela} ← ${c.select}`)
    console.log(`${lista.length} consultas`)
    return
  }
  const api = process.env.API_URL
  const chave = process.env.SERVICE_ROLE_KEY
  if (!api || !chave) {
    console.error('Faltam API_URL e SERVICE_ROLE_KEY (saída de `npx supabase status -o env`).')
    process.exit(2)
  }
  const falhas = []
  for (const c of lista) {
    const url = `${api}/rest/v1/${c.tabela}?select=${encodeURIComponent(c.select)}&limit=1${c.extra ?? ''}`
    const r = await fetch(url, { headers: { apikey: chave, Authorization: `Bearer ${chave}` } })
    if (r.status !== 200) falhas.push(`${c.arquivo}: ${c.tabela} ← ${c.select}\n   ${r.status} ${(await r.text()).slice(0, 300)}`)
  }
  console.log(`${lista.length} consultas, ${falhas.length} com erro`)
  for (const f of falhas) console.log(`✗ ${f}`)
  if (falhas.length) process.exit(1)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main()
