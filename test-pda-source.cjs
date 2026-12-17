// Release gate: run with node test-pda-source.cjs [path/to/userscript.js]
const fs = require('node:fs');
const vm = require('node:vm');
const file = process.argv[2] || __dirname + '/Renegade-HQ.user.js';
const source = fs.readFileSync(file, 'utf8');
const smartQuotes = /[\u2018\u2019\u201c\u201d]/g;
const offenders = [...source.matchAll(smartQuotes)].map(m => source.slice(0, m.index).split('\n').length);
new vm.Script(source, {filename:file});
if (offenders.length) throw new Error('PDA release guard: smart quotes at lines ' + offenders.join(', '));
new vm.Script(source.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"'), {filename:file + ' (quote-normalization simulation)'});
console.log('Whole-source syntax and smart-quote release guard passed.');
