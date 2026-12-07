const socket = new WebSocket('wss://flight-radar.apertso.com/ws/planes/basic');
const timeout = setTimeout(() => {
  console.error('Flight Radar did not send aircraft within 30 seconds.');
  process.exit(1);
}, 30_000);

socket.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data);
  if (message.type !== 'planes') return;
  if (!Array.isArray(message.data) || message.data.length === 0) return;
  clearTimeout(timeout);
  console.log(`Production WebSocket delivered ${message.data.length} aircraft.`);
  socket.close();
});

socket.addEventListener('error', () => {
  console.error('Production Flight Radar WebSocket failed.');
  process.exit(1);
});
