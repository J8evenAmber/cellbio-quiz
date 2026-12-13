// Dev-only end-to-end check: real server.py + headless Chrome over CDP.
// Run: node tests/e2e/run.mjs   (needs Google Chrome and python3; not part of `node --test`)
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, chmodSync, writeFileSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tmp = mkdtempSync(join(tmpdir(), 'cellbio-e2e-'));
const procs = [];
let failures = 0;

function freePort() {
  return new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
}
function check(name, ok, detail) {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${!ok && detail !== undefined ? '  -> ' + JSON.stringify(detail) : ''}`);
}
async function waitFor(fn, ms = 6000) {
  const end = Date.now() + ms;
  for (;;) {
    let v; try { v = await fn(); } catch { v = false; }
    if (v) return v;
    if (Date.now() > end) return false;
    await sleep(60);
  }
}
function cleanup() {
  for (const p of procs) { try { p.kill('SIGKILL'); } catch {} }
  try { rmSync(tmp, { recursive: true, force: true }); } catch {}
}
process.on('exit', cleanup);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { cleanup(); process.exit(130); });

// ---- server ----
const port = await freePort();
const url = `http://127.0.0.1:${port}/`;
const server = spawn('python3', ['server.py', String(port)], {
  cwd: ROOT, stdio: 'ignore', env: { ...process.env, CELLBIO_SAVE_PATH: join(tmp, 'progress.json') } });
procs.push(server);
if (!await waitFor(async () => (await fetch(url + 'api/progress')).ok, 8000)) { console.log('FAIL server did not start'); process.exit(1); }

// ---- browser / page helpers ----
async function launchBrowser() {
  const dport = await freePort();
  const proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${dport}`, '--window-size=1300,1000',
    '--no-first-run', '--no-default-browser-check', `--user-data-dir=${mkdtempSync(join(tmp, 'chr-'))}`, 'about:blank'], { stdio: 'ignore' });
  procs.push(proc);
  const base = `http://127.0.0.1:${dport}`;
  const tabs = await waitFor(async () => (await (await fetch(base + '/json')).json()).filter(t => t.type === 'page'), 15000);
  if (!tabs || !tabs.length) throw new Error('Chrome did not start');
  return { proc, base, first: tabs[0], used: false };
}
async function openPage(b) {
  let tab;
  if (!b.used) { tab = b.first; b.used = true; }
  else tab = await (await fetch(b.base + '/json/new?about:blank', { method: 'PUT' })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(r => { ws.onopen = r; });
  let id = 0; const pending = {};
  const page = { errors: [], puts: 0, listeners: [] };
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id && pending[d.id]) { pending[d.id](d); delete pending[d.id]; }
    if (d.method === 'Runtime.exceptionThrown') page.errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') page.errors.push(d.params.args.map(a => a.value ?? a.description).join(' '));
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') page.errors.push(d.params.entry.text + ' ' + (d.params.entry.url || ''));
    page.listeners.forEach(f => f(d));
    if (d.method === 'Network.requestWillBeSent' && d.params.request.method === 'PUT') page.puts++;
  };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  for (const d of ['Runtime', 'Log', 'Page', 'Network']) await send(d + '.enable');
  page.send = send;
  page.ev = async expr => {
    const r = (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result;
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  page.goto = async u => { await send('Page.navigate', { url: u }); await waitFor(() => page.ev(`!!document.querySelector('h1')`)); };
  page.until = (expr, ms) => waitFor(() => page.ev(expr), ms);
  page.text = sel => page.ev(`(document.querySelector(${JSON.stringify(sel)})||{}).textContent||''`);
  page.clickBtn = (label, exact = true) => page.ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>${exact ? `b.textContent.trim()===` : `b.textContent.trim().startsWith(`}${JSON.stringify(label)}${exact ? '' : ')'});if(!b)return false;b.click();return true})()`);
  page.close = () => { try { ws.close(); } catch {} };
  return page;
}
const qtext = p => p.text('.qtext');
// Answer the current MC question right or wrong, using the page's own data.
const answerMC = (p, right) => p.ev(`(()=>{
  const item = window.QUIZ_MC.find(m => m.q === document.querySelector('.qtext').textContent);
  const target = ${right} ? item.options[item.answer] : item.options[(item.answer + 1) % 4];
  const b = [...document.querySelectorAll('.choice')].find(b => b.lastElementChild.textContent === target);
  b.click(); return item.id; })()`);
const navSquare = (p, n) => p.ev(`(()=>{const s=document.querySelectorAll('#nav .sq')[${n - 1}]; s.click(); return true})()`);
// After a resume, square 1 is green (correct) and square 2 is red (wrong).
const navMarksKept = p => p.ev(`document.querySelectorAll('#nav .sq')[0].classList.contains('correct') && document.querySelectorAll('#nav .sq')[1].classList.contains('wrong')`);
// Real CDP input (not JS .click()): a mouse click at the centre of the nth element matching sel.
const realClick = async (p, sel, n = 0) => {
  const pt = await p.ev(`(()=>{const r=document.querySelectorAll(${JSON.stringify(sel)})[${n}].getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
  await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
};
const realKey = async (p, k, code, vk) => {
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, text: k.length === 1 ? k : undefined });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
};
// Translation only, no shuffle (5 MC then 1 diagram).
const pickTranslation = p => p.ev(`(()=>{[...document.querySelectorAll('button.link')].find(b=>b.textContent==='None').click();
  [...document.querySelectorAll('.topics label')].find(l=>l.textContent.startsWith('Translation')).querySelector('input').click();
  [...document.querySelectorAll('.opts label')].find(l=>l.textContent.startsWith('Shuffle')).querySelector('input').click();})()`);
