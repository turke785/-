// تحديثات لحظية للمتصفحات عبر Server-Sent Events، كل نشاط يستقبل أحداثه فقط
const clients = new Map(); // res -> tenantId

function stream(req, res) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write('retry: 3000\n\n');
  clients.set(res, req.tid);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(ping); clients.delete(res); });
}

function emit(tenantId, data) {
  const line = `data: ${JSON.stringify(data)}\n\n`;
  for (const [res, tid] of clients) if (tid === tenantId) res.write(line);
}

module.exports = { stream, emit };
