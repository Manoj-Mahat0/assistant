# 🪔 DIYA Relay Server

Serverless relay server for DIYA Personal Assistant. Deployed on Vercel.

## 🚀 Quick Deploy

### Option 1: Deploy from GitHub (Recommended)
1. Push code to GitHub
2. Go to [Vercel Dashboard](https://vercel.com/new)
3. Import repository: `Manoj-Mahat0/assistant`
4. Set root directory to: `relay`
5. Add environment variables:
   - `DIYA_RELAY_TOKEN` = your-secret-token
6. Deploy!

### Option 2: Deploy from CLI
```bash
cd relay
npm install
vercel login
vercel --prod
```

## 🔧 Environment Variables

Set these in Vercel Dashboard → Settings → Environment Variables:

| Variable | Description | Example |
|----------|-------------|---------|
| `DIYA_RELAY_TOKEN` | Secret token for authentication | `my-super-secret-token-123` |
| `VERCEL_ENV` | Environment (auto-set by Vercel) | `production` |

## 📦 Vercel KV Setup

1. Create KV store:
```bash
vercel kv create diya-kv
```

2. Link to project in Vercel Dashboard
3. KV environment variables will be auto-added

## 🧪 Testing

### Health Check
```bash
curl https://your-relay-url.vercel.app/api/health
```

Expected response:
```json
{
  "status": "online",
  "name": "DIYA Relay",
  "version": "1.0.0"
}
```

### Register Device
```bash
curl -X POST https://your-relay-url.vercel.app/api/register \
  -H "x-diya-token: your-secret-token" \
  -H "Content-Type: application/json" \
  -d '{"deviceId":"test-pc","deviceType":"PC","info":{"hostname":"test"}}'
```

### List Devices
```bash
curl https://your-relay-url.vercel.app/api/devices \
  -H "x-diya-token: your-secret-token"
```

## 📡 API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/health` | GET | Health check |
| `/api/register` | POST | Register device |
| `/api/devices` | GET | List devices |
| `/api/command` | POST | Send command |
| `/api/poll/:deviceId` | GET | Poll commands |
| `/api/response` | POST | Submit response |
| `/api/response/:commandId` | GET | Get response |

## 🔐 Security

- All endpoints (except health) require authentication
- Token passed via `x-diya-token` header
- Rate limiting enabled
- HTTPS enforced by Vercel

## 📊 Monitoring

View logs in Vercel Dashboard:
```bash
vercel logs
```

Or in real-time:
```bash
vercel logs --follow
```

## 🐛 Troubleshooting

### Deployment fails
- Check `vercel.json` is correct
- Check `package.json` has all dependencies
- Check Node.js version (18+)

### KV not working
- Ensure KV store is created
- Ensure KV is linked to project
- Check environment variables

### Authentication fails
- Check `DIYA_RELAY_TOKEN` is set
- Check token matches in PC server and mobile app

## 📝 Local Development

```bash
npm install
npm run dev
```

Server runs on http://localhost:3001

Note: Uses in-memory storage in dev mode. Use Vercel KV in production.

## 🔄 Updates

To update deployment:
```bash
git push origin main
```

Vercel will auto-deploy on push (if connected to GitHub).

Or manually:
```bash
vercel --prod
```

## 📄 License

MIT License - See LICENSE file in root directory
