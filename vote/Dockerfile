# base defines a base stage that uses the official python runtime base image
FROM python:3.12-slim AS base

# Add curl for healthcheck
RUN apt-get update && \
    apt-get install -y --no-install-recommends curl && \
    rm -rf /var/lib/apt/lists/*

# Set the application directory
WORKDIR /usr/local/app

# Install our requirements.txt
COPY requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# dev defines a stage for development, where it'll watch for filesystem changes
FROM base AS dev
RUN pip install watchdog
ENV FLASK_ENV=development
CMD ["python", "app.py"]

# final defines the stage that will bundle the application for production
FROM base AS final

# Copy our code from the current folder to the working directory inside the container
COPY . .

# Make port 80 available for links and/or publish
EXPOSE 80

# PDC project: shared directory for multiprocess Prometheus metrics, plus a healthcheck
ENV PROMETHEUS_MULTIPROC_DIR=/tmp/prometheus
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 CMD curl -fs http://localhost/health || exit 1

# Define our command to be run when launching the container
# PDC project: the metrics directory is reset on start and gunicorn.conf.py is loaded; flags otherwise as upstream
CMD ["sh", "-c", "rm -rf \"$PROMETHEUS_MULTIPROC_DIR\" && mkdir -p \"$PROMETHEUS_MULTIPROC_DIR\" && exec gunicorn app:app -c gunicorn.conf.py -b 0.0.0.0:80 --log-file - --access-logfile - --workers ${GUNICORN_WORKERS:-4} --keep-alive 0"]
