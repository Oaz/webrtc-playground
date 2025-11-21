
import { WebRTCManager } from '../shared/webrtc.js';

class SimplifiedSignalingWebRTC {
    constructor() {
        this.webrtc = new WebRTCManager();
        this.myPeerId = this.webrtc.generatePeerId();
        this.remotePeerId = null;
        this.isInitiator = false;
        this.iceBuffer = []; // Buffer for ICE candidates
        this.offerData = null; // Store offer data while collecting ICE candidates
        this.tempPeerId = 'unknown-peer'; // Temporary peer ID for initiator

        this.setupEventListeners();
        this.setupUI();
    }

    setupEventListeners() {
        // Listen for connection events
        this.webrtc.onConnection((peerId) => {
            this.updateStatus(`✅ Connected to peer: ${peerId}`);
            this.showChatInterface();
        });

        this.webrtc.onDisconnection((peerId) => {
            this.updateStatus(`❌ Disconnected from peer: ${peerId}`);
            this.hideChatInterface();
        });

        // Listen for messages
        this.webrtc.onMessage((peerId, type, payload) => {
            if (type === 'chat') {
                this.displayMessage(peerId, payload.message);
            }
        });

        // Override the emitMessage method to capture ICE candidates
        const originalEmitMessage = this.webrtc.emitMessage.bind(this.webrtc);
        this.webrtc.emitMessage = (type, payload) => {
            if (type === 'ice-candidate') {
                this.handleLocalIceCandidate(payload);
            }
            // Don't call original emitMessage for manual signaling
        };
    }

    handleLocalIceCandidate(payload) {
        // Store only the candidate part, not the full message structure
        this.iceBuffer.push(payload.candidate);

        // If we're waiting to send a consolidated offer message
        if (this.offerData && this.isInitiator) {
            this.updateConsolidatedOfferMessage();
        }
        // If we're waiting to send a consolidated answer message
        else if (!this.isInitiator && this.iceBuffer.length > 0) {
            this.updateConsolidatedAnswerMessage();
        }
    }

    updateConsolidatedOfferMessage() {
        const consolidatedOffer = {
            fromPeer: this.myPeerId,
            offer: this.offerData.offer,
            iceCandidates: [...this.iceBuffer]
        };

        document.getElementById('outgoing-message').value = JSON.stringify(consolidatedOffer, null, 2);
    }

    updateConsolidatedAnswerMessage() {
        if (this.answerData) {
            const consolidatedAnswer = {
                fromPeer: this.myPeerId,
                answer: this.answerData.answer,
                iceCandidates: [...this.iceBuffer]
            };

            document.getElementById('outgoing-message').value = JSON.stringify(consolidatedAnswer, null, 2);
        }
    }

    setupUI() {
        document.body.innerHTML = `
            <div id="app">
                <h2>WebRTC P2P Communication (Simplified Signaling - v2)</h2>
                
                <div id="peer-info">
                    <p><strong>Your Peer ID:</strong> <span id="my-peer-id">${this.myPeerId}</span></p>
                    <button onclick="navigator.clipboard.writeText('${this.myPeerId}')">Copy My ID</button>
                </div>

                <div id="connection-setup">
                    <h3>Choose Your Role</h3>
                    <button id="initiate-btn">I want to initiate a connection (Entity A)</button>
                    <button id="wait-btn">I want to wait for a connection (Entity B)</button>
                </div>

                <div id="signaling-area">
                    <h3>Simplified Manual Signaling</h3>
                    
                    <div id="outgoing-message-area" style="display: none;">
                        <h4>📤 Send this JSON message to the other peer:</h4>
                        <textarea id="outgoing-message" readonly rows="15" cols="80"></textarea>
                        <button onclick="navigator.clipboard.writeText(document.getElementById('outgoing-message').value)">Copy Message</button>
                        <p><em>This contains everything needed (offer/answer + ICE candidates)</em></p>
                    </div>
                    
                    <div id="incoming-message-area" style="display: none;">
                        <h4>📥 Paste the JSON message from the other peer:</h4>
                        <textarea id="incoming-message" rows="15" cols="80" placeholder="Paste the complete JSON message here..."></textarea>
                        <button id="process-message-btn">Process Message</button>
                    </div>
                </div>

                <div id="chat-interface" style="display: none;">
                    <h3>💬 Chat</h3>
                    <div id="messages" style="height: 200px; overflow-y: scroll; border: 1px solid #ccc; padding: 10px;"></div>
                    <div>
                        <input type="text" id="message-input" placeholder="Type your message..." />
                        <button id="send-btn">Send</button>
                    </div>
                </div>

                <div id="instructions">
                    <h3>📋 Instructions</h3>
                    <div id="current-step">
                        <p><strong>Choose your role:</strong></p>
                        <ul>
                            <li><strong>Entity A (Initiator):</strong> Creates and sends the offer message</li>
                            <li><strong>Entity B (Receiver):</strong> Receives offer and sends back answer message</li>
                        </ul>
                    </div>
                </div>

                <div id="connection-info" style="display: none;">
                    <p><strong>Remote Peer ID:</strong> <span id="remote-peer-id-display">Not connected</span></p>
                </div>

                <div id="status"></div>
            </div>
        `;

        // Attach event listeners
        document.getElementById('initiate-btn').onclick = () => this.initiateConnection();
        document.getElementById('wait-btn').onclick = () => this.waitForConnection();
        document.getElementById('process-message-btn').onclick = () => this.processIncomingMessage();
        document.getElementById('send-btn').onclick = () => this.sendChatMessage();
        document.getElementById('message-input').onkeypress = (e) => {
            if (e.key === 'Enter') this.sendChatMessage();
        };
    }

