"""独立内置业务知识库（解除 AutoOnto 运行态文件依赖）。"""

from __future__ import annotations

from pathlib import Path

KNOWLEDGE_DIR = Path(__file__).resolve().parent
BUSINESS_KNOWLEDGE_PATH = KNOWLEDGE_DIR / "business_knowledge.json"
DATA_BINDINGS_PATH = KNOWLEDGE_DIR / "data_bindings.json"
