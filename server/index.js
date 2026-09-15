import { createServer } from 'node:http';
import { Server } from 'socket.io';

/**
 * Team Joined real-time relay.
 *
 * Deliberately credential-free: clients persist messages to Supabase under
 * RLS, then emit them here for fan-out to everyone in the conversation room.
 * The server never writes to the database, so it needs no service key.
 * Phase 8 adds JWT verification on connect; until then a client identifies
 * itself with its (mock) user id.
 *
 * Deploy anywhere that runs Node (Fly.io / Railway). Env:
 *   PORT            listen port (default 8787)
 *   ALLOWED_ORIGINS comma-separated origins for web clients ("*" in dev)
 */

const port = Number(process.env.PORT ?? 8787);
const origins = (process.env.ALLOWED_ORIGINS ?? '*').split(',').map((s) => s.trim());

const http = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, connections: io.engine.clientsCount }));
    return;
  }
  res.writeHead(404);
  res.end();
});

const io = new Server(http, {
  cors: { origin: origins.includes('*') ? true : origins, methods: ['GET', 'POST'] },
  pingInterval: 20_000,
  pingTimeout: 10_000,
});

const room = (conversationId) => `conversation:${conversationId}`;

io.use((socket, next) => {
  const userId = socket.handshake.auth?.userId;
  if (typeof userId !== 'string' || userId.length === 0) {
    next(new Error('userId required'));
    return;
  }
  socket.data.userId = userId;
  next();
});

io.on('connection', (socket) => {
  const { userId } = socket.data;

  socket.on('join', (conversationIds, ack) => {
    if (!Array.isArray(conversationIds)) return;
    for (const id of conversationIds) if (typeof id === 'string') socket.join(room(id));
    ack?.({ ok: true, joined: conversationIds.length });
  });

  socket.on('leave', (conversationId) => {
    if (typeof conversationId === 'string') socket.leave(room(conversationId));
  });

  // Client has already persisted `message` (a row shaped like message_details).
  socket.on('message', (message) => {
    if (!message || typeof message.conversationId !== 'string') return;
    if (message.senderId !== userId) return; // no spoofing other senders
    socket.to(room(message.conversationId)).emit('message', message);
  });

  socket.on('reaction', (payload) => {
    if (!payload || typeof payload.conversationId !== 'string' || payload.userId !== userId) return;
    socket.to(room(payload.conversationId)).emit('reaction', payload);
  });

  socket.on('message:deleted', (payload) => {
    if (!payload || typeof payload.conversationId !== 'string') return;
    socket.to(room(payload.conversationId)).emit('message:deleted', payload);
  });

  socket.on('typing', (payload) => {
    if (!payload || typeof payload.conversationId !== 'string') return;
    socket.to(room(payload.conversationId)).emit('typing', { conversationId: payload.conversationId, userId, displayName: payload.displayName });
  });
});

http.listen(port, () => {
  console.log(`team-joined socket relay listening on :${port}`);
});
