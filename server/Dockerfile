FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 COACH_MODE=off PORT=8080 COACH_CONTAINER=1
COPY requirements.txt requirements-mock.txt ./
# Cloud Shell and Cloud Build can use different Docker builders. This build
# requires neither a BuildKit-only mount nor any local certificate or secret.
RUN python -m pip install --no-cache-dir --disable-pip-version-check --only-binary=:all: \
        --timeout=60 --retries=4 --progress-bar=off -r requirements.txt \
    && python -m pip check
COPY --chown=65532:65532 coach/ ./coach/
# Which files this image was made of. The service reports it, so that an upgrade
# knows whether there is anything to do.
ARG BUILD=
ENV HIYORI_BUILD=$BUILD
USER 65532:65532
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:'+os.environ['PORT']+'/healthz', timeout=2)"
CMD ["python", "-m", "coach"]
