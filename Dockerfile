FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PMP_HOST=0.0.0.0 \
    PMP_PORT=8080 \
    PMP_DB_PATH=/app/data/pmp_lifecycle.db \
    PMP_SEED_DEMO=0

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -r pmp \
    && useradd -r -g pmp pmp \
    && mkdir -p /app/data \
    && chown -R pmp:pmp /app

COPY requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=pmp:pmp pmp ./pmp
COPY --chown=pmp:pmp static ./static
COPY --chown=pmp:pmp 制度文件/项目管理制度梳理.md ./制度文件/项目管理制度梳理.md
COPY --chown=pmp:pmp run.py ./run.py

USER pmp

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=8s --retries=3 \
    CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/api/meta', timeout=3)" || exit 1

CMD ["python3", "run.py"]
