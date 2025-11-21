
import { WebRTCManager } from '../shared/webrtc.js';

class ManualSignalingWebRTC {
    constructor() {
        this.webrtc = new WebRTCManager();
        this.signalingQueue = [];
        this.myPeerId = this.webrtc.generatePeerId();
        this.remotePeerId = null;
        this.isInitiator = false;
        this.iceBuffer = []; // Buffer for ICE candidates
        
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
        const iceData = {
            type: 'ice-candidate',
            candidate: payload.candidate,
            targetPeer: payload.targetPeer,
            fromPeer: this.myPeerId
        };
        
        // Add to our ICE buffer
        this.iceBuffer.push(iceData);
        document.getElementById('ice-candidate').value = JSON.stringify(this.iceBuffer, null, 2);
    }

    setupUI() {
        document.body.innerHTML = `
            <div id="app">
                <h2>WebRTC P2P Communication (Manual Signaling)</h2>
                
                <div id="peer-info">
                    <p><strong>Your Peer ID:</strong> <span id="my-peer-id">${this.myPeerId}</span></p>
                    <button onclick="navigator.clipboard.writeText('${this.myPeerId}')">Copy My ID</button>
                </div>

                <div id="connection-setup">
                    <h3>Connect to Another Peer</h3>
                    <input type="text" id="remote-peer-id" placeholder="Enter remote peer ID" />
                    <button id="initiate-btn">Initiate Connection</button>
                    <button id="wait-btn">Wait for Connection</button>
                </div>

                <div id="signaling-area">
                    <h3>Manual Signaling</h3>
                    <div id="outgoing-signals">
                        <h4>📤 Send this to the other peer:</h4>
                        <textarea id="outgoing-signal" readonly rows="20" cols="80"></textarea>
                        <button onclick="navigator.clipboard.writeText(document.getElementById('outgoing-signal').value)">Copy Offer/Answer</button>
                    </div>
                    
                    <div id="ice-candidates">
                        <h4>🧊 ICE Candidates (send these too!):</h4>
                        <textarea id="ice-candidate" readonly rows="20" cols="80"></textarea>
                        <button onclick="navigator.clipboard.writeText(document.getElementById('ice-candidate').value)">Copy ICE Candidates</button>
                        <p><em>Send these ICE candidates along with your offer/answer</em></p>
                    </div>
                    
                    <div id="incoming-signals">
                        <h4>📥 Paste data from the other peer:</h4>
                        <h5>Step 1: Paste Offer/Answer</h5>
                        <textarea id="incoming-signal" rows="20" cols="80" placeholder="Paste offer/answer here..."></textarea>
                        <button id="process-signal-btn">Process Offer/Answer</button>
                        
                        <h5>Step 2: Paste ICE Candidates</h5>
                        <textarea id="incoming-ice" rows="20" cols="80" placeholder="Paste ICE candidates array here..."></textarea>
                        <button id="process-ice-btn">Process ICE Candidates</button>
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
                    <div id="current-step"></div>
                </div>

                <div id="status"></div>
            </div>
        `;

        // Attach event listeners
        document.getElementById('initiate-btn').onclick = () => this.initiateConnection();
        document.getElementById('wait-btn').onclick = () => this.waitForConnection();
        document.getElementById('process-signal-btn').onclick = () => this.processIncomingSignal();
        document.getElementById('process-ice-btn').onclick = () => this.processIncomingIce();
        document.getElementById('send-btn').onclick = () => this.sendChatMessage();
        document.getElementById('message-input').onkeypress = (e) => {
            if (e.key === 'Enter') this.sendChatMessage();
        };
    }

    async initiateConnection() {
        const remotePeerIdInput = document.getElementById('remote-peer-id').value.trim();
        if (!remotePeerIdInput) {
            alert('Please enter a remote peer ID');
            return;
        }

        this.remotePeerId = remotePeerIdInput;
        this.isInitiator = true;
        this.iceBuffer = []; // Clear ICE buffer

        this.updateStatus('🚀 Creating connection as initiator...');
        this.updateStep(`
            <p><strong>As Initiator:</strong></p>
            <ol>
                <li>✅ Send your Peer ID to the other person</li>
                <li>🔄 Creating offer and waiting for ICE candidates...</li>
                <li>⏳ You'll need to send both the offer AND ICE candidates</li>
                <li>⏳ Then wait for their answer and ICE candidates</li>
            </ol>
        `);

        // Create peer connection and generate offer
        await this.webrtc.createPeerConnection(this.remotePeerId, true);
        const offerData = await this.webrtc.createOffer(this.remotePeerId);

        this.displayOutgoingSignal(offerData);
        this.updateStatus('📨 Offer created. Collecting ICE candidates...');

        // Wait a bit for ICE candidates to be generated
        setTimeout(() => {
            this.updateStatus('✅ Offer and ICE candidates ready. Send both to the other peer!');
            this.updateStep(`
                <p><strong>Next steps:</strong></p>
                <ol>
                    <li>✅ Copy and send the OFFER to the other peer</li>
                    <li>✅ Copy and send the ICE CANDIDATES to the other peer</li>
                    <li>⏳ Wait for their answer and ICE candidates</li>
                    <li>⏳ Paste their data when received</li>
                </ol>
            `);
        }, 3000);
    }

