.PHONY: install dev docker-up docker-down train seed test lint build clean

# ── Variables ───────────────────────────────────────────────────────────────
BACKEND_DIR := backend
FRONTEND_DIR := frontend
PYTHON := python3
PIP := pip3

# ── Install ─────────────────────────────────────────────────────────────────
install: install-backend install-frontend

install-backend:
	@echo "Installing backend dependencies..."
	cd $(BACKEND_DIR) && $(PIP) install -r requirements.txt

install-frontend:
	@echo "Installing frontend dependencies..."
	cd $(FRONTEND_DIR) && npm install

# ── Development ─────────────────────────────────────────────────────────────
dev: dev-backend dev-frontend

dev-backend:
	@echo "Starting backend dev server..."
	cd $(BACKEND_DIR) && uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

dev-frontend:
	@echo "Starting frontend dev server..."
	cd $(FRONTEND_DIR) && npm run dev

# ── Docker ──────────────────────────────────────────────────────────────────
docker-up:
	@echo "Starting all services with Docker Compose..."
	docker-compose up -d
	@echo "Services started:"
	@echo "  - Backend:  http://localhost:8000"
	@echo "  - Frontend: http://localhost:3000"
	@echo "  - Postgres: localhost:5432"
	@echo "  - Redis:    localhost:6379"

docker-down:
	@echo "Stopping all services..."
	docker-compose down

docker-logs:
	docker-compose logs -f

docker-build:
	docker-compose build --no-cache

# ── ML Training ─────────────────────────────────────────────────────────────
train:
	@echo "Training CaneIQ ML models..."
	$(PYTHON) scripts/train_models.py

# ── Database ─────────────────────────────────────────────────────────────────
seed:
	@echo "Seeding database with synthetic data..."
	$(PYTHON) scripts/seed_db.py

# ── Demo ────────────────────────────────────────────────────────────────────
demo:
	@echo "Running live grading simulation..."
	$(PYTHON) scripts/demo_simulation.py

# ── Testing ─────────────────────────────────────────────────────────────────
test:
	@echo "Running backend tests..."
	cd $(BACKEND_DIR) && $(PYTHON) -m pytest tests/ -v --asyncio-mode=auto

test-coverage:
	cd $(BACKEND_DIR) && $(PYTHON) -m pytest tests/ -v --cov=app --cov-report=html

# ── Linting ─────────────────────────────────────────────────────────────────
lint: lint-backend lint-frontend

lint-backend:
	@echo "Linting backend..."
	cd $(BACKEND_DIR) && ruff check app/ tests/ || true

lint-frontend:
	@echo "Linting frontend..."
	cd $(FRONTEND_DIR) && npm run lint || true

format:
	cd $(BACKEND_DIR) && ruff format app/ tests/ || true

# ── Build ────────────────────────────────────────────────────────────────────
build:
	@echo "Building frontend for production..."
	cd $(FRONTEND_DIR) && npm run build

# ── Clean ────────────────────────────────────────────────────────────────────
clean:
	find . -type d -name __pycache__ -exec rm -rf {} + 2>/dev/null || true
	find . -type f -name "*.pyc" -delete 2>/dev/null || true
	cd $(FRONTEND_DIR) && rm -rf .next node_modules 2>/dev/null || true
	@echo "Clean complete."

# ── Help ─────────────────────────────────────────────────────────────────────
help:
	@echo ""
	@echo "CaneIQ Makefile targets:"
	@echo "  install      - Install all dependencies"
	@echo "  dev          - Start dev servers (backend + frontend)"
	@echo "  docker-up    - Start all services with Docker Compose"
	@echo "  docker-down  - Stop all Docker services"
	@echo "  train        - Train ML models"
	@echo "  seed         - Seed the database"
	@echo "  demo         - Run grading simulation"
	@echo "  test         - Run tests"
	@echo "  lint         - Lint all code"
	@echo "  build        - Build frontend for production"
	@echo "  clean        - Remove build artifacts"
	@echo ""
