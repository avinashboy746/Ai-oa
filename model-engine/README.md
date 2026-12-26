# OA AI V1 — Self-Hosted Model Engine

This directory lives inside your existing OA AI repository and powers **OA AI V1** using a real lightweight open-weight foundation model (**Qwen3 0.6B** by default) with incremental **LoRA** adapters.

> **Honest note:** Vercel and standard web preview containers do not provide GPUs. Run `serve.py` and `train_lora.py` on an external GPU/VPS server (RunPod, Vast.ai, Lambda Labs, Modal, or a Linux server) and connect it to your existing OA AI backend via environment variables.

## 1. Quick Start (Inference Server)

```bash
cd model-engine
pip install -r requirements.txt
export OA_BASE_MODEL="Qwen/Qwen3-0.6B"
export OA_MODEL_VERSION="oa-ai-v1-beta"
export OA_MODEL_API_KEY="your-strong-random-server-token"
uvicorn serve:app --host 0.0.0.0 --port 8000
```

Put a reverse proxy (HTTPS via Caddy/Nginx/Cloudflare) in front of port `8000`, then configure these **server-side** environment variables in your OA AI backend (Vercel Environment Variables or AI Studio **Settings > Secrets**):

```env
OA_MODEL_ENDPOINT=https://your-model-server.example.com
OA_MODEL_API_KEY=your-strong-random-server-token
```

In your OA AI **Admin Dashboard → Models & Providers**, switch **OA AI V1** to **OA AI V1 Self-Hosted Engine**.

## 2. Dataset Pipeline (150,000 Initial + 200,000+ Monthly)

`data/sample_seed.jsonl` contains only **8 original starter format examples** to demonstrate schema structure (never fabricated training data). Source properly licensed datasets (for example Indic/Hindi instruction datasets, curated MIT/Apache coding Q&A, and your own original Minecraft/Discord/VPS/DNS logs) and process them incrementally:

```bash
# Initial 150,000-example build
python dataset_pipeline.py \
  --inputs data/hindi.jsonl data/english.jsonl data/coding.jsonl data/minecraft.jsonl data/discord.jsonl data/vps.jsonl \
  --output data/oa_v1_master.jsonl \
  --report data/report_initial.json

# Monthly 200,000+ incremental update (deduplicates against existing master!)
python dataset_pipeline.py \
  --inputs data/month_2_raw.jsonl \
  --existing data/oa_v1_master.jsonl \
  --output data/month_2_delta.jsonl \
  --report data/report_month_2.json
```

## 3. Incremental LoRA Fine-Tuning (No Full Retraining)

```bash
# First beta checkpoint
python train_lora.py \
  --base-model Qwen/Qwen3-0.6B \
  --dataset data/oa_v1_master.jsonl \
  --output-dir checkpoints/oa-ai-v1-v1.0 \
  --epochs 1 --batch-size 4 --lr 2e-4

# Next monthly incremental update resuming from previous adapter
python train_lora.py \
  --base-model Qwen/Qwen3-0.6B \
  --resume-adapter checkpoints/oa-ai-v1-v1.0 \
  --dataset data/month_2_delta.jsonl \
  --output-dir checkpoints/oa-ai-v1-v1.1 \
  --epochs 1 --batch-size 4 --lr 1e-4
```

Then restart `serve.py` with `OA_ADAPTER_PATH=checkpoints/oa-ai-v1-v1.1` and record the version in **Admin Dashboard → Model Studio** (rollback is just switching back to the previous checkpoint path).

## 4. Fast-Changing Facts (RAG Instead of Retraining)

Use **Admin Dashboard → Model Studio → Knowledge Base (RAG)** for frequently changing information (Minecraft releases, Discord.js updates, DNS/hosting guides). Those snippets are automatically retrieved and passed to OA AI V1 at chat time without retraining.
