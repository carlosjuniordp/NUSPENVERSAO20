// Gera a cópia da versão 2.0 que funciona sem internet: um arquivo só, feito a partir do index.html.
//
// Rode sempre que o index.html mudar, a partir de uma pasta fora do repositório:
//   npm install --omit=optional --ignore-scripts tailwindcss@3.4.17 pdfjs-dist@3.11.174 html2pdf.js@0.10.1 @fontsource-variable/dm-sans@5.3.1 @fontsource-variable/source-serif-4@5.3.2
//   node <repositório>/offline/gerar.mjs
//
// Depois, envie ao GitHub o index.html e a pasta offline/ juntos.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const NOME = 'NUSPEN_CALC_INDULTO_COMUTACAO_2.0.html';
const SITE = 'https://carlosjuniordp.github.io/NUSPENVERSAO20/';

const pasta = path.dirname(fileURLToPath(import.meta.url));
const requerer = createRequire(path.join(process.cwd(), 'gerar.js'));
const biblioteca = (...caminho) => fs.readFileSync(path.join(process.cwd(), 'node_modules', ...caminho));

const original = fs.readFileSync(path.join(pasta, '..', 'index.html'));
let html = original.toString('utf8');

// Troca um único trecho do index.html. Se ele mudou de forma, para aqui em vez de gerar uma cópia quebrada.
function trocar(nome, trecho, novo) {
  const achados = html.match(new RegExp(trecho.source, 'g')) || [];
  if (achados.length !== 1) throw new Error(`${nome}: esperava 1 trecho no index.html e achei ${achados.length}`);
  html = html.replace(trecho, () => novo);
}

// Na cópia, o botão de baixar dá lugar ao endereço da versão mais recente
trocar('botão de baixar', /<p id="baixar-app"[\s\S]*?<\/p>/,
  `<p class="text-center text-[11px] text-ink-500 leading-relaxed no-print">Cópia para uso sem internet. A versão mais recente fica em <a href="${SITE}" class="font-semibold text-brand-800 underline">${SITE.replace(/^https:\/\/|\/$/g, '')}</a>.</p>`);

// Estilos: as mesmas classes que o Tailwind gera no navegador, já prontas
const configuracao = html.match(/tailwind\.config = (\{[\s\S]*?\})\s*<\/script>/);
if (!configuracao) throw new Error('configuração do Tailwind não encontrada no index.html');
const tailwind = requerer('tailwindcss')({
  ...new Function(`return ${configuracao[1]}`)(),
  content: [{ raw: html, extension: 'html' }],
});
const { css: estilos } = await requerer('postcss')([tailwind])
  .process('@tailwind base;@tailwind components;@tailwind utilities;', { from: undefined });

// Fontes embutidas: só os alfabetos usados pelo app
function fontes(pacote, folha, familia, alfabetos) {
  const blocos = biblioteca('@fontsource-variable', pacote, folha).toString('utf8').split('/* ').slice(1);
  return alfabetos.map((alfabeto) => {
    const bloco = blocos.find((b) => new RegExp(`^${pacote}-${alfabeto}-(wght|opsz)-normal `).test(b));
    if (!bloco) throw new Error(`fonte ${pacote} (${alfabeto}) não encontrada`);
    return bloco.slice(bloco.indexOf('@font-face'))
      .replace(/font-family: '[^']+'/, `font-family: '${familia}'`)
      .replace(/url\(\.\/files\/([^)]+)\)/, (_, arquivo) =>
        `url(data:font/woff2;base64,${biblioteca('@fontsource-variable', pacote, 'files', arquivo).toString('base64')})`);
  }).join('');
}
const letras = fontes('dm-sans', 'wght.css', 'DM Sans', ['latin-ext', 'latin'])
  + fontes('source-serif-4', 'opsz.css', 'Source Serif 4', ['latin']);

const codigo = {
  '@@PDFJS@@': biblioteca('pdfjs-dist', 'build', 'pdf.min.js').toString('utf8'),
  '@@PDFJS_WORKER@@': biblioteca('pdfjs-dist', 'build', 'pdf.worker.min.js').toString('utf8'),
  '@@HTML2PDF@@': biblioteca('html2pdf.js', 'dist', 'html2pdf.bundle.min.js').toString('utf8'),
};

trocar('charset', /<meta charset="UTF-8">/, `<meta charset="UTF-8">
  <!--
    CÓPIA PARA USO SEM INTERNET. Não edite: este arquivo é gerado por offline/gerar.mjs a partir do index.html.
    Embutidos: pdf.js 3.11.174 (Apache-2.0), html2pdf.js 0.10.1 (MIT), estilos do Tailwind CSS 3.4.17 (MIT),
    fontes DM Sans e Source Serif 4 (SIL OFL 1.1).
  -->`);
trocar('pdf.js', /<script src="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/pdf\.js\/3\.11\.174\/pdf\.min\.js"><\/script>/,
  '<script>@@PDFJS@@</script>\n  <script>@@PDFJS_WORKER@@</script>');
trocar('html2pdf.js', /<script src="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/html2pdf\.js\/0\.10\.1\/html2pdf\.bundle\.min\.js"><\/script>/,
  '<script>@@HTML2PDF@@</script>');
trocar('Tailwind', /<script src="https:\/\/cdn\.tailwindcss\.com"><\/script>\s*/, '');
trocar('configuração do Tailwind', /<script>\s*tailwind\.config = \{[\s\S]*?<\/script>\s*/, '');
trocar('conexão com as fontes', /<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com">\s*/, '');
trocar('fontes', /<link href="https:\/\/fonts\.googleapis\.com[^>]*>/, `<style>\n${letras}  </style>`);
trocar('leitor de PDF', /pdfjsLib\.GlobalWorkerOptions\.workerSrc = '[^']*';/, '// O leitor de PDF já está embutido: nada é buscado na internet.');
trocar('fim do cabeçalho', /<\/head>/, `  <style>\n${estilos}  </style>\n</head>`);

// Nada pode ficar para carregar de fora
const externo = html.match(/<(?:script|link|img|iframe)\b[^>]*(?:src|href)="(?:https?:)?\/\/[^"]*"|@import|url\((?!data:)[^)]*\)/i);
if (externo) throw new Error(`ainda depende da internet: ${externo[0].slice(0, 120)}`);

for (const [marca, js] of Object.entries(codigo)) {
  if (/<\/script|<!--/i.test(js)) throw new Error(`${marca}: contém texto que quebraria a página`);
  html = html.replace(marca, () => js);
}

fs.writeFileSync(path.join(pasta, NOME), html);
// baixar.html compara este código com o index.html publicado e só entrega a cópia se ela corresponder a ele
fs.writeFileSync(path.join(pasta, 'origem.txt'), crypto.createHash('sha256').update(original).digest('hex') + '\n');
console.log(`${NOME}: ${(Buffer.byteLength(html) / 1e6).toFixed(1)} MB (estilos ${(estilos.length / 1e3).toFixed(0)} kB, fontes ${(letras.length / 1e3).toFixed(0)} kB)`);
