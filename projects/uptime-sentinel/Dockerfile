FROM python:3.11-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY uptime_sentinel ./uptime_sentinel
COPY config ./config
EXPOSE 8052
CMD ["python", "-m", "uptime_sentinel.app", "--port", "8052"]
