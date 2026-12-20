# All-in-one image: Next.js web app + Python forensics engine in one container.
# Used for single-container hosts such as Hugging Face Spaces (Docker SDK), Render or Railway.
#   docker build -t ai-media-forensics .
#   docker run -p 7860:7860 ai-media-forensics

# ---------- 1. build the Next.js app ----------
FROM node:20-slim AS web
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ---------- 2. runtime: python + node ----------
FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 \
    PORT=7860 HOSTNAME=0.0.0.0 \
    FORENSICS_ENGINE_URL=http://127.0.0.1:8000 DATA_DIR=/data

RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 curl ca-certificates \
    && curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY forensics-engine/requirements.txt forensics-engine/requirements.txt
RUN pip install --index-url https://download.pytorch.org/whl/cpu torch torchvision \
    && pip install -r forensics-engine/requirements.txt

COPY forensics-engine forensics-engine
COPY --from=web /web/.next/standalone ./web
COPY --from=web /web/.next/static ./web/.next/static
COPY --from=web /web/public ./web/public
COPY docker/start.sh /app/start.sh

# Hugging Face Spaces runs containers as uid 1000
RUN mkdir -p /data && chmod -R 777 /data /app/forensics-engine/weights && chmod +x /app/start.sh
EXPOSE 7860
CMD ["/app/start.sh"]
