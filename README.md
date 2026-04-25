# せどりアプリ (PWA)

ヤフオク仕入れ → メルカリ／ヤフーフリマ販売の意思決定を支援するスマホ向けPWA。

## 構成
- `index.html` — UI骨組み
- `styles.css` — メルカリ風スタイル（白基調・赤アクセント・カード型）
- `app.js` — 全ロジック（状態管理・モックリサーチ・基準CRUD）
- `manifest.json` — PWA マニフェスト
- `sw.js` — Service Worker（オフライン対応）
- `icon.svg` — アプリアイコン

## 起動方法（ローカル）

PWAは `file://` だと Service Worker が動かないので、簡易サーバーを立てる。

### Python が入っている場合
```
cd tools/sedori_app
python -m http.server 8000
```
ブラウザで `http://localhost:8000` を開く。

### Node.js が入っている場合
```
cd tools/sedori_app
npx serve .
```

## スマホで使う

1. 同じWi-Fi上のPCで上記サーバーを起動
2. PCのIPアドレスを確認（例: `192.168.1.10`）
3. スマホで `http://192.168.1.10:8000` を開く
4. **iPhone**: Safari → 共有 → 「ホーム画面に追加」
5. **Android**: Chrome → メニュー → 「ホーム画面に追加」

ホーム画面のアイコンから起動するとアプリのように全画面で動く。

## 公開（推奨: Vercel か Cloudflare Pages）

```
# Vercel
npx vercel deploy
```

または Cloudflare Pages にこのフォルダをドラッグ＆ドロップでもOK。
公開URLをスマホで開けばどこからでも使える。

## 機能
- **仕入れるタブ**: 大きな「リサーチ」ボタン → 登録済み基準でヤフオクを検索 → 候補をカードグリッドで表示
- **基準タブ**: 仕入れ条件（キーワード、価格レンジ、想定売却価格、最低利益、商品状態）をCRUD
- **商品カード**: 利益額をバッジ表示。タップで詳細（売却シミュレーション付き）
- データはブラウザの localStorage に保存

## 現状はモックデータで動作

`app.js` の `MOCK_AUCTION_POOL` から仮データを返している。
**実APIに切り替えるときは `researchYahooAuctions(criteria)` 関数の中身だけ書き換えればよい**。
戻り値の形式（id, title, currentPrice, bidCount, condition, endTime, url, imageUrl, matchedCriterionId, matchedCriterionName, targetSellPrice, estimatedProfit, fees, shipping）を維持すること。

## 次のステップ（API共有後）
1. `researchYahooAuctions()` を実APIに差し替え
2. CORS問題が出たら Cloudflare Workers / Vercel Functions などにプロキシを置く
3. 必要なら `auctionUrl` をヤフオクの実商品URLに（タップで開けるようにする）
