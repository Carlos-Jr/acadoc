// Servidor simulado da API DeepSeek (Chat Completions com streaming SSE) para os testes E2E.
// Os testes programam a próxima resposta com POST /__next e leem as requisições recebidas com GET /__requests.
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 3299);
const queue = [];
const requests = [];

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => resolve(data));
  });
}

createServer(async (req, res) => {
  const body = await readBody(req);
  if (req.url === '/__health') return res.end('ok');
  if (req.url === '/__reset') { queue.length = 0; requests.length = 0; return res.end('ok'); }
  if (req.url === '/__next' && req.method === 'POST') { queue.push(JSON.parse(body)); return res.end('ok'); }
  if (req.url === '/__requests') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(requests)); }
  if (req.url === '/models' || req.url === '/v1/models') {
    res.setHeader('content-type', 'application/json');
    return res.end(JSON.stringify({ object: 'list', data: [{ id: 'deepseek-flash', object: 'model' }] }));
  }
  if (req.url?.endsWith('/chat/completions')) {
    const parsed = body ? JSON.parse(body) : {};
    requests.push(parsed);
    // Teste de conexão (max_tokens pequeno, sem stream)
    const next = queue.shift() ?? { content: { text: 'Resposta padrão do simulador.', explanation: null } };
    if (next.status && next.status !== 200) {
      res.writeHead(next.status, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: { message: next.message ?? 'erro simulado' } }));
    }
    const text = typeof next.content === 'string' ? next.content : JSON.stringify(next.content);
    if (!parsed.stream) {
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify({ id: 'x', choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }] }));
    }
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    // Chamadas de ferramenta (function calling): { toolCalls: [{ name, args }], text? }.
    // Os argumentos chegam em pedaços, como na API real.
    if (Array.isArray(next.toolCalls)) {
      if (next.text) {
        res.write(`data: ${JSON.stringify({ id: 'x', choices: [{ index: 0, delta: { content: next.text } }] })}\n\n`);
      }
      next.toolCalls.forEach((call, index) => {
        const id = `call_${requests.length}_${index}`;
        const args = JSON.stringify(call.args ?? {});
        res.write(`data: ${JSON.stringify({ id: 'x', choices: [{ index: 0, delta: { tool_calls: [{ index, id, type: 'function', function: { name: call.name, arguments: '' } }] } }] })}\n\n`);
        for (const piece of args.match(/.{1,8}/gs) ?? []) {
          res.write(`data: ${JSON.stringify({ id: 'x', choices: [{ index: 0, delta: { tool_calls: [{ index, function: { arguments: piece } }] } }] })}\n\n`);
        }
      });
      res.write(`data: ${JSON.stringify({ id: 'x', choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] })}\n\n`);
      res.write('data: [DONE]\n\n');
      return res.end();
    }
    const chunks = text.match(/.{1,12}/gs) ?? [];
    for (const piece of chunks) {
      res.write(`data: ${JSON.stringify({ id: 'x', choices: [{ index: 0, delta: { content: piece } }] })}\n\n`);
      await new Promise((r) => setTimeout(r, 15));
    }
    res.write(`data: ${JSON.stringify({ id: 'x', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\n`);
    res.write('data: [DONE]\n\n');
    return res.end();
  }
  res.writeHead(404); res.end();
}).listen(port, '127.0.0.1');
