export class WebRTCManager {
    constructor() {
        this.peerConnections = new Map();
        this.dataChannels = new Map();
        this.onMessageCallbacks = [];
        this.onConnectionCallbacks = [];
        this.onDisconnectionCallbacks = [];
        this.myPeerId = null; // Add this
    }

    generatePeerId() {
        const peerId = Math.random().toString(36).substr(2, 9);
        this.myPeerId = peerId; // Set it when generated
        return peerId;
    }

    async createPeerConnection(peerId, isInitiator = false) {
        const config = {
            iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
        };

        const pc = new RTCPeerConnection(config);
        this.peerConnections.set(peerId, pc);

        pc.onicecandidate = (event) => {
            if (event.candidate) {
                this.emitMessage('ice-candidate', {
                    candidate: event.candidate,
                    targetPeer: peerId
                });
            }
        };

        pc.onconnectionstatechange = () => {
            console.log(`Connection state for ${peerId}: ${pc.connectionState}`);
            if (pc.connectionState === 'connected') {
                this.onConnectionCallbacks.forEach(cb => cb(peerId));
            } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
                this.onDisconnectionCallbacks.forEach(cb => cb(peerId));
                this.peerConnections.delete(peerId);
                this.dataChannels.delete(peerId);
            }
        };

        if (isInitiator) {
            const dc = pc.createDataChannel('chat');
            this.setupDataChannel(peerId, dc);
        } else {
            pc.ondatachannel = (event) => {
                this.setupDataChannel(peerId, event.channel);
            };
        }

