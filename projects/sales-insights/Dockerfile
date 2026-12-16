FROM python:3.11-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY sales_insights ./sales_insights
COPY data ./data
EXPOSE 8051
CMD ["python", "-m", "sales_insights.app", "--host", "0.0.0.0", "--port", "8051"]
