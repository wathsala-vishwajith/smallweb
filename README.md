# Small Web Landing Page

React + Ant Design frontend with a Gin backend proxy/API for the Kagi Small Web feed.

## Project Structure

- `frontend/`: frontend app (Vite + React + TypeScript)
- `backend/`: Gin server
  - `GET /api/smallweb/feed` fetches and parses the Kagi Atom feed
  - serves frontend static build from `frontend/dist/`

## Local Development

Run these in separate terminals:

```bash
# Terminal 1: backend
cd backend
go mod tidy
go run .
```

```bash
# Terminal 2: frontend
cd frontend
pnpm install
pnpm dev
```

The Vite dev server proxies `/api/*` to `http://localhost:8080`.

## Production Build

```bash
cd frontend
pnpm install
pnpm build
cd ..
cd backend
go mod tidy
go build -o ../server .
cd ..
PORT=8080 ./server
```

## Render Deployment (Single Web Service)

Use one Render web service from the repo root:

- **Build Command**

```bash
cd frontend && pnpm install && pnpm build && cd .. && cd backend && go mod tidy && go build -o ../server .
```

- **Start Command**

```bash
./server
```

Set `PORT` from Render (default is handled automatically by Render).
