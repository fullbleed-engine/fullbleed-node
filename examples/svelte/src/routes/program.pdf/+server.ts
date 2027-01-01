import { createRenderQueue, FullbleedError } from 'fullbleed';
import { render } from 'svelte/server';
import ProgramSheet from '../../lib/Program.svelte';
import css from '../../lib/program.css?raw';
import { parseProgram } from '../../lib/program';
import type { RequestHandler } from './$types';

const queue = createRenderQueue({ isolation: 'process', concurrency: 1, maxQueue: 4 });
const headers = { 'cache-control': 'private, no-store' };
const fail = (status: number, message: string) => new Response(message, { status, headers });

export const POST: RequestHandler = async ({ request }) => {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return fail(415, 'Send JSON.');
  }
  // Count actual bytes, including when the transfer has no Content-Length.
  const reader = request.body?.getReader();
  if (!reader) return fail(400, 'Missing program.');
  const bytes = new Uint8Array(2048);
  let used = 0;
  let input: unknown;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.byteLength > bytes.length - used) {
        return fail(413, 'Program too large.');
      }
      bytes.set(value, used);
      used += value.byteLength;
    }
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, used)));
  } catch {
    return fail(400, 'Invalid JSON.');
  } finally {
    // Canceling the Node request here would also close the response socket.
    reader.releaseLock();
  }

  const program = parseProgram(input);
  if (!program) return fail(400, 'Check the name, color and workshop choices.');
  try {
    const { body } = await render(ProgramSheet, { props: { program } });
    const { pdf } = await queue.renderPdf({
      html: body, css, maxPages: 1, signal: request.signal
    });
    return new Response(new Uint8Array(pdf), {
      headers: {
        ...headers,
        'content-type': 'application/pdf',
        'content-disposition': 'attachment; filename="imprint-program.pdf"'
      }
    });
  } catch (error) {
    if (error instanceof FullbleedError) {
      if (error.code === 'QUEUE_FULL' || error.code === 'TIMEOUT') {
        return fail(503, 'Printer busy. Try again shortly.');
      }
      if (error.code === 'MISSING_GLYPHS' || error.code === 'PAGE_LIMIT') {
        return fail(422, 'Try a different name.');
      }
    }
    return fail(500, 'Could not print this program.');
  }
};
