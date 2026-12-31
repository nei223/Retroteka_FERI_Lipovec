FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

RUN addgroup --system retroteka && adduser --system --ingroup retroteka retroteka \
    && chown -R retroteka:retroteka /app

USER retroteka

CMD ["python", "manage.py", "runserver", "0.0.0.0:8000"]
