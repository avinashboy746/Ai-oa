FROM pytorch/pytorch:2.4.1-cuda12.1-cudnn9-runtime

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY serve.py dataset_pipeline.py train_lora.py ./
COPY data ./data

ENV OA_BASE_MODEL=Qwen/Qwen3-0.6B
ENV OA_MODEL_VERSION=oa-ai-v1-beta
ENV PORT=8000

EXPOSE 8000
CMD ["uvicorn", "serve:app", "--host", "0.0.0.0", "--port", "8000"]
