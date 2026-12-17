"""One local E5 batch via stdin/stdout. No network or external product URLs."""
import json
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

home = Path(__file__).resolve().parent
tokenizer = Tokenizer.from_file(str(home / "tokenizer.json"))
tokenizer.enable_truncation(max_length=512)
tokenizer.enable_padding(pad_id=1)
options = ort.SessionOptions()
options.intra_op_num_threads = 1
options.inter_op_num_threads = 1
options.enable_cpu_mem_arena = False
session = ort.InferenceSession(str(home / "model_quantized.onnx"), options,
                               providers=["CPUExecutionProvider"])
passages = json.load(sys.stdin)
assert 1 <= len(passages) <= 8
for text in passages:
    tokens = tokenizer.encode("passage: " + text)
    ids = np.array([tokens.ids], dtype=np.int64)
    mask = np.array([tokens.attention_mask], dtype=np.int64)
    hidden = session.run(None, {"input_ids": ids, "attention_mask": mask,
                                "token_type_ids": np.zeros_like(ids)})[0]
    vector = (hidden * mask[:, :, None]).sum(1)[0] / mask.sum()
    norm = np.linalg.norm(vector)
    if vector.shape != (384,) or not np.isfinite(norm) or norm == 0:
        raise ValueError("Invalid E5 output")
    sys.stdout.buffer.write(np.rint(vector / norm * 512).clip(-127, 127).astype("i1").tobytes())
