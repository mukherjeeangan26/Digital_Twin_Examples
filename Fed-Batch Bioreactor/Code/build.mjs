import * as esbuild from 'esbuild';
import fs from 'fs';

// Strip the non-woff2 font sources from the KaTeX stylesheet: the woff2 files are inlined as data URLs
// by the loader below, and the woff/ttf copies would double the size of the page for no benefit.
const katexCss = fs
  .readFileSync('node_modules/katex/dist/katex.min.css', 'utf8')
  .replace(/,url\(fonts\/[^)]+\.woff\) format\("woff"\),url\(fonts\/[^)]+\.ttf\) format\("truetype"\)/g, '');
fs.writeFileSync('node_modules/katex/dist/katex.slim.css', katexCss);
const styleIn = fs.readFileSync('src/style.css', 'utf8').replace("@import 'katex/dist/katex.min.css';", "@import 'katex/dist/katex.slim.css';");
fs.writeFileSync('src/_style.css', styleIn);

const cssOut = await esbuild.build({ entryPoints: ['src/_style.css'], bundle: true, minify: true, write: false, loader: { '.woff2': 'dataurl' } });
const jsOut = await esbuild.build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'esm', write: false, target: 'es2020', legalComments: 'none' });

const js = jsOut.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = cssOut.outputFiles[0].text;
const body = fs.readFileSync('src/body.html', 'utf8');
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Fed-Batch Penicillin Bioreactor Digital Twin</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Red+Hat+Display:wght@500;700;800&family=Red+Hat+Mono:wght@500;600&family=Red+Hat+Text:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>${css}</style>
</head>
<body>
${body}
<script type="module">${js}</script>
</body>
</html>`;
// the published page sits one level up, next to the README
fs.writeFileSync('../Fed-Batch Penicillin Bioreactor Digital Twin.html', html);
console.log('size', (html.length / 1024).toFixed(0), 'KB');
