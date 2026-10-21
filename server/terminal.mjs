import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

export function createPrompter({ input, output }) {
  let muted = false;
  const terminalOutput = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) output.write(chunk, encoding);
      callback();
    },
  });
  const readline = createInterface({ input, output: terminalOutput, terminal: true });
  return {
    async question(prompt, { hidden = false } = {}) {
      // Let readline print and remember the prompt before suppressing its input
      // redraws. Printing it separately would let a redraw erase the question.
      const answer = readline.question(prompt);
      muted = hidden;
      try { return await answer; }
      finally { muted = false; if (hidden) output.write('\n'); }
    },
    close() { readline.close(); terminalOutput.end(); },
  };
}
