#!/bin/bash
# Deja el informe de cada manana saliendo solo por Telegram desde este ordenador (08:30, o al
# encenderlo si a esa hora estaba apagado). Se quita con:
#   systemctl --user disable --now mecha-informe.timer
# Para verlo sin mandar nada:  node scripts/informe-matinal.mjs --simular
# Necesita lo mismo que ya usa la copia diaria: la CLI de Supabase enlazada, `gh` con sesion y
# `claude-telegram` con su token en el llavero.
set -eu
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
DESTINO="$HOME/.config/systemd/user"
mkdir -p "$DESTINO"

cat > "$DESTINO/mecha-informe.service" <<UNIDAD
[Unit]
Description=Informe de la manana de Mecha por Telegram

[Service]
Type=oneshot
WorkingDirectory=$RAIZ
ExecStartPre=/bin/bash scripts/esperar-red.sh api.telegram.org
ExecStart=/bin/bash -lc 'node scripts/informe-matinal.mjs'
UNIDAD

cat > "$DESTINO/mecha-informe.timer" <<UNIDAD
[Unit]
Description=Informe de la manana de Mecha

[Timer]
OnCalendar=*-*-* 08:30:00
Persistent=true

[Install]
WantedBy=timers.target
UNIDAD

systemctl --user daemon-reload
systemctl --user enable --now mecha-informe.timer
systemctl --user list-timers mecha-informe.timer --no-pager
