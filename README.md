# EDs Tracker

A local-first personal finance web application for tracking expenses, bank statements, and credit card installments.

## Tech Stack

- **Backend:** Java 25 (LTS), Spring Boot 4.2.0, PostgreSQL, Flyway
- **Frontend:** TypeScript, React, Tailwind CSS
- **Infrastructure & CI:** Docker, Docker Compose, GitHub Actions

## Quick Start

### Option 1: Docker Compose (Full Backend Stack)

1. *(Optional)* Copy `.env.example` to `.env` to override default credentials or ports (`BACKEND_PORT`, `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`).
2. Start PostgreSQL and the backend:

   ```bash
   docker compose up --build
   ```

3. Stop the stack (preserves the PostgreSQL named volume):

   ```bash
   docker compose down
   ```

### Option 2: Local Host Development

Start only PostgreSQL in Docker and run Spring Boot locally:

```bash
docker compose up -d postgres
cd backend
```

- **macOS / Linux:** `./mvnw spring-boot:run`
- **Windows (PowerShell):** `.\mvnw.cmd spring-boot:run`

Run the automated test suite (requires Docker for Testcontainers):

- **macOS / Linux:** `./mvnw test`
- **Windows (PowerShell):** `.\mvnw.cmd test`

## Endpoints

| Path | Description |
| :--- | :--- |
| `http://localhost:8080/actuator/health` | Health check (`status: UP`) |
| `http://localhost:8080/swagger-ui/index.html` | Interactive Swagger UI |
| `http://localhost:8080/v3/api-docs` | OpenAPI 3 JSON schema |
| `http://localhost:8080/api/accounts` | Accounts CRUD and balance reconciliation |
| `http://localhost:8080/api/categories` | Categories CRUD |
| `http://localhost:8080/api/transactions` | Transactions CRUD and filtering |
| `http://localhost:8080/api/imports` | CSV bank statement import with deduplication |

## Project Status & Documentation

- **Status:** Phase 1 (Core Backend & CSV Import MVP) — relational schema (`accounts`, `categories`, `transactions`, `account_balance_snapshots`), CRUD and filtering REST APIs, account balance reconciliation, Nubank and Mercado Pago CSV statement parsers with deterministic deduplication, OpenAPI/Swagger UI, Testcontainers integration tests, and Dockerized backend packaging.
- **Architecture Decision Records:** See [`docs/adr/`](./docs/adr/).