    async initiateConnection() {
        this.isInitiator = true;
        this.iceBuffer = []; // Clear ICE buffer
        this.offerData = null;

        // Show relevant UI sections
        document.getElementById('outgoing-message-area').style.display = 'block';
        document.getElementById('connection-setup').style.display = 'none';

        this.updateStatus('🚀 Creating connection as initiator...');
        this.updateStep(`
            <p><strong>Entity A (Initiator):</strong></p>
            <ol>
                <li>✅ Your Peer ID: ${this.myPeerId}</li>
                <li>🔄 Creating offer and collecting ICE candidates...</li>
                <li>⏳ Will create a single JSON message with everything</li>
                <li>⏳ Copy-paste this message to Entity B</li>
            </ol>
        `);

        // Create peer connection with a temporary remote peer ID (will be updated when we get the answer)
        await this.webrtc.createPeerConnection(this.tempPeerId, true);
        this.offerData = await this.webrtc.createOffer(this.tempPeerId);

        this.updateStatus('📨 Offer created. Collecting ICE candidates...');

        // Wait for ICE candidates to be collected
        setTimeout(() => {
            this.updateConsolidatedOfferMessage();
            this.updateStatus('✅ Consolidated offer message ready! Copy and send to Entity B.');
            this.updateStep(`
                <p><strong>Next steps:</strong></p>
                <ol>
                    <li>✅ Copy the JSON offer message above</li>
                    <li>✅ Send it to Entity B (single copy-paste)</li>
                    <li>⏳ Wait for Entity B's answer message</li>
                    <li>⏳ Paste their answer message when received</li>
                </ol>
            `);

            // Show incoming message area for the answer
            document.getElementById('incoming-message-area').style.display = 'block';
        }, 3000);
    }

    async waitForConnection() {
        this.isInitiator = false;
        this.iceBuffer = []; // Clear ICE buffer

        // Show relevant UI sections
        document.getElementById('incoming-message-area').style.display = 'block';
        document.getElementById('connection-setup').style.display = 'none';

        this.updateStatus('⏳ Ready to receive offer from Entity A...');
        this.updateStep(`
            <p><strong>Entity B (Receiver):</strong></p>
            <ol>
                <li>✅ Your Peer ID: ${this.myPeerId}</li>
                <li>⏳ Waiting for Entity A's offer message</li>
                <li>⏳ Paste the offer message below when received</li>
                <li>⏳ Will automatically extract Entity A's peer ID and process</li>
            </ol>
        `);
    }

    async processIncomingMessage() {
        const messageText = document.getElementById('incoming-message').value.trim();
        if (!messageText) {
            alert('Please paste the JSON message');
            return;
        }

        try {
            const messageData = JSON.parse(messageText);

            // Automatically extract the remote peer ID from the message
            this.remotePeerId = messageData.fromPeer;
            document.getElementById('remote-peer-id-display').textContent = this.remotePeerId;
            document.getElementById('connection-info').style.display = 'block';

            if (messageData.offer) {
                await this.handleOfferMessage(messageData);
            } else if (messageData.answer) {
                await this.handleAnswerMessage(messageData);
            }

            // Clear the input
            document.getElementById('incoming-message').value = '';

        } catch (error) {
            console.error('Error processing message:', error);
            alert('Invalid JSON message format');
        }
    }

