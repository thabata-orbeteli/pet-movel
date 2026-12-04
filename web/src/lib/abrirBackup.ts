/**
 * Abrir um backup no navegador, sem instalar nada e sem mandar nada para a internet (o Windows da Thábata bloqueia a
 * biblioteca de cifra do Python). Faz o mesmo que `scripts/backup.py decifrar`:
 *   arquivo .pmb = "PETMOVEL-BACKUP-1\n" + tamanho (2 bytes) + chave AES embrulhada com RSA-OAEP/SHA-256 + nonce (12)
 *                  + conteúdo em AES-256-GCM (com o cabeçalho como dado associado).
 * A chave privada é PEM PKCS#8, com senha (PBES2: PBKDF2 + AES-CBC, como gravam o `ssh-keygen -m PKCS8` do Windows,
 * o OpenSSL e o próprio backup.py) ou sem senha. Aceita também o .zip baixado do GitHub (Actions › Artifacts).
 * Devolve o backup.zip (esquema.dump, auth.dump, LEIA-ME.txt).
 */

const CABECALHO = new TextEncoder().encode('PETMOVEL-BACKUP-1\n')

export class ErroAbrir extends Error {}

// ---------------------------------------------------------------- DER mínimo
type No = { tag: number; ini: number; fim: number; filhos?: No[] }

function lerNo(b: Uint8Array, p: number): No & { prox: number } {
  const tag = b[p]
  let tam = b[p + 1]
  let ini = p + 2
  if (tam & 0x80) {
    const n = tam & 0x7f
    tam = 0
    for (let i = 0; i < n; i++) tam = tam * 256 + b[p + 2 + i]
    ini += n
  }
  const fim = ini + tam
  if (fim > b.length) throw new ErroAbrir('A chave privada está incompleta.')
  const no: No & { prox: number } = { tag, ini, fim, prox: fim }
  if (tag === 0x30) {
    no.filhos = []
    for (let q = ini; q < fim;) { const f = lerNo(b, q); no.filhos.push(f); q = f.prox }
  }
  return no
}

function oid(b: Uint8Array, n: No): string {
  const v = b.subarray(n.ini, n.fim)
  const partes = [Math.floor(v[0] / 40), v[0] % 40]
  let x = 0
  for (let i = 1; i < v.length; i++) {
    x = x * 128 + (v[i] & 0x7f)
    if (!(v[i] & 0x80)) { partes.push(x); x = 0 }
  }
  return partes.join('.')
}

const inteiro = (b: Uint8Array, n: No) => b.subarray(n.ini, n.fim).reduce((s, x) => s * 256 + x, 0)
const bytes = (b: Uint8Array, n: No) => b.slice(n.ini, n.fim)

const PRF: Record<string, string> = {
  '1.2.840.113549.2.7': 'SHA-1', '1.2.840.113549.2.9': 'SHA-256',
  '1.2.840.113549.2.10': 'SHA-384', '1.2.840.113549.2.11': 'SHA-512',
}
const AES_CBC: Record<string, number> = {
  '2.16.840.1.101.3.4.1.2': 16, '2.16.840.1.101.3.4.1.22': 24, '2.16.840.1.101.3.4.1.42': 32,
}

// ---------------------------------------------------------------- chave privada
function pemParaDer(pem: string): { tipo: string; der: Uint8Array } {
  const m = /-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/.exec(pem)
  if (!m) throw new ErroAbrir('Este arquivo não é a chave privada do backup (falta o "-----BEGIN … PRIVATE KEY-----").')
  const bin = atob(m[2].replace(/[^A-Za-z0-9+/=]/g, ''))
  return { tipo: m[1], der: Uint8Array.from(bin, (c) => c.charCodeAt(0)) }
}

