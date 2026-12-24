#!/bin/bash
# Espera a que haya red antes de un trabajo programado. Al encender el portatil, lo que quedo pendiente sale antes que la
# wifi: el 24 dic 2026 la copia y el informe fallaron por eso, y no se repiten hasta el dia siguiente. En las unidades de
# usuario `network-online.target` no existe, asi que pedirlo no sirve.
#
# Uso: esperar-red.sh api.supabase.com
for _ in $(seq 60); do
  curl -s -o /dev/null --max-time 5 "https://$1" && exit 0
  sleep 5
done
echo "Sin red: en cinco minutos no se ha llegado a $1" >&2
exit 1
