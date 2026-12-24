// Stand-ins for Kapso and Claude, speaking the same formats as the real services.
import http from 'node:http';

export async function fakeKapso({ numberId = '111', mine = '923000000001' } = {}) {
  const k = { clock: 0, log: [], sent: [], list: [], fail: [], uploads: [], n: 0, conv: new Map() };
  const conv = p => { if (!k.conv.has(p)) k.conv.set(p, 'conv-' + p); return k.conv.get(p); };
  const add = (m, extra) => { k.list.push({ created: Date.now() + k.n, ...m, kapso: { processing_status: 'processed', phone_number_id: numberId, has_media: false, contact_name: 'Test ' + (m.from || m.to), ...m.kapso, ...extra } }); return m.id; };
  const stamp = ago => String(Math.floor((Date.now() + k.clock - (ago ?? 0)) / 1000));
  k.customer = (from, body, o = {}) => { const type = o.type ?? 'text'; return add({ id: 'wamid.in' + ++k.n, timestamp: stamp(o.ago), type, from, ...(type === 'text' ? { text: { body } } : { [type]: o.media ?? { id: 'x' } }) }, { direction: 'inbound', status: 'delivered', origin: 'cloud_api', whatsapp_conversation_id: conv(from), ...(o.transcript && { transcript: { text: o.transcript } }) }); };
  k.owner = (to, body, o = {}) => add({ id: 'wamid.app' + ++k.n, timestamp: stamp(o.ago), type: o.type ?? 'text', to, text: { body } }, { direction: 'outbound', status: 'sent', origin: 'business_app', whatsapp_conversation_id: conv(to) });
  k.change = (type, id, text) => { const o = k.list.find(m => m.id === id), { direction, origin, whatsapp_conversation_id } = o.kapso;
    return add({ id: 'wamid.ch' + ++k.n, timestamp: stamp(), type, ...(o.from ? { from: o.from } : { to: o.to }), [type]: { original_message_id: id, ...(text && { message: { type: 'text', text: { body: text } } }) } }, { direction, origin, whatsapp_conversation_id, status: 'delivered', content: '[Revoke message]' }); };
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    const url = new URL(req.url, 'http://x'), form = /^multipart/.test(req.headers['content-type'] ?? ''), body = raw && !form ? JSON.parse(raw) : null;
    k.log.push({ method: req.method, path: url.pathname, body, key: req.headers['x-api-key'] });
    const out = (s, b) => { res.writeHead(s, { 'Content-Type': 'application/json', Date: new Date(Date.now() + k.clock).toUTCString() }); res.end(JSON.stringify(b)); };
    if (req.headers['x-api-key'] !== 'good') return out(401, { error: 'Unauthorized' });
    if (url.pathname === '/platform/v1/whatsapp/phone_numbers') return out(200, { data: [{ id: numberId, phone_number_id: numberId, name: 'Main', display_phone_number: '+92 300 0000001', verified_name: 'Naqsha Estates', is_coexistence: true, status: 'CONNECTED' }], meta: {} });
    if (url.pathname === '/platform/v1/whatsapp/messages') {
      if (k.down) return out(503, { error: 'down' });
      const c = url.searchParams.get('conversation_id'), limit = Number(url.searchParams.get('limit')), after = Number(url.searchParams.get('after') || 0);
      const all = k.list.filter(m => !c || m.kapso.whatsapp_conversation_id === c).reverse();
      return out(200, { data: all.slice(after, after + limit).map(({ created, ...m }) => m), paging: { cursors: { after: after + limit < all.length ? String(after + limit) : null } } });
    }
    if (url.pathname === `/meta/whatsapp/v24.0/${numberId}/media`) {
      if (k.noUpload) return out(400, { error: { message: 'Media upload error', code: 131053 } });
      if (!form || !/name="messaging_product"\r\n\r\nwhatsapp/.test(raw) || !/name="type"\r\n\r\nimage\/jpeg/.test(raw) || !/name="file"; filename="photo.jpg"\r\nContent-Type: image\/jpeg/.test(raw)) return out(400, { error: { message: 'bad form' } });
      const id = 'media' + (k.uploads.length + 1); k.uploads.push(id); return out(200, { id });
    }
    if (url.pathname === `/meta/whatsapp/v24.0/${numberId}/messages`) {
      if (body.status === 'read') return out(200, { success: true });
      if (body.type === 'image' && k.gone?.has(body.image.id)) return out(400, { error: { message: 'Media not found', code: 131052 } });
      const f = k.fail.shift();
      if (f && !f.delivered) return out(f.status, { error: { message: f.message ?? 'x', code: f.code ?? 0 } });
      const id = 'wamid.api' + ++k.n;
      k.sent.push({ id, to: body.to ?? body.recipient, ...(body.type === 'image' ? { photo: body.image.id, text: body.image.caption ?? '' } : { text: body.text.body }) });
      add({ id, timestamp: stamp(), type: body.type, to: body.to, [body.type]: body[body.type] }, { direction: 'outbound', status: 'sent', origin: 'cloud_api', whatsapp_conversation_id: conv(body.to) });
      if (k.twist && body.type === 'text') k.list.at(-1).text = { body: k.twist(body.text.body) };                 // the list shows it a little differently
      if (k.slow) await new Promise(r => setTimeout(r, k.slow));                                    // it went out, but the confirmation takes a while
      if (f) return out(f.status, { error: { message: 'Something went wrong', code: 131000 } });   // it went out, but reported an error
      return out(200, { messaging_product: 'whatsapp', contacts: [], messages: [{ id }] });
    }
    out(404, { error: { message: 'not found' } });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  k.base = `http://127.0.0.1:${server.address().port}`; k.close = () => { server.closeAllConnections(); server.close(); };
  return k;
}

