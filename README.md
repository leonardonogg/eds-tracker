# EDs Tracker

A local-first personal finance web application for tracking expenses, bank statements, and credit card installments.

## Tech Stack

- **Backend:** Java 25 (LTS), Spring Boot 4.2.0, PostgreSQL, Flyway
- **Frontend:** TypeScript, React, Tailwind CSS
- **Infrastructure & CI:** Docker, Docker Compose, GitHub Actions

## Quick Start

### Option 1: Full Stack via Docker Compose

1. *(Optional)* Copy `.env.example` to `.env` to override default credentials or ports (`FRONTEND_PORT`, `BACKEND_PORT`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`).
2. Build and start PostgreSQL, the backend, and the frontend:

   ```bash
   docker compose up --build
   ```

3. Open **EDs Tracker** at `http://localhost:3000` (Nginx serves the SPA and proxies `/api/*` requests to the backend).
4. Stop the stack (preserves the PostgreSQL named volume):

   ```bash
   docker compose down
   ```

### Option 2: Local Host Development

Start only PostgreSQL in Docker, then run the backend and frontend locally:

1. **PostgreSQL:**

   ```bash
   docker compose up -d postgres
   ```

2. **Backend (`backend/`):**

   ```bash
   cd backend
   ```

   - **macOS / Linux:** `./mvnw spring-boot:run`
   - **Windows (PowerShell):** `.\mvnw.cmd spring-boot:run`

   Run backend tests (requires Docker for Testcontainers):

   - **macOS / Linux:** `./mvnw verify`
   - **Windows (PowerShell):** `.\mvnw.cmd verify`

3. **Frontend (`frontend/`):**

   In a new terminal from the repository root:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

   Vite serves the UI at `http://localhost:5173` and proxies `/api` to `http://127.0.0.1:8080`.

   Run frontend checks:

   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run build
   ```

## Supported Bank Statements

Built-in CSV statement parsers currently target Brazilian banks:

- **Nubank:** Checking Account (`,`) and Credit Card (`,`)
- **Mercado Pago:** Checking Account (`;`, includes optional closing balance detection)

## Endpoints

| Path | Description |
| :--- | :--- |
| `http://localhost:3000` | EDs Tracker Web UI (with `/api/*` proxied to `backend:8080`) |
| `http://localhost:8080/actuator/health` | Health check (`status: UP`) |
| `http://localhost:8080/swagger-ui/index.html` | Interactive Swagger UI |
| `http://localhost:8080/v3/api-docs` | OpenAPI 3 JSON schema |
| `http://localhost:8080/api/accounts` | Accounts CRUD and balance reconciliation |
| `http://localhost:8080/api/categories` | Categories CRUD |
| `http://localhost:8080/api/transactions` | Transactions CRUD, filtering, summary, and bulk actions |
| `http://localhost:8080/api/imports` | CSV bank statement import with deduplication |

## Project Status & Documentation

- **Status:** Phase 2 (Web Frontend Core & Dockerized Full Stack) — React + TypeScript + Tailwind CSS single-workspace UI (grouped account tabs, balance summary and reconciliation details, month carousel, filtered spending summary bar, transaction CRUD with inline/bulk categorization, and CSV import modal with opt-in statement balance confirmation), powered by the Phase 1 Spring Boot REST API and packaged via Docker Compose.
- **Architecture Decision Records:** See [`docs/adr/`](./docs/adr/).
