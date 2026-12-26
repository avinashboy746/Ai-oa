"""
OA AI V1 — Self-Hosted OpenAI-Compatible Inference Server
Runs lightweight open-weight foundation model (default: Qwen/Qwen3-0.6B)
with optional incremental LoRA adapter checkpoint and real SSE streaming.

Deploy on an external GPU/CPU server (RunPod, Lambda, Vast.ai, Linux VPS, or Docker).
Never expose OA_MODEL_API_KEY in frontend code; configure it in your OA AI backend.
"""

from __future__ import annotations

import hmac
import json
import os
import threading
import time
import uuid
from typing import Any, Generator, List, Optional

import torch
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse
from peft import PeftModel
from pydantic import BaseModel, Field
from transformers import AutoModelForCausalLM, AutoTokenizer, TextIteratorStreamer

BASE_MODEL = os.getenv("OA_BASE_MODEL", "Qwen/Qwen3-0.6B")
ADAPTER_PATH = os.getenv("OA_ADAPTER_PATH", "").strip()
MODEL_VERSION = os.getenv("OA_MODEL_VERSION", "oa-ai-v1-beta")
API_KEY = os.getenv("OA_MODEL_API_KEY", "").strip()
MAX_NEW_TOKENS_CAP = int(os.getenv("OA_MAX_NEW_TOKENS", "1024"))

DEFAULT_SYSTEM_PROMPT = (
    "You are OA AI V1, a fast, helpful, occasionally witty bilingual assistant "
    "fluent in Hindi and English. You help with everyday conversation, coding "
    "(HTML, CSS, JS, Python, Node.js, Discord.js), Minecraft, Linux/VPS hosting, "
    "domains, DNS, and technical troubleshooting. Give clear, concise answers."
)

app = FastAPI(title="OA AI V1 Model Server", version="1.0.0")

model_state: dict[str, Any] = {
    "loaded": False,
    "error": None,
    "device": "cpu",
    "dtype": "float32",
    "tokenizer": None,
    "model": None,
    "loaded_at": None,
    "last_latency_ms": None,
    "adapter_loaded": False,
}


def load_engine() -> None:
    try:
        device = "cuda" if torch.cuda.is_available() else "cpu"
        dtype = torch.bfloat16 if (device == "cuda" and torch.cuda.is_bf16_supported()) else (
            torch.float16 if device == "cuda" else torch.float32
        )

        tokenizer = AutoTokenizer.from_pretrained(BASE_MODEL, trust_remote_code=False)
        if tokenizer.pad_token is None:
            tokenizer.pad_token = tokenizer.eos_token

        model = AutoModelForCausalLM.from_pretrained(
            BASE_MODEL,
            torch_dtype=dtype,
            device_map="auto" if device == "cuda" else None,
            low_cpu_mem_usage=True,
            trust_remote_code=False,
        )
        if device == "cpu":
            model.to(device)

        adapter_loaded = False
        if ADAPTER_PATH and os.path.isdir(ADAPTER_PATH):
            model = PeftModel.from_pretrained(model, ADAPTER_PATH)
            adapter_loaded = True

        model.eval()
        model_state.update(
            {
                "loaded": True,
                "error": None,
                "device": device,
                "dtype": str(dtype),
                "tokenizer": tokenizer,
                "model": model,
                "loaded_at": int(time.time()),
                "adapter_loaded": adapter_loaded,
            }
        )
    except Exception as exc:  # pragma: no cover
        model_state["loaded"] = False
        model_state["error"] = str(exc)


@app.on_event("startup")
def on_startup() -> None:
    threading.Thread(target=load_engine, daemon=True).start()


def verify_api_key(authorization: Optional[str] = Header(default=None)) -> None:
    if not API_KEY:
        return
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Bearer API key.")
    provided = authorization[7:].strip()
    if not hmac.compare_digest(provided, API_KEY):
        raise HTTPException(status_code=403, detail="Invalid model API key.")


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatCompletionRequest(BaseModel):
    model: Optional[str] = MODEL_VERSION
    messages: List[ChatMessage] = Field(min_length=1)
    max_tokens: Optional[int] = 768
    temperature: Optional[float] = 0.7
    top_p: Optional[float] = 0.9
    stream: Optional[bool] = True


