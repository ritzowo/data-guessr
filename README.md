# Data Guessr

## Contributing

このmonorepoは、[pnpm workspace](https://pnpm.io/workspaces)で管理しています。

```sh
pnpm install
pnpm dev
```

### 環境変数（api）

```sh
cp api/.dev.vars.example api/.dev.vars
```

| 変数                  | 内容                                                       |
| --------------------- | ---------------------------------------------------------- |
| `ACCESS_TOKEN_SECRET` | アクセストークン（JWT）の署名鍵: `openssl rand -base64 32` |
| `GOOGLE_ID`           | Google Cloud ConsoleのOAuthクライアントID                  |
| `GOOGLE_SECRET`       | 同クライアントシークレット                                 |
