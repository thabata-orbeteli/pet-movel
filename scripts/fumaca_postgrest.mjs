// Teste de fumaça do PostgREST (R48): roda cada `.from('tabela').select('…')` de web/src/dados/*.ts contra o
// /rest/v1 do Supabase local e falha se alguma resposta não for 200 (ex.: PGRST201, recurso embutido ambíguo).
// Uso (no Actions, depois de `supabase start`): API_URL=… SERVICE_ROLE_KEY=… node scripts/fumaca_postgrest.mjs
// Com --listar, só mostra as consultas encontradas (não precisa de banco).
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const pasta = join(raiz, 'web', 'src', 'dados')

/** Consultas do front: { arquivo, tabela, select }. `${…}` vira `id` (são listas de colunas simples). */
export function consultas() {
  const lista = []
  for (const nome of readdirSync(pasta).filter((n) => n.endsWith('.ts') && !n.endsWith('.test.ts'))) {
    const texto = readFileSync(join(pasta, nome), 'utf8')
    const re = /\.select\(\s*(['`])([\s\S]*?)\1/g
    let m
    while ((m = re.exec(texto))) {
      const antes = texto.slice(Math.max(0, m.index - 500), m.index)
      const froms = [...antes.matchAll(/\.from\(\s*'([a-z_]+)'\s*\)/g)]
      if (froms.length === 0) continue // select depois de insert/update/rpc sem from perto
      const tabela = froms[froms.length - 1][1]
      const select = m[2].replace(/\$\{[^}]*\}/g, 'id').replace(/\s+/g, ' ').trim()
      lista.push({ arquivo: nome, tabela, select })
    }
  }
  // filtros em recurso embutido usados pelo front
  lista.push({
    arquivo: 'semana.ts (filtro)', tabela: 'comissao',
    select: 'id, atendimento!inner(data, situacao)',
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
