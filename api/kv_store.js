/**
 * DIYA - KV Store Wrapper
 * Wrapper for Vercel KV storage operations
 */

// In production, use Vercel KV
// For local dev, use in-memory store

const USE_VERCEL_KV = process.env.VERCEL_ENV === 'production';

let kv;
if (USE_VERCEL_KV) {
    try {
        kv = require('@vercel/kv');
    } catch (e) {
        console.warn('[KV] Vercel KV not available, using in-memory store');
    }
}

// In-memory fallback for local development
const memoryStore = new Map();

class KVStore {
    // Hash operations
    async hset(key, field, value) {
        if (USE_VERCEL_KV && kv) {
            return await kv.hset(key, { [field]: value });
        }
        const hash = memoryStore.get(key) || {};
        hash[field] = value;
        memoryStore.set(key, hash);
        return 1;
    }

    async hget(key, field) {
        if (USE_VERCEL_KV && kv) {
            return await kv.hget(key, field);
        }
        const hash = memoryStore.get(key) || {};
        return hash[field];
    }

    async hgetall(key) {
        if (USE_VERCEL_KV && kv) {
            return await kv.hgetall(key);
        }
        return memoryStore.get(key) || {};
    }

    async hdel(key, field) {
        if (USE_VERCEL_KV && kv) {
            return await kv.hdel(key, field);
        }
        const hash = memoryStore.get(key) || {};
        delete hash[field];
        memoryStore.set(key, hash);
        return 1;
    }

    // String operations with TTL
    async setex(key, seconds, value) {
        if (USE_VERCEL_KV && kv) {
            return await kv.setex(key, seconds, value);
        }
        memoryStore.set(key, value);
        setTimeout(() => memoryStore.delete(key), seconds * 1000);
        return 'OK';
    }

    async get(key) {
        if (USE_VERCEL_KV && kv) {
            return await kv.get(key);
        }
        return memoryStore.get(key);
    }

    async set(key, value) {
        if (USE_VERCEL_KV && kv) {
            return await kv.set(key, value);
        }
        memoryStore.set(key, value);
        return 'OK';
    }

    async del(key) {
        if (USE_VERCEL_KV && kv) {
            return await kv.del(key);
        }
        memoryStore.delete(key);
        return 1;
    }

    // List operations
    async lpush(key, ...values) {
        if (USE_VERCEL_KV && kv) {
            return await kv.lpush(key, ...values);
        }
        const list = memoryStore.get(key) || [];
        list.unshift(...values);
        memoryStore.set(key, list);
        return list.length;
    }

    async lrange(key, start, stop) {
        if (USE_VERCEL_KV && kv) {
            return await kv.lrange(key, start, stop);
        }
        const list = memoryStore.get(key) || [];
        return list.slice(start, stop === -1 ? undefined : stop + 1);
    }

    async ltrim(key, start, stop) {
        if (USE_VERCEL_KV && kv) {
            return await kv.ltrim(key, start, stop);
        }
        const list = memoryStore.get(key) || [];
        const trimmed = list.slice(start, stop === -1 ? undefined : stop + 1);
        memoryStore.set(key, trimmed);
        return 'OK';
    }

    // Increment
    async incr(key) {
        if (USE_VERCEL_KV && kv) {
            return await kv.incr(key);
        }
        const val = (memoryStore.get(key) || 0) + 1;
        memoryStore.set(key, val);
        return val;
    }
}

module.exports = new KVStore();
