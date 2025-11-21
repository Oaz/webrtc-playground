
import { WebSocketServer } from 'ws';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 5245;

// Create HTTP server
const server = http.createServer((req, res) => {
    let filePath = req.url === '/' ? '/index.html' : req.url;
    filePath = path.join(__dirname, filePath);

    // Get file extension to set proper content type
    const extname = path.extname(filePath);
    const mimeTypes = {
        '.html': 'text/html',
        '.css': 'text/css',
        '.js': 'text/javascript',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.gif': 'image/gif',
        '.ico': 'image/x-icon'
    };

    const contentType = mimeTypes[extname] || 'application/octet-stream';

    // Check if file exists and serve it
    fs.readFile(filePath, (err, data) => {
        if (err) {
            if (err.code === 'ENOENT') {
                res.writeHead(404, { 'Content-Type': 'text/html' });
                res.end('<h1>404 Not Found</h1>');
            } else {
                res.writeHead(500, { 'Content-Type': 'text/html' });
                res.end('<h1>500 Server Error</h1>');
            }
        } else {
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(data);
        }
    });
});

// Create WebSocket server using the HTTP server
const wss = new WebSocketServer({ server });

const peers = new Map();

wss.on('connection', (ws) => {
    console.log('New client connected');

    ws.on('message', (data) => {
        const message = JSON.parse(data);

        switch(message.type) {
            case 'register':
                peers.set(ws, {
                    peerId: message.peerId,
                    username: message.username
                });

                // Send current peers list to the new peer
                const peersList = Array.from(peers.values());
                ws.send(JSON.stringify({
                    type: 'peers',
                    peers: peersList
                }));

                // Notify all other peers about the new peer
                wss.clients.forEach(client => {
                    if (client !== ws && client.readyState === ws.OPEN) {
                        client.send(JSON.stringify({
                            type: 'peers',
                            peers: peersList
                        }));
                    }
                });

                console.log(`Peer registered: ${message.username} (${message.peerId})`);
                break;

            case 'offer':
            case 'answer':
            case 'ice-candidate':
                // Forward the message to the target peer
                wss.clients.forEach(client => {
                    const clientInfo = peers.get(client);
                    if (clientInfo && clientInfo.peerId === message.targetPeer && 
                        client.readyState === ws.OPEN) {
                        client.send(JSON.stringify({
                            ...message,
                            fromPeer: peers.get(ws).peerId,
                            username: peers.get(ws).username
                        }));
                    }
                });
                break;
        }
    });

    ws.on('close', () => {
        const peerInfo = peers.get(ws);
        if (peerInfo) {
            console.log(`Peer disconnected: ${peerInfo.username}`);
            peers.delete(ws);

            // Notify remaining peers
            const peersList = Array.from(peers.values());
            wss.clients.forEach(client => {
                if (client.readyState === ws.OPEN) {
                    client.send(JSON.stringify({
                        type: 'peers',
                        peers: peersList
                    }));
                }
            });
        }
    });
});

// Start the server
server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`WebSocket signaling server running on ws://localhost:${PORT}`);
    console.log('This server serves static files and helps peers discover each other.');
    console.log('All chat messages go directly peer-to-peer!');
});