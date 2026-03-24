FROM python:3.11-slim

WORKDIR /app

RUN pip install --no-cache-dir uvicorn[standard] fastapi sqlalchemy asyncpg alembic

COPY . .

EXPOSE 3000

CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "3000", "--reload"]
