#!/usr/bin/env python3
"""Descarga la ilustración oficial del Pokémon del release.

Uso: fetch_pokemon.py <nombre> <carpeta_salida>
Imprime la ruta del PNG. El número de la Pokédex sale de PokeAPI y la imagen de los assets de pokemon.com.
"""
import json
import os
import sys
import urllib.request


# PokeAPI devuelve 403 al User-Agent por defecto de urllib.
HEADERS = {"User-Agent": "clickup-report-qa/1.0"}


def get(url: str):
    return urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS))


def main(name: str, out_dir: str) -> None:
    slug = name.strip().lower()
    with get(f"https://pokeapi.co/api/v2/pokemon-species/{slug}") as r:
        num = json.load(r)["id"]
    url = f"https://assets.pokemon.com/assets/cms2/img/pokedex/full/{num:03d}.png"
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, f"{slug}.png")
    with get(url) as r, open(path, "wb") as fh:
        data = r.read()
        if not data.startswith(b"\x89PNG"):
            sys.exit(f"La respuesta de {url} no es un PNG")
        fh.write(data)
    print(path)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
