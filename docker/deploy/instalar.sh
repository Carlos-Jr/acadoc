#!/usr/bin/env bash
# Prepara (ou atualiza) o repositório de produção que implanta o editMytex a cada push.
#
# Uso, a partir da raiz do repositório:
#   docker/deploy/instalar.sh [host-ssh]     (padrão: acadoc-prod, definido em ~/.ssh/config)
#
# Depois disso: git push producao main
set -euo pipefail

HOST=${1:-acadoc-prod}
REPO=${REPO:-/docker/acadoc.git}
here=$(cd "$(dirname "$0")" && pwd)

ssh "$HOST" "set -e; [ -d '$REPO' ] || git init -q --bare -b main '$REPO'; cat > '$REPO/hooks/post-receive'; chmod +x '$REPO/hooks/post-receive'" \
  < "$here/post-receive"
echo "Repositório de produção pronto em $HOST:$REPO"

if ! git remote get-url producao >/dev/null 2>&1; then
  git remote add producao "$HOST:$REPO"
  echo "Remoto 'producao' adicionado."
fi
