.PHONY: help up local-db down logs ps psql backend-build backend-run backend-test frontend-dev frontend-build etl-install etl-test sqlc-gen data-update verify-db verify-data smoke-api

SHELL := /bin/bash

help:  ## Show available targets
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z_-]+:.*?## / {printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)

up:  ## Start backend and frontend against the configured PostgreSQL server
	docker compose up -d

local-db:  ## Start the optional local development PostgreSQL server
	docker compose up -d --wait postgres

down:  ## Stop docker services
	docker compose down

logs:  ## Tail docker logs
	docker compose logs -f

ps:  ## List docker services
	docker compose ps

psql:  ## Open psql against the configured PostgreSQL server
	docker compose run --rm --no-deps psql -X

# --- Backend ---

backend-build:  ## Compile the Go server
	cd backend && go build ./...

backend-run:  ## Run the Go server locally (uses .env)
	cd backend && set -a && source ../.env && set +a && go run ./cmd/server

backend-test:  ## Run Go tests
	cd backend && go test ./...

sqlc-gen:  ## Regenerate sqlc query code
	cd backend && sqlc generate

# --- ETL ---

etl-install:  ## Create venv and install ETL package
	cd etl && python3 -m venv .venv && .venv/bin/pip install -q -e ".[dev]"

etl-test:  ## Run ETL tests
	cd etl && .venv/bin/pytest -q

# --- Frontend ---

frontend-dev:  ## Run Vite dev server
	cd frontend && npm run dev

frontend-build:  ## Production build
	cd frontend && npm run build

# --- Verification ---

data-update:  ## Refresh URA, HDB, OneMap and CEA data through the Compose ETL runner
	./scripts/update_data.sh

verify-db:  ## Run DB sanity checks (counts, PSF distribution, geocode coverage)
	docker compose run --rm --no-deps -T psql -X -v ON_ERROR_STOP=1 < infra/verify.sql

verify-data:  ## Report source counts/freshness and fail on stale live feeds
	docker compose run --rm --no-deps -T psql -X -v ON_ERROR_STOP=1 < infra/verify_data_update.sql

smoke-api:  ## Smoke-test all API endpoints (backend must be running)
	./scripts/smoke_api.sh
