import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import vm from 'node:vm';

function fail(message) {
  console.error(message);
  process.exit(1);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

for (const file of ['src/boot/theme.js', 'src/app/main.js', 'sw.js']) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) fail(result.stderr || `sintaxe inválida em ${file}`);
}

const html = fs.readFileSync('index.html', 'utf8');
const css = fs.readFileSync('src/styles/app.css', 'utf8');
const app = fs.readFileSync('src/app/main.js', 'utf8');

assert(html.includes('href="./src/styles/app.css"'), 'index.html não aponta para o CSS');
assert(html.includes('src="./src/boot/theme.js"'), 'index.html não aponta para o script de tema');
assert(html.includes('src="./src/app/main.js"'), 'index.html não aponta para o app');
assert(!html.includes('<style'), 'o CSS voltou para dentro do HTML');
assert(!html.includes("const KEY = 'planejador-financeiro-v1'"), 'o app voltou para dentro do HTML');
assert(!/type=["']module["']/.test(html), 'os scripts precisam continuar clássicos, no mesmo escopo');
assert(css.startsWith(':root{'), 'CSS principal ausente');
assert(app.startsWith("const KEY = 'planejador-financeiro-v1';"), 'app principal ausente');

for (const id of ['month', 'listIn', 'listOut', 'cardIn', 'cardOut', 'toast', 'btnSettings', 'chatView', 'unboxOverlay']) {
  assert(html.includes(`id="${id}"`), `falta o elemento #${id} no HTML`);
}

const cut = app.indexOf('\nfunction mk(');
assert(cut > 0, 'não achei o limite das funções puras');
const sandbox = vm.runInNewContext(`${app.slice(0, cut)}
;({ normalizeRepeatRule, formatRepeatBadge, formatRepeatSummary, deduplicateFixedItems, norm, brl });`, {});

const monthly = sandbox.normalizeRepeatRule(null, '2026-03-10', true);
assert(monthly && monthly.freq === 'monthly' && monthly.anchorDate === '2026-03-10', 'regra mensal legada');

const custom = sandbox.normalizeRepeatRule({
  freq: 'custom',
  unit: 'week',
  interval: 2,
  daysOfWeek: [1, 3, 1, 9]
}, '2026-03-10', false);
assert(custom.interval === 2 && custom.daysOfWeek.join(',') === '1,3', 'dias da semana da recorrência');
assert(sandbox.formatRepeatBadge({ freq: 'weekly' }) === 'Semanal', 'selo semanal');
assert(sandbox.formatRepeatBadge({ freq: 'custom', unit: 'week', interval: 2, daysOfWeek: [1] }) === 'Quinzenal', 'selo quinzenal');
assert(sandbox.formatRepeatSummary(null) === 'Não se repete', 'resumo sem repetição');

const dupes = [
  { id: 'a', kind: 'out', type: 'deb', desc: 'Aluguel', val: 10, date: '2026-03-01', fixed: true, paid: false },
  { id: 'b', kind: 'out', type: 'deb', desc: 'Aluguel', val: 10, date: '2026-03-01', fixed: true, paid: true }
];
assert(sandbox.deduplicateFixedItems(dupes) && dupes.length === 1 && dupes[0].id === 'b', 'deduplicação de recorrentes');

const rounded = sandbox.norm([{ id: 'x', val: '10.126', date: '2026-01-02', desc: 'Café' }])[0];
assert(rounded.kind === 'out' && rounded.type === 'deb' && rounded.val === 10.13, 'normalização de valor');

const installment = sandbox.norm([{
  id: 'i',
  kind: 'out',
  type: 'cred',
  val: 50,
  date: '2026-02-01',
  instTot: 3,
  instCur: 1,
  fixed: true,
  cardId: 'c1',
  purchaseDate: '2026-02-01'
}])[0];
assert(!installment.fixed && !installment.repeat && installment.instTot === 3 && installment.cardId === 'c1', 'parcelamento não vira recorrência');

const money = sandbox.brl(10.5);
assert(money.includes('10,50') && money.includes('R$'), `moeda inesperada: ${money}`);

console.log('ok: sintaxe, estrutura e regras de recorrência');
