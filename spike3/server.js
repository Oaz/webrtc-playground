import http from 'http';
import fs from 'fs';
import path from 'path';
import url from 'url';

const PORT = 5244;

// Store peer information and pending messages
const peers = new Map();
const pendingMessages = new Map(); // peerId -> array of messages

// MIME types for static files
const mimeTypes = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'application/javascript',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon'
};

function serveStaticFile(res, filePath) {
    const ext = path.extname(filePath).toLowerCase();
    const mimeType = mimeTypes[ext] || 'application/octet-stream';

    fs.readFile(filePath, (err, content) => {
        if (err) {
            if (err.code === 'ENOENT') {
                res.writeHead(404, { 'Content-Type': 'text/plain' });
                res.end('File not found');
            } else {
                res.writeHead(500, { 'Content-Type': 'text/plain' });
                res.end('Server error');
            }
        } else {
            res.writeHead(200, { 'Content-Type': mimeType });
            res.end(content);
        }
    });
}

const server = http.createServer((req, res) => {
    const parsedUrl = url.parse(req.url, true);
    const pathname = parsedUrl.pathname;

    // API endpoints (same as before)
    if (pathname.startsWith('/register') ||
        pathname.startsWith('/peers') ||
        pathname.startsWith('/signal') ||
        pathname.startsWith('/poll')) {

        // Enable CORS for API endpoints
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

        if (req.method === 'OPTIONS') {
            res.writeHead(200);
            res.end();
            return;
        }

        // Register a new peer
        if (pathname === '/register' && req.method === 'POST') {
            let body = '';
            req.on('data', chunk => body += chunk);
            req.on('end', () => {
                const data = JSON.parse(body);
                peers.set(data.peerId, {
                    peerId: data.peerId,
                    username: data.username,
                    lastSeen: Date.now()
                });

                // Initialize message queue for this peer
                if (!pendingMessages.has(data.peerId)) {
                    pendingMessages.set(data.peerId, []);
                }

                console.log(`Peer registered: ${data.username} (${data.peerId})`);

                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({
                    success: true,
                    peerId: data.peerId
                }));
            });
        }

        // Get list of all peers
        else if (pathname === '/peers' && req.method === 'GET') {
            const peerId = parsedUrl.query.peerId;

            // Update last seen
            if (peerId && peers.has(peerId)) {
                peers.get(peerId).lastSeen = Date.now();
            }

            // Clean up stale peers (not seen in 30 seconds)
            const now = Date.now();
            for (const [id, peer] of peers.entries()) {
                if (now - peer.lastSeen > 30000) {
                    peers.delete(id);
                    pendingMessages.delete(id);
                    console.log(`Peer timed out: ${peer.username}`);
                }
            }

            const peersList = Array.from(peers.values());
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ peers: peersList }));
        }

        // Send a signaling message (offer, answer, ICE candidate)
        else if (pathname === '/signal' && req.method === 'POST') {
            let body = '';
            req.on('data', chunk => body += chunk);
            req.on('end', () => {
                const message = JSON.parse(body);
                const targetPeer = message.targetPeer;

                // Store message for target peer
                if (pendingMessages.has(targetPeer)) {
                    pendingMessages.get(targetPeer).push(message);
                } else {
                    pendingMessages.set(targetPeer, [message]);
                }

                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true }));
            });
        }

        // Poll for pending messages
        else if (pathname === '/poll' && req.method === 'GET') {
            const peerId = parsedUrl.query.peerId;

            if (peerId && peers.has(peerId)) {
                peers.get(peerId).lastSeen = Date.now();
            }

            const messages = pendingMessages.get(peerId) || [];
            pendingMessages.set(peerId, []); // Clear the queue

            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ messages }));
        }

        else {
            res.writeHead(404);
            res.end('API endpoint not found');
        }
    }

    // Static file serving
    else {
        let filePath = '';

        if (pathname === '/' || pathname === '/index.html') {
            filePath = path.join(process.cwd(), 'index.html');
        } else if (pathname === '/style.css') {
            filePath = path.join(process.cwd(), 'style.css');
        } else {
            // For any other path, try to serve it as a static file
            filePath = path.join(process.cwd(), pathname);
        }

        serveStaticFile(res, filePath);
    }
});

server.listen(PORT, () => {
    console.log(`Combined server running on http://localhost:${PORT}`);
    console.log('API Endpoints:');
    console.log('  POST /register - Register a new peer');
    console.log('  GET  /peers    - Get list of peers');
    console.log('  POST /signal   - Send signaling message');
    console.log('  GET  /poll     - Poll for pending messages');
    console.log('Static files:');
    console.log('  GET  /         - Serve index.html');
    console.log('  GET  /style.css - Serve style.css');
});