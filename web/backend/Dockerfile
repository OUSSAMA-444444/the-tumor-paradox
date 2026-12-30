# Build from the repository root. Private inputs are mounted read-only at runtime.
FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    TUMOR_DEVICE=cpu TUMOR_CHECKPOINTS=/private/checkpoints.zip
COPY web/backend/requirements*.txt ./
RUN python -m pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch==2.15.0+cpu \
    && python -m pip install --no-cache-dir -r requirements-cpu.txt \
    && python -m pip check
COPY dataset_integrity.py ./
COPY configs/*.json ./configs/
COPY src/ ./src/
COPY scripts/prepare_colab_bundle.py scripts/evaluate_independent_test.py scripts/evaluate_phase7.py ./scripts/
COPY web/examples.py ./web/
COPY web/backend/app/*.py ./web/backend/app/
USER 1000:1000
RUN python -c "from web.backend.app.main import app"
EXPOSE 8000
HEALTHCHECK --start-period=90s --interval=30s --timeout=5s \
  CMD ["python", "-c", "from urllib.request import urlopen; urlopen('http://127.0.0.1:8000/api/models', timeout=4).close()"]
CMD ["python", "-m", "uvicorn", "web.backend.app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--no-access-log", "--no-proxy-headers"]