        return pc;
    }

    setupDataChannel(peerId, channel) {
        this.dataChannels.set(peerId, channel);

        channel.onopen = () => {
            console.log(`Data channel opened with ${peerId}`);
            this.onConnectionCallbacks.forEach(cb => cb(peerId));
        };

        channel.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                this.onMessageCallbacks.forEach(cb => cb(peerId, data.type, data.payload));
            } catch (error) {
                console.error('Error parsing message:', error);
            }
        };

        channel.onclose = () => {
            console.log(`Data channel closed with ${peerId}`);
            this.onDisconnectionCallbacks.forEach(cb => cb(peerId));
        };
    }

    async createOffer(peerId) {
        const pc = this.peerConnections.get(peerId);
        if (!pc) return null;

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        return {
            type: 'offer',
            offer: offer,
            targetPeer: peerId,
            fromPeer: this.myPeerId // Add this
        };
    }

    async handleOffer(peerId, offer, fromPeer) {
        const pc = await this.createPeerConnection(peerId, false);
        await pc.setRemoteDescription(new RTCSessionDescription(offer));

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        return {
            type: 'answer',
            answer: answer,
            targetPeer: fromPeer, // Send back to the originator
            fromPeer: this.myPeerId
        };
    }

    async handleAnswer(peerId, answer) {
        const pc = this.peerConnections.get(peerId);
        if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(answer));
        }
    }

    async handleIceCandidate(peerId, candidate) {
        const pc = this.peerConnections.get(peerId);
        if (pc && pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
        }
    }

    sendMessage(peerId, type, payload) {
        const channel = this.dataChannels.get(peerId);
        if (channel && channel.readyState === 'open') {
            channel.send(JSON.stringify({ type, payload }));
        }
    }

    broadcastMessage(type, payload) {
        this.dataChannels.forEach((channel, peerId) => {
            if (channel.readyState === 'open') {
                channel.send(JSON.stringify({ type, payload }));
            }
        });
    }

    onMessage(callback) {
        this.onMessageCallbacks.push(callback);
        return () => {
            const index = this.onMessageCallbacks.indexOf(callback);
            if (index > -1) this.onMessageCallbacks.splice(index, 1);
        };
    }

    onConnection(callback) {
        this.onConnectionCallbacks.push(callback);
        return () => {
            const index = this.onConnectionCallbacks.indexOf(callback);
            if (index > -1) this.onConnectionCallbacks.splice(index, 1);
        };
    }

    onDisconnection(callback) {
        this.onDisconnectionCallbacks.push(callback);
        return () => {
            const index = this.onDisconnectionCallbacks.indexOf(callback);
            if (index > -1) this.onDisconnectionCallbacks.splice(index, 1);
        };
    }

    emitMessage(type, payload) {
        // Enhanced signaling for cross-tab communication
        const signalData = { type, payload };
        
        // Store in localStorage for cross-tab communication
        const storageKey = `webrtc-signal-${Date.now()}-${Math.random()}`;
        localStorage.setItem(storageKey, JSON.stringify(signalData));
        
        // Clean up after a short delay
        setTimeout(() => {
            localStorage.removeItem(storageKey);
        }, 5000);
        
        // Also dispatch as custom event for same-tab communication
        window.dispatchEvent(new CustomEvent('webrtc-signal', {
            detail: signalData
        }));
        
        // Post message to parent if in iframe
        if (window.parent !== window) {
            window.parent.postMessage({ type: 'webrtc-signal', payload: signalData }, '*');
        }
    }

    getConnectedPeers() {
        return Array.from(this.dataChannels.entries())
            .filter(([_, channel]) => channel.readyState === 'open')
            .map(([peerId, _]) => peerId);
    }

    disconnectPeer(peerId) {
        const pc = this.peerConnections.get(peerId);
        if (pc) {
            pc.close();
            this.peerConnections.delete(peerId);
            this.dataChannels.delete(peerId);
        }
    }

    disconnectAll() {
        this.peerConnections.forEach((pc, peerId) => {
            pc.close();
        });
        this.peerConnections.clear();
        this.dataChannels.clear();
    }

    // New method to migrate a peer connection from one ID to another
    migratePeerConnection(oldPeerId, newPeerId) {
        const pc = this.peerConnections.get(oldPeerId);
        const dc = this.dataChannels.get(oldPeerId);

        if (!pc) {
            console.warn(`No peer connection found for ${oldPeerId}`);
            return false;
        }

        // Remove the old entries
        this.peerConnections.delete(oldPeerId);
        if (dc) {
            this.dataChannels.delete(oldPeerId);
        }

        // Add with new peer ID
        this.peerConnections.set(newPeerId, pc);
        if (dc) {
            this.dataChannels.set(newPeerId, dc);
        }

        // Re-setup event handlers with the new peer ID
        pc.onconnectionstatechange = () => {
            console.log(`Connection state for ${newPeerId}: ${pc.connectionState}`);
            if (pc.connectionState === 'connected') {
                this.onConnectionCallbacks.forEach(cb => cb(newPeerId));
            } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
                this.onDisconnectionCallbacks.forEach(cb => cb(newPeerId));
                this.peerConnections.delete(newPeerId);
                this.dataChannels.delete(newPeerId);
            }
        };

        // Re-setup data channel handlers with the new peer ID if data channel exists
        if (dc) {
            dc.onopen = () => {
                console.log(`Data channel opened with ${newPeerId}`);
                this.onConnectionCallbacks.forEach(cb => cb(newPeerId));
            };

            dc.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    this.onMessageCallbacks.forEach(cb => cb(newPeerId, data.type, data.payload));
                } catch (error) {
                    console.error('Error parsing message:', error);
                }
            };

            dc.onclose = () => {
                console.log(`Data channel closed with ${newPeerId}`);
                this.onDisconnectionCallbacks.forEach(cb => cb(newPeerId));
            };
        }

        // Re-setup ICE candidate handler with the new peer ID
        pc.onicecandidate = (event) => {
            if (event.candidate) {
                this.emitMessage('ice-candidate', {
                    candidate: event.candidate,
                    targetPeer: newPeerId
                });
            }
        };

        console.log(`Successfully migrated peer connection from ${oldPeerId} to ${newPeerId}`);
        return true;
    }
}