    async handleOfferMessage(messageData) {
        this.updateStatus('🔄 Processing offer message from Entity A...');

        // Create peer connection now that we know the remote peer ID
        await this.webrtc.createPeerConnection(this.remotePeerId, false);

        // Process the offer
        this.answerData = await this.webrtc.handleOffer(
            this.remotePeerId,
            messageData.offer,
            messageData.fromPeer
        );

        // Process ICE candidates
        for (const candidate of messageData.iceCandidates) {
            await this.webrtc.handleIceCandidate(this.remotePeerId, candidate);
        }

        this.updateStatus('📨 Creating answer message...');

        // Wait for our ICE candidates to be collected
        setTimeout(() => {
            this.updateConsolidatedAnswerMessage();
            this.updateStatus('✅ Consolidated answer message ready! Copy and send back to Entity A.');
            this.updateStep(`
                <p><strong>Send back to Entity A:</strong></p>
                <ol>
                    <li>✅ Auto-detected Entity A's Peer ID: ${this.remotePeerId}</li>
                    <li>✅ Copy the JSON answer message above</li>
                    <li>✅ Send it back to Entity A (single copy-paste)</li>
                    <li>⏳ Connection should establish automatically</li>
                </ol>
            `);

            // Show outgoing message area for the answer
            document.getElementById('outgoing-message-area').style.display = 'block';
            // Hide incoming message area
            document.getElementById('incoming-message-area').style.display = 'none';
        }, 3000);
    }


    async handleAnswerMessage(messageData) {
        this.updateStatus('🔄 Processing answer message from Entity B...');

        // Set the remote peer ID from the answer message
        this.remotePeerId = messageData.fromPeer;
        document.getElementById('remote-peer-id-display').textContent = this.remotePeerId;
        document.getElementById('connection-info').style.display = 'block';

        // CRITICAL FIX: Use the new migration method to properly update the peer connection
        const migrationSuccess = this.webrtc.migratePeerConnection(this.tempPeerId, this.remotePeerId);

        if (migrationSuccess) {
            this.updateStatus('🔄 Successfully migrated peer connection to real peer ID...');
        } else {
            console.error(`Failed to migrate peer connection from ${this.tempPeerId} to ${this.remotePeerId}`);
        }

        // Now process the answer with the correct peer ID
        await this.webrtc.handleAnswer(this.remotePeerId, messageData.answer);

        // Process ICE candidates with the correct peer ID
        for (const candidate of messageData.iceCandidates) {
            await this.webrtc.handleIceCandidate(this.remotePeerId, candidate);
        }

        this.updateStatus('✅ Answer processed. Connection should establish soon!');
        this.updateStep(`
            <p><strong>Connection Complete:</strong></p>
            <ol>
                <li>✅ Auto-detected Entity B's Peer ID: ${this.remotePeerId}</li>
                <li>✅ Migrated peer connection to real peer ID</li>
                <li>✅ Processed Entity B's answer</li>
                <li>✅ Processed ICE candidates</li>
                <li>🔄 WebRTC connection establishing...</li>
            </ol>
        `);

        // Hide incoming message area since we're done
        document.getElementById('incoming-message-area').style.display = 'none';
    }

    sendChatMessage() {
        const input = document.getElementById('message-input');
        const message = input.value.trim();

        if (message && this.remotePeerId) {
            // Debug logging to verify the peer ID is correct
            console.log('Sending message to peer ID:', this.remotePeerId);
            console.log('Available peer connections:', Array.from(this.webrtc.peerConnections.keys()));

            this.webrtc.sendMessage(this.remotePeerId, 'chat', { message });
            this.displayMessage('You', message);
            input.value = '';
        } else {
            console.warn('Cannot send message: remotePeerId =', this.remotePeerId);
        }
    }

    displayMessage(sender, message) {
        const messagesDiv = document.getElementById('messages');
        const messageElement = document.createElement('div');
        messageElement.innerHTML = `<strong>${sender}:</strong> ${message}`;
        messagesDiv.appendChild(messageElement);
        messagesDiv.scrollTop = messagesDiv.scrollHeight;
    }

    showChatInterface() {
        document.getElementById('chat-interface').style.display = 'block';
    }

    hideChatInterface() {
        document.getElementById('chat-interface').style.display = 'none';
    }

    updateStatus(message) {
        document.getElementById('status').innerHTML = `<p><em>${message}</em></p>`;
        console.log(message);
    }

    updateStep(html) {
        document.getElementById('current-step').innerHTML = html;
    }
}

// Initialize the application
new SimplifiedSignalingWebRTC();