async function pkcs8(pem: string, senha: string): Promise<Uint8Array> {
  const { tipo, der } = pemParaDer(pem)
  if (tipo === 'PRIVATE KEY') return der
  if (tipo !== 'ENCRYPTED PRIVATE KEY') {
    throw new ErroAbrir('Formato de chave não reconhecido (esperado a chave gerada para o backup).')
  }
  if (!senha) throw new ErroAbrir('Digite a senha da chave.')
  try {
    const raiz = lerNo(der, 0)
    const [alg, dados] = raiz.filhos!
    const [algOid, params] = alg.filhos!
    if (oid(der, algOid) !== '1.2.840.113549.1.5.13') throw new Error('não é PBES2')
    const [kdf, esquema] = params.filhos!
    const [kdfOid, kdfParams] = kdf.filhos!
    if (oid(der, kdfOid) !== '1.2.840.113549.1.5.12') throw new Error('não é PBKDF2')
    const [sal, iter, ...resto] = kdfParams.filhos!
    const prfNo = resto.find((n) => n.tag === 0x30)
    const hash = prfNo ? PRF[oid(der, prfNo.filhos![0])] : 'SHA-1'
    const [cifOid, iv] = esquema.filhos!
    const tam = AES_CBC[oid(der, cifOid)]
    if (!hash || !tam) throw new Error('cifra não suportada')
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits'])
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: bytes(der, sal), iterations: inteiro(der, iter), hash }, base, tam * 8)
    const chave = await crypto.subtle.importKey('raw', bits, 'AES-CBC', false, ['decrypt'])
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: bytes(der, iv) }, chave, bytes(der, dados)))
  } catch (e) {
    if (e instanceof ErroAbrir) throw e
    throw new ErroAbrir('Senha errada (ou este não é o arquivo da chave privada).')
  }
}

// ---------------------------------------------------------------- .zip do GitHub
async function tirarDoZip(z: Uint8Array): Promise<Uint8Array> {
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength)
  let fimDir = -1
  for (let p = z.length - 22; p >= Math.max(0, z.length - 65557); p--) if (v.getUint32(p, true) === 0x06054b50) { fimDir = p; break }
  if (fimDir < 0) throw new ErroAbrir('O arquivo .zip está estragado.')
  const n = v.getUint16(fimDir + 10, true)
  let p = v.getUint32(fimDir + 16, true)
  for (let i = 0; i < n; i++) {
    const metodo = v.getUint16(p + 10, true)
    const comprimido = v.getUint32(p + 20, true)
    const tamNome = v.getUint16(p + 28, true)
    const nome = new TextDecoder().decode(z.subarray(p + 46, p + 46 + tamNome))
    const local = v.getUint32(p + 42, true)
    if (nome.toLowerCase().endsWith('.pmb')) {
      const ini = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true)
      const dados = z.slice(ini, ini + comprimido)
      if (metodo === 0) return dados
      if (metodo !== 8) throw new ErroAbrir('O .zip usa uma compressão que o navegador não abre: descompacte antes.')
      const s = new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
      return new Uint8Array(await new Response(s).arrayBuffer())
    }
    p += 46 + tamNome + v.getUint16(p + 30, true) + v.getUint16(p + 32, true)
  }
  throw new ErroAbrir('O .zip não tem nenhum arquivo de backup (.pmb).')
}

// ---------------------------------------------------------------- abrir
export async function abrirBackup(arquivo: Uint8Array, chavePem: string, senha: string): Promise<Uint8Array<ArrayBuffer>> {
  if (arquivo[0] === 0x50 && arquivo[1] === 0x4b) arquivo = await tirarDoZip(arquivo)
  const h = CABECALHO.length
  if (arquivo.length < h + 2 + 12 + 16 || !CABECALHO.every((x, i) => arquivo[i] === x)) {
    throw new ErroAbrir('Este arquivo não é um backup da Studio Pet Móvel.')
  }
  const der = await pkcs8(chavePem, senha)
  let privada: CryptoKey
  try {
    privada = await crypto.subtle.importKey('pkcs8', der as Uint8Array<ArrayBuffer>, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt'])
  } catch {
    throw new ErroAbrir('Senha errada (ou este não é o arquivo da chave privada).')
  }
  const n = arquivo[h] * 256 + arquivo[h + 1]
  const embrulho = arquivo.slice(h + 2, h + 2 + n)
  const nonce = arquivo.slice(h + 2 + n, h + 14 + n)
  try {
    const segredo = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, privada, embrulho)
    const aes = await crypto.subtle.importKey('raw', segredo, 'AES-GCM', false, ['decrypt'])
    return new Uint8Array(await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: nonce, additionalData: CABECALHO }, aes, arquivo.slice(h + 14 + n)))
  } catch {
    throw new ErroAbrir('Esta chave não abre este backup (ou o arquivo foi alterado).')
  }
}
