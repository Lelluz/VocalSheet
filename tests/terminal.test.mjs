import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { createPrompter } from '../server/terminal.mjs';

test('interactive admin prompts stay visible while password input and redraws are hidden', async t => {
  const input = new PassThrough();
  input.isTTY = true;
  input.setRawMode = () => {};
  const output = new PassThrough();
  let displayed = '';
  output.on('data', chunk => { displayed += chunk.toString(); });
  const terminal = createPrompter({ input, output });
  t.after(() => { terminal.close(); input.destroy(); output.destroy(); });

  const name = terminal.question('Nome: ');
  input.write('Alessandro\r');
  assert.equal(await name, 'Alessandro');

  const password = terminal.question('Password (input nascosto): ', { hidden: true });
  assert.ok(displayed.endsWith('Password (input nascosto): '));
  const beforePassword = displayed;
  input.write('Password di prova 2026!');
  assert.equal(displayed, beforePassword);
  input.write('\r');
  assert.equal(await password, 'Password di prova 2026!');

  const confirmation = terminal.question('Ripeti password (input nascosto): ', { hidden: true });
  assert.ok(displayed.endsWith('Ripeti password (input nascosto): '));
  input.write('Password di prova 2026!\r');
  assert.equal(await confirmation, 'Password di prova 2026!');
  assert.ok(!displayed.includes('Password di prova 2026!'));
  assert.ok(displayed.endsWith('Ripeti password (input nascosto): \n'));
});
