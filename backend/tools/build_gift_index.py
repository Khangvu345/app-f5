"""Build with Python, numpy, tokenizers 0.22.2, onnxruntime 1.25.0 and a local model directory.
Model: https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726dd34fb83930e26aab4e9ac3899aa1fa78
Use tokenizer.json and onnx/model_quantized.onnx, both saved directly in that directory.
"""
import hashlib
import json
import re
import sys
import unicodedata
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

resources = Path(__file__).resolve().parents[1] / "src/main/resources"
model = Path(sys.argv[1])
for name, digest in {
    "tokenizer.json": "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39",
    "model_quantized.onnx": "f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193",
}.items():
    if hashlib.sha256((model / name).read_bytes()).hexdigest() != digest:
        raise ValueError("Check model revision: " + name)

tokenizer = Tokenizer.from_file(str(model / "tokenizer.json"))
tokenizer.enable_padding(pad_id=1)
options = ort.SessionOptions()
options.intra_op_num_threads = 3
session = ort.InferenceSession(str(model / "model_quantized.onnx"), options,
                               providers=["CPUExecutionProvider"])


def encode(texts):
    for start in range(0, len(texts), 16):
        batch = tokenizer.encode_batch(texts[start:start + 16])
        ids = np.array([x.ids for x in batch], dtype=np.int64)
        mask = np.array([x.attention_mask for x in batch], dtype=np.int64)
        hidden = session.run(None, {"input_ids": ids, "attention_mask": mask,
                                    "token_type_ids": np.zeros_like(ids)})[0]
        pooled = (hidden * mask[:, :, None]).sum(1) / mask.sum(1, keepdims=True)
        yield from pooled / np.linalg.norm(pooled, axis=1, keepdims=True)


def norm(text):
    return unicodedata.normalize("NFC", " ".join(text.lower().split()))


catalog = json.loads((resources / "db/setup/gift-catalog-1000.json").read_text("utf8"))
# Only public catalog text and generic phrases. Never index personal profiles.
entries = {}
phrases = set()
for item in catalog:
    tags = sorted({norm(tag) for tag in [item["category"], *item["tags"]]})
    title = norm(item["title"])
    key = "p:" + title + "|" + "|".join(tags)
    profile = item["giftProfile"]
    # Exclusions are advice for the reranker, not positive retrieval features.
    facets = ("interests", "purpose", "style", "personality", "occupations", "occasions",
              "relationships", "ageGroups", "gender")
    hints = list(dict.fromkeys(norm(t) for field in facets for t in profile[field]))
    facts = profile.get("storeFacts", [])
    entries[key] = "passage: " + norm(profile["description"]) + " " + ", ".join([*map(norm, facts), *hints])
    phrases.update(norm(f) for f in facts if ":" not in f and not re.search(r"\d", f))
    phrases.add(norm(profile["kind"]))
    phrases.update(hints)
    phrases.update(tags)
    phrases.update(re.findall(r"[^\W\d_]{3,}", title))
phrases.update((resources / "rag/phrases.txt").read_text("utf8").splitlines())
for phrase in sorted(phrases):
    if phrase:
        entries["q:" + norm(phrase)] = "query: " + norm(phrase)

if len([k for k in entries if k.startswith("p:")]) != len(catalog):
    raise ValueError("Duplicate product vector key")
out = resources / "rag/e5.idx.tmp"
with out.open("wb") as f:
    for key, vec in zip(entries, encode(list(entries.values())), strict=True):
        raw = key.encode("utf8")
        f.write(len(raw).to_bytes(2, "big"))
        f.write(raw)
        f.write(np.rint(vec * 512).clip(-127, 127).astype("i1").tobytes())
out = out.replace(resources / "rag/e5.idx")
print(len(catalog), "products,", len(phrases), "query terms,", out.stat().st_size, "bytes")
