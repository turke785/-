// منطق الصندوق المشترك بين القنوات (كل العمليات داخل نشاط تجاري محدد)
const { db, now } = require('./db');
const events = require('./events');

function findConversation(tid, channel, externalId) {
  return db.prepare('SELECT * FROM conversations WHERE tenant_id=? AND channel=? AND external_id=?').get(tid, channel, externalId);
}

function upsertConversation(tid, channel, externalId, fields = {}) {
  let c = findConversation(tid, channel, externalId);
  if (!c) {
    const id = db.prepare(`INSERT INTO conversations (tenant_id,channel,external_id,name,handle,subject,rating,location,simulated,meta)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).run(tid, channel, externalId, fields.name || null, fields.handle || null,
      fields.subject || null, fields.rating ?? null, fields.location || null, fields.simulated ? 1 : 0, JSON.stringify(fields.meta || {})).lastInsertRowid;
    return db.prepare('SELECT * FROM conversations WHERE id=?').get(id);
  }
  const upd = {};
  for (const k of ['name', 'handle', 'subject', 'rating', 'location']) if (fields[k] != null && fields[k] !== c[k]) upd[k] = fields[k];
  if (fields.meta) upd.meta = JSON.stringify({ ...JSON.parse(c.meta || '{}'), ...fields.meta });
  if (Object.keys(upd).length) {
    db.prepare(`UPDATE conversations SET ${Object.keys(upd).map(k => k + '=?').join(',')} WHERE id=?`).run(...Object.values(upd), c.id);
    c = { ...c, ...upd };
  }
  return c;
}

function messageExists(tid, externalId) {
  return !!externalId && !!db.prepare(`SELECT 1 FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.tenant_id=? AND m.external_id=?`).get(tid, externalId);
}

function addInbound(conv, { body, externalId, at, meta }) {
  if (messageExists(conv.tenant_id, externalId)) return null;
  const ts = at || now();
  const id = db.prepare(`INSERT INTO messages (conversation_id,direction,body,external_id,status,meta,created_at) VALUES (?,?,?,?,?,?,?)`)
    .run(conv.id, 'in', body, externalId || null, 'received', JSON.stringify(meta || {}), ts).lastInsertRowid;
  db.prepare(`UPDATE conversations SET unread=1, status=CASE WHEN status IN ('done','pending') THEN 'open' ELSE status END,
    last_inbound_at=?, last_message_at=MAX(last_message_at, ?), preview=? WHERE id=?`).run(ts, ts, body.slice(0, 200), conv.id);
  events.emit(conv.tenant_id, { type: 'message', conversationId: conv.id });
  return id;
}

function addOutbound(conv, { body, authorId, direction = 'out', status = 'sending', externalId, at, meta }) {
  const ts = at || now();
  const id = db.prepare(`INSERT INTO messages (conversation_id,direction,body,author_id,status,external_id,meta,created_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run(conv.id, direction, body, authorId || null, status, externalId || null, JSON.stringify(meta || {}), ts).lastInsertRowid;
  if (direction === 'out') db.prepare(`UPDATE conversations SET last_message_at=MAX(last_message_at, ?), preview=? WHERE id=?`).run(ts, body.slice(0, 200), conv.id);
  events.emit(conv.tenant_id, { type: 'message', conversationId: conv.id });
  return id;
}

function updateMessage(id, fields) {
  const keys = Object.keys(fields);
  db.prepare(`UPDATE messages SET ${keys.map(k => k + '=?').join(',')} WHERE id=?`).run(...keys.map(k => fields[k]), id);
  const m = db.prepare('SELECT c.tenant_id, c.id FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE m.id=?').get(id);
  if (m) events.emit(m.tenant_id, { type: 'message', conversationId: m.id });
}

module.exports = { findConversation, upsertConversation, addInbound, addOutbound, updateMessage, messageExists };