def format_prompt(messages: List[ChatMessage]) -> str:
    tokenizer = model_state["tokenizer"]
    chat: List[dict[str, str]] = []
    has_system = any(m.role == "system" for m in messages)
    if not has_system:
        chat.append({"role": "system", "content": DEFAULT_SYSTEM_PROMPT})
    for m in messages[-20:]:
        role = m.role if m.role in ("system", "user", "assistant") else "user"
        chat.append({"role": role, "content": m.content[:12000]})
    return tokenizer.apply_chat_template(
        chat,
        tokenize=False,
        add_generation_prompt=True,
    )


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ready" if model_state["loaded"] else ("error" if model_state["error"] else "loading"),
        "model_version": MODEL_VERSION,
        "base_model": BASE_MODEL,
        "adapter_loaded": model_state["adapter_loaded"],
        "device": model_state["device"],
        "dtype": model_state["dtype"],
        "loaded_at": model_state["loaded_at"],
        "last_latency_ms": model_state["last_latency_ms"],
        "error": model_state["error"],
    }


@app.post("/v1/chat/completions", dependencies=[Depends(verify_api_key)])
def chat_completions(req: ChatCompletionRequest):
    if not model_state["loaded"]:
        raise HTTPException(
            status_code=503,
            detail=model_state["error"] or "OA AI V1 model is still loading into memory.",
        )

    tokenizer = model_state["tokenizer"]
    model = model_state["model"]
    max_new = max(16, min(req.max_tokens or 768, MAX_NEW_TOKENS_CAP))
    temperature = max(0.05, min(float(req.temperature or 0.7), 1.5))
    top_p = max(0.1, min(float(req.top_p or 0.9), 1.0))

    prompt = format_prompt(req.messages)
    inputs = tokenizer(prompt, return_tensors="pt").to(model.device)
    completion_id = f"chatcmpl-{uuid.uuid4().hex[:16]}"
    created = int(time.time())
    start_ts = time.time()

    if req.stream:
        streamer = TextIteratorStreamer(
            tokenizer,
            skip_prompt=True,
            skip_special_tokens=True,
            timeout=60.0,
        )
        gen_kwargs = {
            **inputs,
            "streamer": streamer,
            "max_new_tokens": max_new,
            "do_sample": True,
            "temperature": temperature,
            "top_p": top_p,
            "pad_token_id": tokenizer.pad_token_id,
        }

        thread = threading.Thread(target=model.generate, kwargs=gen_kwargs, daemon=True)
        thread.start()

        def sse_events() -> Generator[str, None, None]:
            try:
                for text_piece in streamer:
                    if not text_piece:
                        continue
                    payload = {
                        "id": completion_id,
                        "object": "chat.completion.chunk",
                        "created": created,
                        "model": MODEL_VERSION,
                        "choices": [
                            {"index": 0, "delta": {"content": text_piece}, "finish_reason": None}
                        ],
                    }
                    yield f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"
                model_state["last_latency_ms"] = int((time.time() - start_ts) * 1000)
                done_payload = {
                    "id": completion_id,
                    "object": "chat.completion.chunk",
                    "created": created,
                    "model": MODEL_VERSION,
                    "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
                }
                yield f"data: {json.dumps(done_payload)}\n\n"
                yield "data: [DONE]\n\n"
            finally:
                thread.join(timeout=5.0)

        return StreamingResponse(sse_events(), media_type="text/event-stream")

    with torch.no_grad():
        output_ids = model.generate(
            **inputs,
            max_new_tokens=max_new,
            do_sample=True,
            temperature=temperature,
            top_p=top_p,
            pad_token_id=tokenizer.pad_token_id,
        )
    generated = output_ids[0][inputs["input_ids"].shape[1] :]
    answer = tokenizer.decode(generated, skip_special_tokens=True).strip()
    model_state["last_latency_ms"] = int((time.time() - start_ts) * 1000)

    return {
        "id": completion_id,
        "object": "chat.completion",
        "created": created,
        "model": MODEL_VERSION,
        "choices": [
            {
                "index": 0,
                "message": {"role": "assistant", "content": answer},
                "finish_reason": "stop",
            }
        ],
    }