    async waitForConnection() {
        const remotePeerIdInput = document.getElementById('remote-peer-id').value.trim();
        if (!remotePeerIdInput) {
            alert('Please enter a remote peer ID');
            return;
        }

        this.remotePeerId = remotePeerIdInput;
        this.isInitiator = false;
        this.iceBuffer = []; // Clear ICE buffer

        this.updateStatus('⏳ Waiting for connection offer...');
        this.updateStep(`
            <p><strong>As Receiver:</strong></p>
            <ol>
                <li>✅ Shared your Peer ID with the initiator</li>
                <li>⏳ Waiting for their offer and ICE candidates</li>
                <li>⏳ You'll process their data, then send back your answer and ICE candidates</li>
            </ol>
        `);
    }

    async processIncomingSignal() {
        const signalText = document.getElementById('incoming-signal').value.trim();
        if (!signalText) {
            alert('Please paste the signaling data');
            return;
        }

        try {
            const signalData = JSON.parse(signalText);
            
            if (signalData.type === 'offer') {
                await this.handleOffer(signalData);
            } else if (signalData.type === 'answer') {
                await this.handleAnswer(signalData);
            }

            // Clear the input
            document.getElementById('incoming-signal').value = '';
            
        } catch (error) {
            console.error('Error processing signal:', error);
            alert('Invalid signaling data format');
        }
    }

    async processIncomingIce() {
        const iceText = document.getElementById('incoming-ice').value.trim();
        if (!iceText) {
            alert('Please paste the ICE candidates');
            return;
        }

        try {
            const iceCandidates = JSON.parse(iceText);
            
            if (Array.isArray(iceCandidates)) {
                for (const iceData of iceCandidates) {
                    if (iceData.type === 'ice-candidate') {
                        await this.handleIceCandidate(iceData);
                    }
                }
                this.updateStatus(`✅ Processed ${iceCandidates.length} ICE candidates. Connection should establish soon!`);
            }

            // Clear the input
            document.getElementById('incoming-ice').value = '';
            
        } catch (error) {
            console.error('Error processing ICE candidates:', error);
            alert('Invalid ICE candidates format');
        }
    }

    async handleOffer(signalData) {
        this.updateStatus('🔄 Processing offer...');
        
        const answerData = await this.webrtc.handleOffer(
            this.remotePeerId, 
            signalData.offer, 
            signalData.fromPeer
        );

        this.displayOutgoingSignal(answerData);
        this.updateStatus('📨 Answer created. Collecting ICE candidates...');

        // Wait for ICE candidates
        setTimeout(() => {
            this.updateStatus('✅ Answer and ICE candidates ready. Send both back to the initiator!');
            this.updateStep(`
                <p><strong>Send back to initiator:</strong></p>
                <ol>
                    <li>✅ Copy and send the ANSWER</li>
                    <li>✅ Copy and send your ICE CANDIDATES</li>
                    <li>⏳ Connection should establish after they process your data</li>
                </ol>
            `);
        }, 3000);
    }

    async handleAnswer(signalData) {
        this.updateStatus('🔄 Processing answer...');
        await this.webrtc.handleAnswer(this.remotePeerId, signalData.answer);
        this.updateStatus('✅ Answer processed. Make sure to exchange ICE candidates!');
    }

    async handleIceCandidate(iceData) {
        await this.webrtc.handleIceCandidate(this.remotePeerId, iceData.candidate);
    }

    displayOutgoingSignal(signalData) {
        document.getElementById('outgoing-signal').value = JSON.stringify(signalData, null, 2);
    }

    sendChatMessage() {
        const input = document.getElementById('message-input');
        const message = input.value.trim();
        
        if (message && this.remotePeerId) {
            this.webrtc.sendMessage(this.remotePeerId, 'chat', { message });
            this.displayMessage('You', message);
            input.value = '';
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
new ManualSignalingWebRTC();