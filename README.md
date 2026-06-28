# EnvMesh

**Secure, version-controlled environment variable management.**

EnvMesh turns the chaotic world of environment variables into a single, secure, version-controlled source of truth. Declare, encrypt, and version your env files in a local Git repo, then push or pull them to any supported secret store with a single command.

## Features

- **Encryption at rest** — AES-256-GCM authenticated encryption for every secret
- **Git integration** — automatically commit encrypted secrets to your repo
- **Multi-environment** — manage dev, staging, and production separately
- **Secret store adapters** — AWS Secrets Manager, GCP Secret Manager, HashiCorp Vault, Azure Key Vault
- **CLI commands** — `init`, `add`, `encrypt`, `decrypt`, `push`, `pull`, `diff`, `audit`, `ci`, `list`, `remove`
- **REST API server** — full CRUD for projects, environments, secrets, users, and audit logs
- **Web dashboard** — React SPA for visual management
- **CI/CD ready** — non-interactive mode for pipelines
- **Audit trail** — every operation logged with user, action, and timestamp
- **Role-based access** — admin, editor, viewer roles per project

## Installation

```bash
npm install -g envmesh
```

Or run directly:

```bash
npx envmesh
```

## Quick Start

```bash
# Initialize a new project
envmesh init

# Add a secret
envmesh add DATABASE_URL postgresql://user:pass@localhost:5432/db

# List secrets
envmesh list

# Decrypt to .env file
envmesh decrypt

# Configure a secret store
envmesh config store add

# Push secrets to the store
envmesh push

# Pull secrets from the store
envmesh pull
```

## CLI Commands

| Command | Description |
|---------|-------------|
| `envmesh init` | Initialize a new EnvMesh project |
| `envmesh add <key> <value>` | Add or update a secret |
| `envmesh encrypt` | Encrypt all .env files |
| `envmesh decrypt` | Decrypt to local .env file |
| `envmesh push [environment]` | Push secrets to a secret store |
| `envmesh pull [environment]` | Pull secrets from a secret store |
| `envmesh diff [environment]` | Show differences with remote store |
| `envmesh list [environment]` | List all secrets |
| `envmesh remove <key>` | Remove a secret |
| `envmesh audit` | View audit trail |
| `envmesh ci` | CI/CD mode: pull, generate .env, run command |
| `envmesh config store add` | Add a store configuration |
| `envmesh config store list` | List store configurations |
| `envmesh config environment create <name>` | Create a new environment |

## Server

```bash
# Start the REST API server
envmesh server

# Or directly
npx envmesh server
```

## Web Dashboard

The web dashboard is a React SPA located in `src/web/`. To run it:

```bash
cd src/web
npm install
npm run dev
```

## CI/CD Integration

```bash
# In your CI pipeline
envmesh ci --environment production --output .env --run "npm test"
```

## Architecture

```
┌─────────────┐  ┌──────────────┐  ┌─────────────┐
│  CLI        │  │  Server      │  │  Web UI     │
│  (Node.js)  │  │  (Express)   │  │  (React)    │
└──────┬──────┘  └──────┬───────┘  └─────────────┘
       │                │
       ▼                ▼
┌──────────────────────────────────────┐
│         Local SQLite DB              │
│    (encrypted secrets at rest)       │
└──────────────────────────────────────┘
       │
       ▼
┌──────────────────────────────────────┐
│   Secret Store Adapters              │
│   AWS │ GCP │ Vault │ Azure          │
└──────────────────────────────────────┘
```

## License

MIT
