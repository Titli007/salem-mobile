#!/usr/bin/env python3
"""
generate_apple_client_secret.py

Generates the Sign in with Apple client secret (JWT) used by Supabase OAuth.
"""

from __future__ import annotations

import argparse
import datetime as dt
from pathlib import Path
from typing import Final

import jwt


CONFIG: Final = {
    "team_id": "Y978KAP6Y9",
    "key_id": "B875NM37JW",
    "client_id": "com.neshama.app.web.signin",
    "key_path": "./AuthKey_B875NM37JW.p8",
    "ttl_days": 180,  # Apple max 180
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate the Sign in with Apple client secret (JWT)"
    )
    parser.add_argument(
        "--key-path",
        default=CONFIG["key_path"],
        help="Path to the .p8 private key file (default: %(default)s)",
    )
    parser.add_argument(
        "--ttl-days",
        type=int,
        default=CONFIG["ttl_days"],
        help="Time-to-live in days (max 180, default: %(default)s)",
    )
    parser.add_argument(
        "--team-id",
        default=CONFIG["team_id"],
        help="Apple Developer Team ID (default: %(default)s)",
    )
    parser.add_argument(
        "--key-id",
        default=CONFIG["key_id"],
        help="Sign in with Apple Key ID (default: %(default)s)",
    )
    parser.add_argument(
        "--client-id",
        default=CONFIG["client_id"],
        help="Service identifier / Client ID (default: %(default)s)",
    )
    return parser.parse_args()


def generate_client_secret(
    *,
    key_path: Path,
    team_id: str,
    key_id: str,
    client_id: str,
    ttl_days: int,
) -> tuple[str, int]:
    if ttl_days <= 0:
        raise ValueError("ttl_days must be positive")

    now = dt.datetime.now(tz=dt.timezone.utc)
    ttl_days = min(ttl_days, 180)
    ttl_seconds = ttl_days * 24 * 60 * 60

    payload = {
        "iss": team_id,
        "iat": int(now.timestamp()),
        "exp": int(now.timestamp()) + ttl_seconds,
        "aud": "https://appleid.apple.com",
        "sub": client_id,
    }

    private_key = key_path.read_text(encoding="utf-8")

    token = jwt.encode(
        payload,
        private_key,
        algorithm="ES256",
        headers={"kid": key_id},
    )

    return token, ttl_days


def main() -> None:
    args = parse_args()
    key_path = Path(args.key_path).expanduser().resolve()

    if not key_path.exists():
        raise FileNotFoundError(f"Private key not found at {key_path}")

    token, ttl_days = generate_client_secret(
        key_path=key_path,
        team_id=args.team_id,
        key_id=args.key_id,
        client_id=args.client_id,
        ttl_days=args.ttl_days,
    )

    print("\nApple Client Secret:\n")
    print(token)
    print(f"\nExpires in {ttl_days} days\n")


if __name__ == "__main__":
    main()
