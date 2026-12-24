#!/bin/bash
# Deja la copia de la BD corriendo sola cada dia en este ordenador. Se quita con:
#   systemctl --user disable --now mecha-copia.timer
# Con COPIA_FUERA=host:/ruta deja ademas una segunda copia cifrada en otra maquina por ssh
# (docs/RUNBOOK-COPIAS-Y-RESTAURACION.md). Ejemplo:
#   COPIA_FUERA=casa-i7:/srv/copias/mecha bash scripts/instalar-copia-diaria.sh
set -eu
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
DESTINO="$HOME/.config/systemd/user"
mkdir -p "$DESTINO"

cat > "$DESTINO/mecha-copia.service" <<UNIDAD
[Unit]
Description=Copia de la base de datos de Mecha

[Service]
Type=oneshot
WorkingDirectory=$RAIZ
ExecStartPre=/bin/bash scripts/esperar-red.sh api.supabase.com
ExecStart=/bin/bash -lc 'node scripts/copia-bd.mjs'
${COPIA_FUERA:+Environment=COPIA_FUERA=$COPIA_FUERA}
UNIDAD

cat > "$DESTINO/mecha-copia.timer" <<UNIDAD
[Unit]
Description=Copia diaria de la base de datos de Mecha

[Timer]
OnCalendar=*-*-* 04:30:00
Persistent=true

[Install]
WantedBy=timers.target
UNIDAD

systemctl --user daemon-reload
systemctl --user enable --now mecha-copia.timer
systemctl --user list-timers mecha-copia.timer --no-pager
