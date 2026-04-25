"""
GMW-B5000D-1JF ヤフオク仕入れリサーチ
FastAPI + Anthropic web_search

セットアップ:
  pip install -r requirements.txt
  setx ANTHROPIC_API_KEY "sk-..."   # Windows: 新しいシェルで有効
  uvicorn main:app --reload --port 8000

エンドポイント:
  POST /search/gmw  ... ヤフオクから仕入れ候補をリストアップ
  GET  /health      ... 動作確認
"""

import os
import json
import re
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import anthropic

app = FastAPI(title="GMW-B5000D-1JF 仕入れリサーチ")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

client = anthropic.Anthropic(api_key=os.environ.get("ANTHROPIC_API_KEY"))

# ---- 固定の仕入れ基準 ----
KEYWORD = "GMW-B5000D-1JF"
MAX_PRICE_NEW = 37000   # 新品上限
MAX_PRICE_USED = 24000  # 中古上限


# ---- レスポンスモデル ----

class Item(BaseModel):
    title: str
    condition: str        # "新品" / "中古" / "不明"
    price: int | None
    url: str | None
    end_time: str | None  # 終了日時（不明な場合は None）

class SearchResponse(BaseModel):
    keyword: str
    max_price_new: int
    max_price_used: int
    items: list[Item]
    total_found: int


# ---- プロンプト ----

PROMPT = f"""
ヤフオク（https://auctions.yahoo.co.jp）で「{KEYWORD}」を検索してください。

現在出品中の商品のうち、以下の価格条件を満たすものをすべてリストアップしてください。

【価格条件】
- 新品・未使用：{MAX_PRICE_NEW:,}円以下
- 中古・使用品：{MAX_PRICE_USED:,}円以下

【注意】
- 即決価格・現在価格どちらでも条件を満たせばOK
- 状態が不明な場合は condition を "不明" とし、価格が {MAX_PRICE_USED:,}円以下なら含めてください
- 条件を満たさない商品は含めないでください

【出力形式】
以下のJSONのみを出力してください。余分なテキストは不要です。

{{
  "items": [
    {{
      "title": "商品タイトル",
      "condition": "新品 or 中古 or 不明",
      "price": 価格(整数、不明な場合はnull),
      "url": "商品URL",
      "end_time": "終了日時（例: 2025-05-01 20:00）または null"
    }}
  ]
}}
"""


# ---- エンドポイント ----

@app.post("/search/gmw", response_model=SearchResponse)
def search_gmw():
    if not os.environ.get("ANTHROPIC_API_KEY"):
        raise HTTPException(status_code=500, detail="ANTHROPIC_API_KEY が未設定です")

    try:
        response = client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=4096,
            tools=[{
                "type": "web_search_20260209",
                "name": "web_search",
                "max_uses": 5,
            }],
            messages=[{"role": "user", "content": PROMPT}],
        )
    except anthropic.APIError as e:
        raise HTTPException(status_code=502, detail=f"Anthropic API エラー: {e}")

    # テキストブロックを結合
    text = "".join(
        block.text for block in response.content if hasattr(block, "text")
    )

    # JSONを抽出
    json_match = re.search(r"\{[\s\S]*\}", text)
    if not json_match:
        raise HTTPException(
            status_code=502,
            detail=f"JSONを抽出できませんでした。生レスポンス: {text[:300]}"
        )

    try:
        data = json.loads(json_match.group())
    except json.JSONDecodeError as e:
        raise HTTPException(status_code=502, detail=f"JSON解析エラー: {e}")

    items = [Item(**item) for item in data.get("items", [])]

    return SearchResponse(
        keyword=KEYWORD,
        max_price_new=MAX_PRICE_NEW,
        max_price_used=MAX_PRICE_USED,
        items=items,
        total_found=len(items),
    )


@app.get("/health")
def health():
    return {"status": "ok"}
