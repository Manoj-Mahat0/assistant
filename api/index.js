/**
 * DIYA Relay Server
 * Routes commands between Android app and PC server via HTTP polling.
 * (Vercel doesn't support persistent WebSockets, so we use command queues)
 */

const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const kv = require('./kv_store');

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// =============================================================================
// CONFIGURATION
// =============================================================================

// Auth token (shared secret - set via environment variable)
const AUTH_TOKEN = process.env.DIYA_RELAY_TOKEN || 'diya-secret-token-change-me';

// Rate limiting config
const RATE_LIMITS = {
    '/api/command': 100,        // per minute
    '/api/poll': 60,
    '/api/notify': 50,
    '/api/auth/login': 5
};

// In-memory rate limit tracking (use KV in production)
const rateLimitStore = new Map();

// Cleanup old data every 5 minutes
setInterval(async () => {
    const now = Date.now();
    
    // Mark devices offline after 2 minutes of no heartbeat
    const devices = await kv.hgetall('devices') || {};
    for (const [id, deviceStr] of Object.entries(devices)) {
        const device = JSON.parse(deviceStr);
        if (now - device.lastSeen > 120000) {
            device.status = 'offline';
            await kv.hset('devices', id, JSON.stringify(device));
        }
    }
    
    // Rate limit cleanup
    rateLimitStore.clear();
}, 60000);


// =============================================================================
// MIDDLEWARE
// =============================================================================

function authMiddleware(req, res, next) {
    const token = req.headers['x-diya-token'] || req.query.token;
    if (token !== AUTH_TOKEN) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    next();
}

function rateLimitMiddleware(req, res, next) {
    const endpoint = req.path;
    const limit = RATE_LIMITS[endpoint];
    
    if (!limit) {
        return next();
    }
    
    const key = `${req.ip}:${endpoint}`;
    const now = Date.now();
    const windowStart = now - 60000; // 1 minute window
    
    let requests = rateLimitStore.get(key) || [];
    requests = requests.filter(time => time > windowStart);
    
    if (requests.length >= limit) {
        return res.status(429).json({ 
            error: 'Too many requests',
            retryAfter: 60 
        });
    }
    
    requests.push(now);
    rateLimitStore.set(key, requests);
    next();
}


// =============================================================================
// ROUTES
// =============================================================================

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'online', name: 'DIYA Relay', version: '1.0.0' });
});

// Register / heartbeat from a device (PC or agent)
app.post('/api/register', authMiddleware, async (req, res) => {
    const { deviceId, deviceType, info } = req.body;
    if (!deviceId) return res.status(400).json({ error: 'deviceId required' });

    const existingDevice = await kv.hget('devices', deviceId);
    const device = {
        deviceId,
        deviceType: deviceType || 'PC',
        info: info || {},
        lastSeen: Date.now(),
        status: 'online',
        registeredAt: existingDevice ? JSON.parse(existingDevice).registeredAt : Date.now(),
    };

    await kv.hset('devices', deviceId, JSON.stringify(device));
    res.json({ status: 'registered', deviceId });
});

// List online devices
app.get('/api/devices', authMiddleware, async (req, res) => {
    const devices = await kv.hgetall('devices') || {};
    const list = Object.entries(devices).map(([id, deviceStr]) => {
        const device = JSON.parse(deviceStr);
        return { id, ...device };
    });
    res.json({ devices: list });
});

// Send a command to a device (from Flutter app to PC/agent)
app.post('/api/command', authMiddleware, rateLimitMiddleware, async (req, res) => {
    const { deviceId, command, commandType, from, priority } = req.body;
    if (!deviceId || !command) {
        return res.status(400).json({ error: 'deviceId and command required' });
    }

    const deviceStr = await kv.hget('devices', deviceId);
    if (!deviceStr) {
        return res.status(404).json({ error: 'Device not found' });
    }
    
    const device = JSON.parse(deviceStr);
    if (device.status !== 'online') {
        return res.status(404).json({ error: 'Device offline' });
    }

    const cmdId = uuidv4();
    const cmd = {
        id: cmdId,
        command,
        commandType: commandType || 'shell',
        from: from || 'mobile',
        priority: priority || 'normal',
        timestamp: Date.now(),
        expiresAt: Date.now() + 300000, // 5 minutes
    };

    await kv.lpush(`commands:${deviceId}`, JSON.stringify(cmd));
    await kv.ltrim(`commands:${deviceId}`, 0, 99); // Keep last 100

    res.json({ commandId: cmdId, status: 'queued' });
});

// Poll for pending commands (PC/agent calls this)
app.get('/api/poll/:deviceId', authMiddleware, rateLimitMiddleware, async (req, res) => {
    const { deviceId } = req.params;

    // Update heartbeat
    const deviceStr = await kv.hget('devices', deviceId);
    if (deviceStr) {
        const device = JSON.parse(deviceStr);
        device.lastSeen = Date.now();
        device.status = 'online';
        await kv.hset('devices', deviceId, JSON.stringify(device));
    }

    // Get commands
    const commandsStr = await kv.lrange(`commands:${deviceId}`, 0, -1) || [];
    const commands = commandsStr.map(str => JSON.parse(str));
    
    // Filter expired commands
    const now = Date.now();
    const validCommands = commands.filter(cmd => cmd.expiresAt > now);
    
    // Clear queue
    await kv.del(`commands:${deviceId}`);

    res.json({ commands: validCommands });
});

// Submit command response (PC/agent sends result back)
app.post('/api/response', authMiddleware, async (req, res) => {
    const { commandId, response, status, executionTime } = req.body;
    if (!commandId) return res.status(400).json({ error: 'commandId required' });

    const responseData = {
        response,
        status: status || 'success',
        executionTime: executionTime || 0,
        timestamp: Date.now(),
    };

    await kv.setex(`response:${commandId}`, 300, JSON.stringify(responseData));
    res.json({ status: 'received' });
});

// Fetch command response (Flutter app checks for result)
app.get('/api/response/:commandId', authMiddleware, async (req, res) => {
    const { commandId } = req.params;
    const resultStr = await kv.get(`response:${commandId}`);

    if (!resultStr) {
        return res.json({ status: 'pending' });
    }

    const result = JSON.parse(resultStr);
    
    // Clean up after retrieval
    await kv.del(`response:${commandId}`);
    
    res.json({ status: 'completed', ...result });
});


// =============================================================================
// FORWARD API (Proxy requests to local PC for full API access)
// =============================================================================

// Store the PC's response to proxy requests
const proxyResponses = new Map();

app.post('/api/proxy', authMiddleware, (req, res) => {
    const { deviceId, method, path, body } = req.body;
    if (!deviceId || !path) {
        return res.status(400).json({ error: 'deviceId and path required' });
    }

    const cmdId = uuidv4();
    const queue = commandQueues.get(deviceId) || [];
    queue.push({
        id: cmdId,
        command: JSON.stringify({ method: method || 'GET', path, body }),
        commandType: 'api_proxy',
        from: 'flutter',
        timestamp: Date.now(),
    });
    commandQueues.set(deviceId, queue);

    res.json({ commandId: cmdId, status: 'queued' });
});


// =============================================================================
// START (for local dev, Vercel handles this automatically)
// =============================================================================

const PORT = process.env.PORT || 3001;

if (process.env.NODE_ENV !== 'production') {
    app.listen(PORT, () => {
        console.log(`\n🪔 DIYA Relay Server running on http://localhost:${PORT}\n`);
    });
}

module.exports = app;
