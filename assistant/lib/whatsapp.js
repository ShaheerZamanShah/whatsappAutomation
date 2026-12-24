// The WhatsApp connection. Only this file knows about Kapso, so moving to another provider,
// or to your own approved Meta app later, means replacing this file and nothing else.
export class WhatsAppError extends Error {
  constructor(message, { status = 0, code = '', retry = false, wait = 0 } = {}) { super(message); this.wait = wait; this.status = status; this.code = String(code ?? ''); this.retry = retry; }
}

const plain = (status, code, text) => {
  if (status === 401 || status === 403) return 'Kapso did not accept the key. Create a new one in Kapso and paste it on the Zara page, under Connections.';
  if (status === 404) return 'Kapso could not find this WhatsApp number. Choose your number again on the Zara page, under Connections.';
  if (status === 402 || /service_|credit/i.test(code)) return 'WhatsApp replies are paused because the Kapso balance has run out. Add credit in Kapso.';
  if (code === '131047') return 'More than 24 hours have passed since this person last wrote, so WhatsApp does not allow a normal message.';
  if (code === '131042') return 'Meta could not charge for this message. Check the payment method for this number.';
  if (status === 429) return 'Too many requests to Kapso. It will try again in a minute.';
  return text || `WhatsApp returned error ${status}.`;
};

export class WhatsApp {
  constructor({ key, numberId, base = process.env.KAPSO_BASE || 'https://api.kapso.ai' }) { this.key = key; this.numberId = numberId; this.base = base; this.skew = 0; this.left = 100; }      // left: how many calls Kapso still allows this minute

  async call(method, path, body) {
    let res, data = {}; const form = body instanceof FormData;
    try {
      res = await fetch(this.base + path, {
        method, headers: { 'X-API-Key': this.key, ...(body && !form && { 'Content-Type': 'application/json' }) },
        body: form ? body : body && JSON.stringify(body), signal: AbortSignal.timeout(form ? 40000 : 20000)
      });
      const t = await res.text();
      try { data = t ? JSON.parse(t) : {}; } catch { data = {}; }
    } catch (e) { throw new WhatsAppError('No connection to WhatsApp. Check the internet connection.', { retry: true, code: e.name }); }
    const at = Date.parse(res.headers.get('date') ?? '');
    if (at) this.skew = at - Date.now();     // this computer's clock can be wrong; message times come from the server
    const left = res.headers.get('x-ratelimit-remaining'); if (left) this.left = Number(left);
    if (res.ok) return data;
    const err = data.error, code = err?.code ?? data.code ?? (typeof err === 'string' ? err : '');
    throw new WhatsAppError(plain(res.status, String(code), err?.message ?? data.message ?? (typeof err === 'string' ? err : '')),
      { status: res.status, code, retry: res.status >= 500 || res.status === 429, wait: res.status === 429 ? Math.min(Number(res.headers.get('retry-after')) * 1000 || 0, 60e3) : 0 });
  }

  async numbers() {
    const r = await this.call('GET', '/platform/v1/whatsapp/phone_numbers?per_page=50');
    return (r.data ?? []).map(n => ({ id: n.phone_number_id, label: n.display_phone_number || n.name, name: n.verified_name || n.name || '', app: !!n.is_coexistence, status: n.status ?? '' }));
  }

  // Newest first, including messages you type in the WhatsApp Business app.
  async page({ after, conversation, limit = 50 } = {}) {
    const p = new URLSearchParams({ phone_number_id: this.numberId, limit: String(limit) });
    if (after) p.set('after', after);
    if (conversation) p.set('conversation_id', conversation);
    const r = await this.call('GET', '/platform/v1/whatsapp/messages?' + p);
    return { messages: (r.data ?? []).map(read).filter(Boolean), raw: r.data?.length ?? 0, after: r.paging?.cursors?.after ?? null };
  }

  send(chat, text) { return this.post(chat, { type: 'text', text: { body: text, preview_url: false } }); }
  // A photo is uploaded first and then sent by its number, so no public address is needed.
  sendPhoto(chat, media, caption) { return this.post(chat, { type: 'image', image: { id: media, ...(caption && { caption }) } }); }
  async upload(photo) {
    const f = new FormData(); f.set('messaging_product', 'whatsapp'); f.set('type', 'image/jpeg'); f.set('file', new Blob([photo], { type: 'image/jpeg' }), 'photo.jpg');
    const r = await this.call('POST', `/meta/whatsapp/v24.0/${this.numberId}/media`, f);
    if (!r.id) throw new WhatsAppError('WhatsApp did not accept the photo.');
    return String(r.id);
  }
  async post(chat, message) {
    const to = chat.phone ? { to: chat.phone } : { recipient_type: 'individual', recipient: chat.user_id };
    const r = await this.call('POST', `/meta/whatsapp/v24.0/${this.numberId}/messages`, { messaging_product: 'whatsapp', ...to, ...message });
    const id = r.messages?.[0]?.id;
    if (!id) throw new WhatsAppError('WhatsApp did not confirm the message was sent.', { retry: true });
    return id;
  }

  // Shows "typing…" and blue ticks. Only called when the assistant is about to answer.
  typing(messageId) {
    return this.call('POST', `/meta/whatsapp/v24.0/${this.numberId}/messages`, { messaging_product: 'whatsapp', status: 'read', message_id: messageId, typing_indicator: { type: 'text' } });
  }
}

// Turns one WhatsApp message into the small shape the assistant works with. Returns null for things that aren't messages.
export function read(m) {
  const k = m.kapso ?? {}, out = k.direction === 'outbound', t = m.type;
  if (!m.id || !t || t === 'reaction' || t === 'system' || k.passive) return null;
  const digits = String((out ? m.to : m.from) ?? k.phone_number ?? '').replace(/\D/g, '') || null;
  const userId = (out ? m.to_user_id : m.from_user_id) ?? null;
  if (!digits && !userId) return null;
  const inner = t === 'edit' ? m.edit?.message ?? {} : null, media = m[t] ?? {};
  let text = '';
  if (t === 'text') text = m.text?.body ?? k.content ?? '';
  else if (inner) text = inner.text?.body ?? inner[inner.type]?.caption ?? '';
  else if (t === 'audio') text = k.transcript?.text ?? '';
  else if (t === 'location') text = [media.name, media.address, media.latitude && `${media.latitude}, ${media.longitude}`].filter(Boolean).join(', ');
  else if (t === 'contacts') text = (m.contacts ?? []).map(c => c.name?.formatted_name).filter(Boolean).join(', ');
  else if (t === 'interactive') text = media.button_reply?.title ?? media.list_reply?.title ?? media.nfm_reply?.body ?? media.body?.text ?? '';
  else if (t === 'button') text = media.text ?? '';
  else if (t === 'order') text = k.order_text ?? '';
  else if (t === 'template') text = k.content ?? '';
  else text = media.caption ?? '';
  return {
    id: m.id, ts: Number(m.timestamp) * 1000, dir: out ? 'out' : 'in', type: t, text: String(text).trim(), status: k.status ?? null,
    changes: (t === 'revoke' || t === 'edit') ? m[t]?.original_message_id ?? 'unknown' : null,     // the earlier message this one deletes or edits
    origin: k.origin ?? null, phone: digits, userId, name: k.contact_name || m.username || null, conversation: k.whatsapp_conversation_id ?? null
  };
}
