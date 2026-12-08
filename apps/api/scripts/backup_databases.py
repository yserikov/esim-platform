"""Stream checked SQLite snapshots or verify a restored snapshot archive."""
import argparse
from contextlib import closing
import os
from pathlib import Path
import shutil
import sqlite3
import sys
import tarfile
from tempfile import TemporaryDirectory

DATABASES = {
    "auth.sqlite3": ("AUTH_DATABASE_PATH", {"auth_users", "auth_profiles", "auth_sessions"}),
    "orders.sqlite3": ("ORDERS_DATABASE_PATH", {"checkout_quotes", "checkout_attempts", "owned_orders"}),
}


def check_database(path: Path) -> None:
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as connection:
        if connection.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
            raise ValueError(f"{path.name}: integrity check failed")
        tables = {name for (name,) in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not DATABASES[path.name][1] <= tables:
            raise ValueError(f"{path.name}: required tables are missing")


def snapshot(directory: Path) -> None:
    for name, (variable, _) in DATABASES.items():
        source = Path(os.environ.get(variable, f"/var/lib/tursim/{name}")).resolve()
        destination = directory / name
        with (
            closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as live,
            closing(sqlite3.connect(destination)) as copy,
        ):
            live.backup(copy, pages=256)
        check_database(destination)
    with tarfile.open(fileobj=sys.stdout.buffer, mode="w|") as archive:
        for name in DATABASES:
            archive.add(directory / name, arcname=name)


def verify(directory: Path) -> None:
    with tarfile.open(fileobj=sys.stdin.buffer, mode="r|") as archive:
        restored = set()
        for member in archive:
            if member.name not in DATABASES or member.name in restored or not member.isfile():
                raise ValueError("Unexpected entry in SQLite snapshot archive")
            with archive.extractfile(member) as source, (directory / member.name).open("xb") as destination:
                shutil.copyfileobj(source, destination)
            restored.add(member.name)
    if restored != set(DATABASES):
        raise ValueError("SQLite snapshot archive is incomplete")
    for name in DATABASES:
        check_database(directory / name)
        print(f"{name}: restored and verified")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=("snapshot", "verify"))
    args = parser.parse_args()
    with TemporaryDirectory(prefix="tursim-sqlite-") as directory:
        operation = snapshot if args.command == "snapshot" else verify
        operation(Path(directory))


if __name__ == "__main__":
    main()
