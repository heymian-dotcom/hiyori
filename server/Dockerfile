FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 COACH_MODE=off PORT=8080 COACH_CONTAINER=1
COPY requirements.txt requirements-mock.txt ./
# An optional local CA bundle can be mounted during builds behind a corporate proxy.
RUN --mount=type=secret,id=pip_ca \
    if [ -f /run/secrets/pip_ca ]; then export PIP_CERT=/run/secrets/pip_ca; fi \
    && python -m pip install --no-cache-dir --disable-pip-version-check --only-binary=:all: -r requirements.txt \
    && python -m pip check
COPY --chown=65532:65532 coach/ ./coach/
USER 65532:65532
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:'+os.environ['PORT']+'/healthz', timeout=2)"
CMD ["python", "-m", "coach"]