const homeResume = p => p.ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.startsWith('Resume'));return b?b.textContent.trim():''})()`);

let b1, b2;
try {
  // ---- 1. answer 2 MC questions (one wrong) ----
  b1 = await launchBrowser();
  const a = await openPage(b1);
  await a.goto(url);
  check('home loads, no banner', await a.until(`!!document.querySelector('.topics') && !document.querySelector('#banner:not([hidden])')`));
  // Translation only, no shuffle => 5 MC then 1 diagram, in data order
  await a.ev(`(()=>{[...document.querySelectorAll('button.link')].find(b=>b.textContent==='None').click()})()`);
  await a.ev(`(()=>{[...document.querySelectorAll('.topics label')].find(l=>l.textContent.startsWith('Translation')).querySelector('input').click();
    [...document.querySelectorAll('.opts label')].find(l=>l.textContent.startsWith('Shuffle')).querySelector('input').click();})()`);
  await a.clickBtn('Start');
  await a.until(`!!document.querySelector('.choice')`);
  const total = await a.ev(`document.querySelectorAll('#nav .sq').length`);
  check('navigator has one square per item (6)', total === 6, total);
  const q1 = await qtext(a);
  await answerMC(a, true);
  await a.until(`document.querySelector('.explain')`);
  await a.clickBtn('Next', false);
  await a.until(`document.querySelector('.qtext').textContent !== ${JSON.stringify(q1)}`);
  const wrongId = await answerMC(a, false);
  await a.until(`document.querySelector('.whywrong')`);
  const why = await a.text('.whywrong'), expl = await a.text('.explain');
  const item = await a.ev(`window.QUIZ_MC.find(m=>m.id===${JSON.stringify(wrongId)})`);
  check('why-wrong line shown for the picked option', why.startsWith('Why not ') && why.includes(item.whyWrong[(item.answer + 1) % 4]), why);
  check('explanation shows the correct answer, text and slide', expl.includes(item.options[item.answer]) && expl.includes(item.explain) && expl.includes(`slide ${item.slide}`), expl);
  const nav = await a.ev(`({g:document.querySelectorAll('#nav .sq.correct').length, r:document.querySelectorAll('#nav .sq.wrong').length})`);
  check('navigator shows one green and one red', nav.g === 1 && nav.r === 1, nav);

  // ---- 2. Previous -> locked review ----
  await a.clickBtn('← Previous');
  await a.until(`document.querySelector('.qtext').textContent === ${JSON.stringify(q1)}`);
  const rev = await a.ev(`({dis:[...document.querySelectorAll('.choice')].every(b=>b.disabled), ex:!!document.querySelector('.explain'), ww:!!document.querySelector('.whywrong')})`);
  check('Previous shows locked review with explanation', rev.dis && rev.ex && !rev.ww, rev);

  // ---- 3. navigator jump ----
  await navSquare(a, 5);
  const q5 = await a.until(`document.getElementById('progress-label').textContent.startsWith('5 ')`);
  check('navigator square 5 jumps to question 5', !!q5);

  // ---- 4. Save & exit -> Resume ----
  await a.clickBtn('Save & exit');
  const label = await a.until(`[...document.querySelectorAll('button')].some(b=>b.textContent.startsWith('Resume'))`) && await homeResume(a);
  check('home shows Resume (question 5 of 6, 2 answered)', label === 'Resume (question 5 of 6, 2 answered)', label);
  const onDisk = await waitFor(async () => (await (await fetch(url + 'api/progress')).json()).run?.index === 4);
  check('save file on disk records the current question', !!onDisk);
  a.close(); b1.proc.kill('SIGKILL');

  // ---- 5. fresh browser, still resumable ----
  b2 = await launchBrowser();
  const p = await openPage(b2);
  await p.goto(url);
  await p.until(`[...document.querySelectorAll('button')].some(b=>b.textContent.startsWith('Resume'))`);
  check('fresh browser still shows Resume (save is on disk)', (await homeResume(p)) === 'Resume (question 5 of 6, 2 answered)', await homeResume(p));

  // ---- 6. resume at 5, answer the diagram with one wrong pick ----
  await p.clickBtn('Resume', false);
  await p.until(`!!document.querySelector('.qtext')`);
  const at5 = await p.text('#progress-label');
  check('Resume lands on question 5', at5.startsWith('5 '), at5);
  check('resumed navigator keeps green and red marks', await navMarksKept(p));
  await navSquare(p, 6);
  await p.until(`document.querySelectorAll('.blank select').length > 0`);
  await p.ev(`(()=>{const d=window.QUIZ_DIAGRAMS.find(d=>d.topic==='Translation'); const sels=[...document.querySelectorAll('.blank select')];
    sels.forEach((s,i)=>{ s.value = i===0 ? d.blanks[1].answer : d.blanks[i].answer; s.dispatchEvent(new Event('change')); });})()`);
  await p.clickBtn('Check');
  await p.until(`document.body.textContent.includes('You chose')`);
  const dtext = await p.ev(`document.querySelector('.blanks').textContent`);
  check('diagram shows "You chose" and "Correct:" for the wrong blank', dtext.includes('You chose') && dtext.includes('Correct:'), dtext.slice(0, 200));
  const locked = await p.ev(`[...document.querySelectorAll('.blank select')].every(s=>s.disabled)`);
  check('diagram selects lock after Check', locked);

  // ---- 6b. End, Back to topics, Clear missed keeps the saved run ----
  await p.ev(`window.__c = 0; window.confirm = () => { window.__c++; return true; }`);
  await p.clickBtn('End & see results');
  await p.until(`!!document.querySelector('.score')`);
  await p.ev(`window.__c = 0`);
  await p.clickBtn('Back to topics');
  const hb = () => p.ev(`({last:[...document.querySelectorAll('button')].some(b=>b.textContent==='View last results'), resume:[...document.querySelectorAll('button')].some(b=>b.textContent.startsWith('Resume'))})`);
  const h1 = await hb();
  check('End then Back shows View last results and no Resume', h1.last && !h1.resume, h1);
  await p.clickBtn('Retry missed', false);
  await p.until(`document.querySelectorAll('#nav .sq').length === 2`);
  check('Retry after a finished run does not confirm', await p.ev(`window.__c`) === 0);
  await p.clickBtn('Save & exit');
  await p.until(`[...document.querySelectorAll('button')].some(b=>b.textContent.startsWith('Resume'))`);
  await p.clickBtn('Clear missed list');
  const cleared = await waitFor(async () => { const j = await (await fetch(url + 'api/progress')).json(); return j.missed.length === 0 && j.run && j.run.order.length === 2 && !j.run.finished; });
  check('Clear missed list keeps the saved run on disk', !!cleared);
  const b3 = await launchBrowser();
  const p3 = await openPage(b3);
  await p3.goto(url);
  await p3.until(`!!document.querySelector('.topics')`);
  check('fresh browser after Clear still shows Resume', (await homeResume(p3)).startsWith('Resume'), await homeResume(p3));
  p3.close(); b3.proc.kill('SIGKILL');
  await p.ev(`(()=>{[...document.querySelectorAll('button.link')].find(b=>b.textContent==='None').click()})()`);
  await p.ev(`(()=>{[...document.querySelectorAll('.topics label')].find(l=>l.textContent.startsWith('Translation')).querySelector('input').click();
    [...document.querySelectorAll('.opts label')].find(l=>l.textContent.startsWith('Shuffle')).querySelector('input').click();})()`);
  await p.clickBtn('Start');
  await p.until(`document.querySelectorAll('#nav .sq').length === 6`);
  check('Start over an unfinished run confirms', await p.ev(`window.__c`) === 1);
  await answerMC(p, true);
  await waitFor(async () => (await (await fetch(url + 'api/progress')).json()).run?.order.length === 6);

  // ---- 7. stale tab -> 409 banner ----
  const bPage = await openPage(b2);
  await bPage.goto(url);
  await bPage.until(`[...document.querySelectorAll('button')].some(b=>b.textContent.startsWith('Resume'))`);
  await bPage.clickBtn('Resume', false);
  await bPage.until(`!!document.querySelector('.qtext')`);
  await navSquare(bPage, 5);
  await bPage.until(`document.querySelector('.choice:not(:disabled)')`);
  await answerMC(bPage, true);
  await bPage.until(`document.querySelectorAll('#nav .sq.correct').length >= 2`);
  await sleep(400); // let the save finish
  await navSquare(p, 5);
  await p.until(`document.querySelector('.choice:not(:disabled)')`);
  await answerMC(p, true);
  const banner = await p.until(`(()=>{const b=document.getElementById('banner');return b&&!b.hidden&&b.textContent.includes('Newer progress was saved in another window. Reload to continue.')})()`);
  check('stale tab shows the 409 banner', !!banner, await p.text('#banner'));
  check('banner has a Reload button', await p.ev(`!![...document.querySelectorAll('#banner button')].find(b=>b.textContent==='Reload')`));
  const before = await p.ev(`document.querySelectorAll('#nav .sq.correct, #nav .sq.wrong').length`);
  const pt = await p.ev(`(()=>{const r=document.querySelector('.choice').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
  await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
  await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: '1', text: '1' });
  await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: '1' });
  await sleep(300);
  const after = await p.ev(`document.querySelectorAll('#nav .sq.correct, #nav .sq.wrong').length`);
  check('quiz input is blocked after the 409 (mouse and keyboard)', before === after && await p.ev(`document.getElementById('app').inert`), [before, after]);
  const putsBefore = p.puts;
  const labelBefore = await p.text('#progress-label');
  await realClick(p, '#nav .sq', 2);
  await realClick(p, '.choice', 0);
  await realKey(p, '2', 'Digit2', 50);
  await realKey(p, 'ArrowLeft', 'ArrowLeft', 37);
  await sleep(500);
  check('real input after 409 changes nothing', (await p.text('#progress-label')) === labelBefore, [labelBefore, await p.text('#progress-label')]);
  check('no further PUTs after 409', p.puts === putsBefore, [putsBefore, p.puts]);

  // ---- 7b. keyboard: Enter on a focused button, modifier keys ----
  const kb = await openPage(b2);
  await kb.goto(url);
  await kb.ev(`window.confirm = () => true`);
  await kb.ev(`(()=>{[...document.querySelectorAll('button.link')].find(b=>b.textContent==='None').click()})()`);
  await kb.ev(`(()=>{[...document.querySelectorAll('.topics label')].find(l=>l.textContent.startsWith('Translation')).querySelector('input').click();
    [...document.querySelectorAll('.opts label')].find(l=>l.textContent.startsWith('Shuffle')).querySelector('input').click();})()`);
  await kb.clickBtn('Start');
  await kb.until(`document.querySelectorAll('#nav .sq').length === 6`);
  const key = async (type, k, modifiers = 0, extra = {}) => kb.send('Input.dispatchKeyEvent', { type, key: k, modifiers, ...extra });
  const press = async (k, modifiers = 0, extra = {}) => { await key('keyDown', k, modifiers, extra); await key('keyUp', k, modifiers); await sleep(150); };
  // modifier keys must not trigger shortcuts on an unanswered MC question
  const unanswered = () => kb.ev(`!document.querySelector('.explain') && [...document.querySelectorAll('.choice')].every(b=>!b.disabled)`);
  await press('1', 4, { code: 'Digit1', windowsVirtualKeyCode: 49 });
  await press('1', 2, { code: 'Digit1', windowsVirtualKeyCode: 49 });
  await press('2', 1, { code: 'Digit2', windowsVirtualKeyCode: 50 });
  await press('3', 8, { code: 'Digit3', windowsVirtualKeyCode: 51 });
  check('Meta/Ctrl/Alt/Shift+digit leave the question unanswered', await unanswered());
  await press('ArrowRight', 1, { code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  await press('ArrowRight', 4, { code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  await press('ArrowRight', 8, { code: 'ArrowRight', windowsVirtualKeyCode: 39 });
  check('Alt/Cmd/Shift+Arrow do not navigate', (await kb.text('#progress-label')).startsWith('1 '), await kb.text('#progress-label'));
  // lock the last (diagram) question, then Enter on the focused Save & exit button
  await navSquare(kb, 6);
  await kb.until(`document.querySelectorAll('.blank select').length > 0`);
  await kb.ev(`(()=>{const d=window.QUIZ_DIAGRAMS.find(d=>d.topic==='Translation'); [...document.querySelectorAll('.blank select')].forEach((s,i)=>{ s.value = d.blanks[i].answer; s.dispatchEvent(new Event('change')); });})()`);
  await kb.clickBtn('Check');
  await kb.until(`document.body.textContent.includes('Correct') || [...document.querySelectorAll('.blank select')].every(s=>s.disabled)`);
  await kb.ev(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Save & exit').focus()`);
  await press('Enter', 0, { code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
  const hbk = await kb.until(`[...document.querySelectorAll('button')].some(b=>b.textContent.startsWith('Resume'))`).catch(() => false);
  const hk = await kb.ev(`({last:[...document.querySelectorAll('button')].some(b=>b.textContent==='View last results'), resume:[...document.querySelectorAll('button')].some(b=>b.textContent.startsWith('Resume'))})`);
  check('Enter on focused Save & exit (locked last question) saves and shows Resume', !!hbk && hk.resume && !hk.last, hk);
  const disk = await (await fetch(url + 'api/progress')).json();
  check('run on disk is unfinished after keyboard Save & exit', !!disk.run && !disk.run.finished, disk.run && disk.run.finished);
  kb.close();

  // ---- 7c. confirmations (A15) ----
  const c = await openPage(b2);
  await c.goto(url);
  await c.ev(`window.__msgs = []; window.__ans = true; window.confirm = m => { window.__msgs.push(m); return window.__ans; }`);
  await pickTranslation(c);
  await c.clickBtn('Start');
  await c.until(`document.querySelectorAll('#nav .sq').length === 6`);
  const msgs = () => c.ev(`window.__msgs`);
  check('Start over the unfinished run asks to replace it', (await msgs()).join('|') === 'Replace your unfinished run?', await msgs());
  await c.ev(`window.__ans = false; window.__msgs = []`);
  await c.clickBtn('End & see results');
  check('End with 6 unanswered confirms with the count', (await msgs()).join('|') === 'End this run? 6 questions are unanswered.', await msgs());
  check('declining End stays on the question', await c.ev(`!document.querySelector('.score') && !!document.querySelector('.qtext')`));
  await navSquare(c, 6);
  await c.until(`document.querySelectorAll('.blank select').length > 0`);
  await c.ev(`window.__msgs = []`);
  await c.clickBtn('Check');
  check('Check with every blank empty confirms', (await msgs()).join('|') === 'Check with every blank empty? This locks the diagram as wrong.', await msgs());
  check('declining Check leaves the diagram open', await c.ev(`[...document.querySelectorAll('.blank select')].every(s=>!s.disabled)`));
  await c.ev(`window.__msgs = []`);
  await c.ev(`(()=>{const s=document.querySelector('.blank select'); s.value=s.options[1].value; s.dispatchEvent(new Event('change'));})()`);
  await c.clickBtn('Check');
  check('Check with a pick chosen does not confirm', (await msgs()).length === 0 && await c.ev(`[...document.querySelectorAll('.blank select')].every(s=>s.disabled)`), await msgs());
  await c.ev(`window.__msgs = []`);
  await c.clickBtn('End & see results');
  check('End with 5 unanswered confirms', (await msgs()).join('|') === 'End this run? 5 questions are unanswered.', await msgs());
  for (let i = 1; i <= 5; i++) { await navSquare(c, i); await c.until(`document.querySelector('.choice:not(:disabled)')`); await answerMC(c, true); await c.until(`document.querySelector('.explain')`); }
  await c.ev(`window.__msgs = []; window.__ans = false`);
  await navSquare(c, 6);
  await c.clickBtn('End & see results');
  check('End with nothing unanswered does not confirm', (await msgs()).length === 0 && await c.until(`!!document.querySelector('.score')`), await msgs());

  // ---- 7d. position is saved on navigation (A16) ----
  const b5 = await launchBrowser();
  const d = await openPage(b5);
  await d.goto(url);
  await d.ev(`window.confirm = () => true`);
  await pickTranslation(d);
  await d.clickBtn('Start');
  await d.until(`document.querySelectorAll('#nav .sq').length === 6`);
  // an unchecked diagram pick is kept within the run but cleared when a new run starts (A14)
  await navSquare(d, 6);
  await d.until(`document.querySelectorAll('.blank select').length > 0`);
  await d.ev(`(()=>{const s=document.querySelector('.blank select'); s.value=s.options[1].value; s.dispatchEvent(new Event('change'));})()`);
  await navSquare(d, 1); await navSquare(d, 6);
  check('unchecked diagram pick is kept while navigating', await d.ev(`document.querySelector('.blank select').value !== ''`));
  await d.clickBtn('Save & exit');
  await d.until(`!!document.querySelector('.topics')`);
  await d.clickBtn('Start');
  await d.until(`document.querySelectorAll('#nav .sq').length === 6`);
  await navSquare(d, 6);
  await d.until(`document.querySelectorAll('.blank select').length > 0`);
  check('unchecked diagram pick is cleared when a new run starts', await d.ev(`[...document.querySelectorAll('.blank select')].every(s=>s.value==='')`));
  await navSquare(d, 1);
  await d.clickBtn('Next', false);
  await d.clickBtn('Next', false);
  await d.clickBtn('Next', false);
  await d.until(`document.getElementById('progress-label').textContent.startsWith('4 ')`);
  const saved4 = await waitFor(async () => (await (await fetch(url + 'api/progress')).json()).run?.index === 3);
  check('navigating without answering saves the position', !!saved4);
  d.close(); b5.proc.kill('SIGKILL');
  const b6 = await launchBrowser();
  const d2 = await openPage(b6);
  await d2.goto(url);
  await d2.until(`[...document.querySelectorAll('button')].some(b=>b.textContent.startsWith('Resume'))`);
  check('fresh browser Resume says question 4', (await homeResume(d2)) === 'Resume (question 4 of 6, 0 answered)', await homeResume(d2));
  d2.close();

  // ---- 7e. server error banner (A13): a second server whose save folder is read-only ----
  const roDir = join(tmp, 'ro');
  mkdirSync(roDir); chmodSync(roDir, 0o500);
  const port2 = await freePort();
  const server2 = spawn('python3', ['server.py', String(port2)], {
    cwd: ROOT, stdio: 'ignore', env: { ...process.env, CELLBIO_SAVE_PATH: join(roDir, 'progress.json') } });
  procs.push(server2);
  const url2 = `http://127.0.0.1:${port2}/`;
  if (!await waitFor(async () => (await fetch(url2 + 'api/progress')).ok, 8000)) throw new Error('server2 did not start');
  const e = await openPage(b2);
  await e.goto(url2);
  await pickTranslation(e);
  await e.clickBtn('Start');
  await e.until(`document.querySelectorAll('#nav .sq').length === 6`);
  await answerMC(e, true);
  const errBanner = await e.until(`(()=>{const b=document.getElementById('banner');return b&&!b.hidden&&b.textContent.includes('server error 500')})()`);
  const errText = await e.text('#banner');
  check('write failure shows the server-error banner', !!errBanner && errText.includes("Progress couldn't be saved (server error 500). Your answers are still here — try Save & exit again.") && !errText.includes('start.sh'), errText);
  check('answers stay in memory after a 500', await e.ev(`document.querySelectorAll('#nav .sq.correct').length === 1`));
  // Save & exit while the save fails: stay on the question, say so, never go home as if saved.
  await realClick(e, '.actions button:nth-of-type(2)');
  const exitMsg = await e.until(`!!document.querySelector('.save-fail')`);
  await sleep(300);
  const exitText = await e.text('.save-fail');
  check('failed Save & exit stays on the question with an inline message', !!exitMsg && exitText === "Couldn't save — your answers are still here. Try Save & exit again, or keep going." && await e.ev(`!!document.querySelector('.qtext') && !document.querySelector('.topics')`), exitText);
  check('failed Save & exit keeps the error banner showing', await e.ev(`!document.getElementById('banner').hidden`));
  chmodSync(roDir, 0o700);
  await e.clickBtn('Save & exit');
  check('retrying Save & exit after the fault clears the banner', !!await e.until(`document.getElementById('banner').hidden`));

  // ---- 7f. Next on the last question ends the run like End (confirm), and saves are coalesced ----
  const g = await openPage(b2);
  await g.goto(url);
  await g.ev(`window.__msgs = []; window.__ans = true; window.confirm = m => { window.__msgs.push(m); return window.__ans; }`);
  await pickTranslation(g);
  await g.clickBtn('Start');
  await g.until(`document.querySelectorAll('#nav .sq').length === 6`);
  const gm = () => g.ev(`window.__msgs`);
  const putsBeforeNav = g.puts;
  await g.ev(`(()=>{for (let k=0;k<3;k++) for (let i=0;i<6;i++) document.querySelectorAll('#nav .sq')[i].click();})()`);
  await g.until(`document.getElementById('progress-label').textContent.startsWith('6 ')`);
  await waitFor(async () => (await (await fetch(url + 'api/progress')).json()).run?.index === 5);
  await sleep(300);
  check('18 rapid navigations send far fewer PUTs (coalesced) and the last position is saved', g.puts - putsBeforeNav <= 3, g.puts - putsBeforeNav);
  await g.ev(`window.__msgs = []; window.__ans = false`);
  await g.clickBtn('Next', false);
  check('Next on the last question confirms with the unanswered count', (await gm()).join('|') === 'End this run? 6 questions are unanswered.', await gm());
  const diskG = await (await fetch(url + 'api/progress')).json();
  check('declining Next on the last question stays and does not finish the run', await g.ev(`!document.querySelector('.score') && !!document.querySelector('.qtext')`) && diskG.run && !diskG.run.finished);
  await g.until(`document.querySelectorAll('.blank select').length > 0`);
  await g.ev(`(()=>{const s=document.querySelector('.blank select'); s.value=s.options[1].value; s.dispatchEvent(new Event('change'));})()`);
  await g.clickBtn('Check');
  await g.until(`[...document.querySelectorAll('.blank select')].every(s=>s.disabled)`);
  await g.ev(`window.__msgs = []; document.activeElement && document.activeElement.blur()`);
  await realKey(g, 'Enter', 'Enter', 13);
  await sleep(300);
  check('Enter on the locked last question confirms with the unanswered count', (await gm()).join('|') === 'End this run? 5 questions are unanswered.', await gm());
  check('declining Enter keeps the run open', await g.ev(`!document.querySelector('.score')`));
  for (let i = 1; i <= 5; i++) { await navSquare(g, i); await g.until(`document.querySelector('.choice:not(:disabled)')`); await answerMC(g, true); await g.until(`document.querySelector('.explain')`); }
  await navSquare(g, 6);
  await g.ev(`window.__msgs = []; window.__ans = false`);
  await g.clickBtn('Next', false);
  check('Next on the last question with nothing unanswered ends the run without a confirm', (await gm()).length === 0 && !!await g.until(`!!document.querySelector('.score')`), await gm());

  // ---- 7h. Save & exit while a PUT is in flight waits for the coalesced snapshot (C1) ----
  const port4 = await freePort();
  const save4 = join(tmp, 'slow.json');
  const server4 = spawn('python3', ['server.py', String(port4)], {
    cwd: ROOT, stdio: 'ignore', env: { ...process.env, CELLBIO_SAVE_PATH: save4 } });
  procs.push(server4);
  const url4 = `http://127.0.0.1:${port4}/`;
  if (!await waitFor(async () => (await fetch(url4 + 'api/progress')).ok, 8000)) throw new Error('server4 did not start');
  const disk4 = async () => (await (await fetch(url4 + 'api/progress')).json()).run?.index;
  const h = await openPage(b2);
  await h.goto(url4);
  await pickTranslation(h);
  await h.clickBtn('Start');
  await h.until(`document.querySelectorAll('#nav .sq').length === 6`);
  await waitFor(async () => (await disk4()) === 0);
  await h.send('Network.emulateNetworkConditions', { offline: false, latency: 700, downloadThroughput: -1, uploadThroughput: -1 });
  // Hold the PUT requests themselves (not just their responses) so we control exactly when each lands.
  const held = [];
  h.listeners.push(d => {
    if (d.method !== 'Fetch.requestPaused') return;
    if (d.params.request.method === 'PUT') held.push(d.params.requestId);
    else h.send('Fetch.continueRequest', { requestId: d.params.requestId });
  });
  await h.send('Fetch.enable', { patterns: [{ urlPattern: '*api/progress*', requestStage: 'Request' }] });
  await realClick(h, '#nav .sq', 2);               // PUT #1 (index 2) is held in flight
  await waitFor(() => held.length >= 1, 3000);
  await realClick(h, '#nav .sq', 3);               // newer snapshot (index 3) waits behind it
  await realClick(h, '.actions button:nth-of-type(2)'); // Save & exit
  await sleep(500);
  const homeEarly1 = await h.ev(`!!document.querySelector('.topics')`);
  held.length && await h.send('Fetch.continueRequest', { requestId: held[0] }); // release PUT #1
  const second = await waitFor(() => held.length >= 2, 3000); // the coalesced PUT #2 is now held
  await sleep(500);
  const homeEarly2 = await h.ev(`!!document.querySelector('.topics')`);
  const diskMid = await disk4();
  if (held[1]) await h.send('Fetch.continueRequest', { requestId: held[1] }); // release PUT #2
  const homeShown = await h.until(`!!document.querySelector('.topics')`, 5000);
  const diskAtHome = await disk4();
  await h.send('Fetch.disable');
  check('Save & exit waits for the in-flight and the coalesced saves, then shows home with the latest index on disk',
    !homeEarly1 && !!second && !homeEarly2 && diskMid === 2 && !!homeShown && diskAtHome === 3, { homeEarly1, second: !!second, homeEarly2, diskMid, homeShown, diskAtHome });

  // ---- 7g. unreadable save file: distinct read-error banner, saving paused (A2 of fix round) ----
  let f = null;
  const badSave = join(tmp, 'unreadable.json');
  writeFileSync(badSave, '{"rev": 4}'); chmodSync(badSave, 0);
  try {
    const rootUser = !!(process.getuid && process.getuid() === 0);
    const readable = (() => { try { readFileSync(badSave); return true; } catch { return false; } })();
    if (rootUser || readable) console.log(`SKIP unreadable save file check (${rootUser ? 'running as root' : 'file still readable after chmod 0'})`);
    else {
      const port3 = await freePort();
      const server3 = spawn('python3', ['server.py', String(port3)], {
        cwd: ROOT, stdio: 'ignore', env: { ...process.env, CELLBIO_SAVE_PATH: badSave } });
      procs.push(server3);
      const url3 = `http://127.0.0.1:${port3}/`;
      if (!await waitFor(async () => (await fetch(url3)).ok, 8000)) throw new Error('server3 did not start');
      f = await openPage(b2);
      await f.goto(url3);
      const rb = await f.until(`(()=>{const b=document.getElementById('banner');return b&&!b.hidden&&b.textContent.includes('server error 500')})()`);
      const rbt = await f.text('#banner');
      check('unreadable save shows the read-error banner, not the start.sh one', !!rb && rbt.includes("Your saved progress couldn't be read") && rbt.includes('Saving is paused') && !rbt.includes('start.sh'), rbt);
      await pickTranslation(f);
      await f.clickBtn('Start');
      await f.until(`document.querySelectorAll('#nav .sq').length === 6`);
      await answerMC(f, true);
      await sleep(400);
      check('no PUT is sent while saving is paused', f.puts === 0, f.puts);
      await realClick(f, '.actions button:nth-of-type(2)');
      check('Save & exit while saving is paused goes home (no dead-end message)', !!await f.until(`!!document.querySelector('.topics')`, 3000));
    }
  } finally { chmodSync(badSave, 0o600); }

  // ---- 7i. 200 with a body that isn't JSON: read-error banner, not the start.sh one (C6) ----
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
  const stub = http.createServer((req, res) => {
    const path = decodeURIComponent(req.url.split('?')[0]);
    if (path === '/api/progress') { res.writeHead(req.method === 'GET' ? 200 : 500, { 'Content-Type': 'application/json' }); res.end(req.method === 'GET' ? '{bad' : '{}'); return; }
    try {
      const file = join(ROOT, path === '/' ? 'index.html' : path);
      if (!file.startsWith(ROOT)) throw new Error('outside');
      const ext = file.slice(file.lastIndexOf('.'));
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' }); res.end(readFileSync(file));
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => stub.listen(0, '127.0.0.1', r));
  const jsonPage = await openPage(b2);
  try {
    await jsonPage.goto(`http://127.0.0.1:${stub.address().port}/`);
    const jb = await jsonPage.until(`(()=>{const b=document.getElementById('banner');return b&&!b.hidden&&b.textContent.length>0})()`);
    const jbt = await jsonPage.text('#banner');
    check('invalid-JSON 200 shows the read-error banner, not the start.sh one', !!jb && jbt.includes("Your saved progress couldn't be read") && jbt.includes('Saving is paused') && !jbt.includes('start.sh'), jbt);
    await pickTranslation(jsonPage);
    await jsonPage.clickBtn('Start');
    await jsonPage.until(`document.querySelectorAll('#nav .sq').length === 6`);
    await answerMC(jsonPage, true);
    await sleep(400);
    check('no PUT is sent after an unparsable load', jsonPage.puts === 0, jsonPage.puts);
    await realClick(jsonPage, '.actions button:nth-of-type(2)');
    check('Save & exit after an unparsable load goes home (no dead-end message)', !!await jsonPage.until(`!!document.querySelector('.topics')`, 3000));
  } finally { stub.close(); }

  // ---- 8. kill the server -> can't-save banner ----
  server.kill('SIGKILL'); await sleep(400);
  await navSquare(bPage, 4); await bPage.until(`document.querySelector('.choice:not(:disabled)')`);
  await answerMC(bPage, true);
  const cant = await bPage.until(`(()=>{const b=document.getElementById('banner');return b&&!b.hidden&&b.textContent.includes("Progress can't be saved")})()`);
  check("server killed: can't-save banner appears", !!cant, await bPage.text('#banner'));
  const still = await bPage.ev(`document.querySelectorAll('#nav .sq.correct').length >= 3`);
  check('quiz keeps working in memory after save failure', still);
  await bPage.goto(url).catch(() => {});

  // ---- 9. console errors ----
  // Only the failures this script causes on purpose, each matched by URL and status:
  //  - the 409 PUT on the stale tab (p); - refused connections on bPage, which is the only page
  //    that talks to the server after it is killed; - the 500s from the read-only (e) and
  //    unreadable-file (f) servers. Everything else, including the kb page, must be silent.
  const only = (list, re) => list.filter(m => !(m.includes('/api/progress') && re.test(m)));
  const bad = [...a.errors, ...c.errors, ...d.errors, ...d2.errors, ...g.errors, ...kb.errors]
    .concat(only(p.errors, /status of 409/), only(bPage.errors, /net::ERR_CONNECTION_REFUSED/),
      only(e.errors, /status of 500/), (f ? only(f.errors, /status of 500/) : []));
  check('no unexpected console errors', bad.length === 0, bad);
} catch (e) {
  failures++;
  console.log('FAIL exception: ' + (e && e.stack || e));
} finally {
  cleanup();
}
console.log(failures ? `\n${failures} check(s) FAILED` : '\nall checks passed');
process.exit(failures ? 1 : 0);

