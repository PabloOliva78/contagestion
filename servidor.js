// Servidor local solo para probar: node servidor.js  ->  http://localhost:8123
const http = require('http');
const fs = require('fs');
const path = require('path');

const FICHEROS = { 'index.html': 'text/html', 'style.css': 'text/css', 'plan.js': 'text/javascript', 'core.js': 'text/javascript', 'app.js': 'text/javascript',
  'config.js': 'text/javascript', 'db.js': 'text/javascript', 'drive.js': 'text/javascript',
  'vendor/sql-wasm.js': 'text/javascript', 'vendor/sql-wasm.wasm': 'application/wasm' };

http.createServer((req, res) => {
  const nombre = req.url.split('?')[0].slice(1) || 'index.html';
  if (!Object.prototype.hasOwnProperty.call(FICHEROS, nombre)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': FICHEROS[nombre] + (nombre.endsWith('.wasm') ? '' : '; charset=utf-8'),'Cache-Control': 'no-store' });
  fs.createReadStream(path.join(__dirname, nombre)).pipe(res);
}).listen(8123, '127.0.0.1', () => console.log('http://localhost:8123'));
