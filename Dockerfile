FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY server ./server
COPY web/dist ./web/dist
# Attach a disk at /data in the host's settings. Railway refuses a VOLUME line here.
RUN mkdir -p /data
ENV DB_PATH=/data/buildpark.db
# One worker only: who is where is held in memory. The proxy setting assumes a host such as Render, Railway or Fly sits in front.
CMD ["sh","-c","exec uvicorn server.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