export async function fakeClaude(answer) {
  const c = { calls: [], answer };
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const x of req) raw += x;
    const body = JSON.parse(raw); c.calls.push(body);
    const a = await c.answer(body, c.calls.length);
    res.writeHead(a.status ?? 200, { 'Content-Type': 'application/json' });
    if (a.status) return res.end(JSON.stringify({ type: 'error', error: { type: a.type ?? 'api_error', message: a.message ?? 'x' } }));
    const text = JSON.stringify({ action: 'answer', reply: 'Hello', source: '', summary: 'Wants a house', reason: 'Greeting', ...a });
    res.end(JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: body.model, stop_reason: a.stop ?? 'end_turn', content: a.stop === 'refusal' ? [] : [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text }], usage: { input_tokens: 300, cache_read_input_tokens: 2000, cache_creation_input_tokens: 0, output_tokens: 200 } }));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  c.base = `http://127.0.0.1:${server.address().port}`; c.close = () => { server.closeAllConnections(); server.close(); };
  return c;
}

export async function fakeGroq(answer) {
  const c = { calls: [], answer };
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const x of req) raw += x;
    const out = (s, b, h = {}) => { res.writeHead(s, { 'Content-Type': 'application/json', 'x-ratelimit-limit-requests': '100', 'x-ratelimit-remaining-requests': String(100 - c.calls.length), ...h }); res.end(JSON.stringify(b)); };
    if (req.url !== '/chat/completions') return out(404, { error: { message: 'Unknown request URL' } });
    if (!['Bearer good', 'Bearer gsk_good'].includes(req.headers.authorization)) return out(401, { error: { message: 'Invalid API Key', type: 'invalid_request_error', code: 'invalid_api_key' } });
    const body = JSON.parse(raw); c.calls.push(body);
    const a = await c.answer(body, c.calls.length);
    if (a.status) return out(a.status, { error: { message: a.message, type: 'x' } }, a.after ? { 'retry-after': String(a.after) } : {});
    const content = a.raw ?? (body.response_format ? JSON.stringify({ language: 'English', action: 'answer', reply: 'Hello', source: '', summary: 'Wants a house', reason: 'Greeting', ...a }) : 'OK');
    out(200, { id: 'chatcmpl-1', object: 'chat.completion', model: body.model, choices: [{ index: 0, finish_reason: a.raw ? 'length' : 'stop', message: { role: 'assistant', content } }], usage: { prompt_tokens: 2500, completion_tokens: 300, total_tokens: 2800 } });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  c.base = `http://127.0.0.1:${server.address().port}`; c.close = () => { server.closeAllConnections(); server.close(); };
  return c;
}

// Google's Gemini. A limit answers the way Google does: which limit it was stands in the details.
export async function fakeGemini(answer) {
  const c = { calls: [], answer };
  const server = http.createServer(async (req, res) => {
    let raw = ''; for await (const x of req) raw += x;
    const out = (s, b) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); }, no = (code, status, message, details = []) => out(code, { error: { code, message, status, details } });
    const model = req.url.match(/^\/models\/([^:]+):generateContent$/)?.[1]; if (!model) return no(404, 'NOT_FOUND', 'not found');
    if (!['good', 'AIza_good'].includes(req.headers['x-goog-api-key'])) return no(400, 'INVALID_ARGUMENT', 'API key not valid. Please pass a valid API key.', [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }]);
    const body = { ...JSON.parse(raw), model }; body.messages = [{ role: 'user', content: body.contents[0].parts.map(p => p.text ?? '').join('') }]; c.calls.push(body);
    const a = await c.answer(body, c.calls.length);
    if (a.limit) return no(429, 'RESOURCE_EXHAUSTED', 'You exceeded your current quota, please check your plan and billing details.', [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: a.limit === 'day' ? 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' : 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier', quotaValue: '20' }] }, { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: a.limit === 'day' ? '1s' : '22.5s' }]);
    if (a.status) return no(a.status, 'X', a.message ?? 'x');
    if (a.blocked) return out(200, { promptFeedback: { blockReason: 'SAFETY' }, usageMetadata: {} });
    const text = a.raw ?? JSON.stringify({ language: 'English', action: 'answer', reply: 'Hello', source: '', summary: 'Wants a house', reason: 'Greeting', ...a });
    out(200, { candidates: [{ content: { role: 'model', parts: [{ text: 'Let me think.', thought: true }, { text }] }, finishReason: a.raw ? 'MAX_TOKENS' : 'STOP', index: 0 }], usageMetadata: { promptTokenCount: 2500, candidatesTokenCount: 300 }, modelVersion: model });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  c.base = `http://127.0.0.1:${server.address().port}`; c.close = () => { server.closeAllConnections(); server.close(); };
  return c;
}
