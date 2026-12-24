"""Runs one local open-weight model over one half of the plans. Offline, on this laptop.

usage: run_model.py <short name> <model folder> <tune|held-out>
"""
import hashlib, json, os, re, sys, time
from pathlib import Path

os.environ["HF_HUB_OFFLINE"] = "1"
here = Path(__file__).resolve().parent
name, folder, half = sys.argv[1:4]
prompt = (here / "prompt.txt").read_text()

if half == "held-out":
    frozen = json.loads((here / "results/frozen.json").read_text())
    if frozen["prompt"] != hashlib.sha256(prompt.encode()).hexdigest() or frozen["model"] != name:
        sys.exit("The prompt or model isn't the frozen one.")

import mlx.core as mx
from mlx_vlm import generate, load

model, processor = load(folder)
tokenizer = getattr(processor, "tokenizer", processor)
out = {}
start = time.time()
for plan in json.loads((here / "split.json").read_text())[half]:
    text = (here / f"plans/{plan}.txt").read_text().strip()
    messages = [{"role": "user", "content": prompt + text}]
    try:
        chat = tokenizer.apply_chat_template(messages, add_generation_prompt=True, tokenize=False, enable_thinking=False)
    except TypeError:
        chat = tokenizer.apply_chat_template(messages, add_generation_prompt=True, tokenize=False)
    mx.random.seed(0)
    reply = generate(model, processor, chat, max_tokens=900, temperature=0.0, verbose=False)
    reply = getattr(reply, "text", reply)
    found = re.search(r"\{.*\}", re.sub(r"<think>.*?</think>", "", reply, flags=re.S), re.S)
    try:
        items = json.loads(found.group(0))
    except Exception:
        items = None
    out[plan] = {"items": items, "raw": reply}
    print(plan, "ok" if items else "NOT JSON", round(time.time() - start), "s", flush=True)
(here / f"results/{name}-{half}.json").write_text(json.dumps({"model": name, "seconds": round(time.time() - start), "plans": out}, indent=1))
