# GRC 毎朝分析 & リライト提案

virtualstarparty.org の Google Search Console(GSC)データを毎朝取得し、
`docs/rewrite-rules.md` のルールに従ってリライト案を作成するための基盤。

## 構成

- `docs/rewrite-rules.md` — サイトの引き継ぎメモ(記事作成ルール・数字の整合性ルール・記事URL一覧など)。リライト提案は必ずこのルールに従う。
- `scripts/gsc-report.mjs` — Search Console API(公式・無料)からデータを取得するスクリプト。外部npmパッケージ不要(Node.js標準機能のみ)。
- `reports/` — 日次分析結果をMarkdownで保存する場所(例: `reports/2026-07-13.md`)。

## セットアップ(1回だけ・要ユーザー作業)

1. **Google Cloudプロジェクトを作成**(無料)
2. **Search Console API を有効化**(Google Cloud Console → APIとサービス → ライブラリ)
3. **サービスアカウントを作成し、JSONキーを発行**(IAMと管理 → サービスアカウント → キーを追加)
4. **Search Console にサービスアカウントを追加**
   Search Console → 設定 → ユーザーと権限 → ユーザーを追加 → サービスアカウントのメールアドレス(`xxx@project.iam.gserviceaccount.com`)を「閲覧者」権限で追加
5. **認証情報を環境変数として登録**
   このRemote環境の Environment variables 設定に、JSONキーの中身をそのまま
   `GSC_SERVICE_ACCOUNT_JSON` という名前で登録する(チャットには貼らない)。

## 動作確認

```bash
node scripts/gsc-report.mjs --days 28
```

エラーなくJSONが出力されればセットアップ完了。

## 毎朝の自動実行

毎朝6:00(JST)に、上記スクリプトでデータ取得 → `docs/rewrite-rules.md` に従って
リライト候補を分析 → `reports/<日付>.md` にレポートを作成、という流れをRoutine
(定期トリガー)で自動実行する。
