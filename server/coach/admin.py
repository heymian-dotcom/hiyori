"""Separate operator CLI. No HTTP endpoints or model credentials."""

import argparse
import json
import os
import secrets
import stat
from collections import Counter
from datetime import date, datetime, time, timedelta
from pathlib import Path

from google.cloud.firestore_v1.base_query import FieldFilter

from .firestore import Firestore
from .ledger import HK, Ledger, new_secret
from .members import Members
from .settings import Limits, Settings, database_settings


def private_path(path: Path) -> Path:
    # Never create a credential under the project, in a Git repository or in a
    # directory accessible to another user. Require POSIX permissions.
    directory = path.parent.resolve(strict=True)
    root = Path(__file__).resolve().parents[2]
    if (
        os.name != "posix"
        or directory.stat().st_uid != os.getuid()
        or directory.stat().st_mode & 0o077
        or directory.is_relative_to(root)
        or any((d / ".git").exists() for d in [directory, *directory.parents])
        or path.suffix != ".secret"
    ):
        raise ValueError("Choose a private directory and .secret suffix outside Git")
    return directory / path.name


def issue(ledger, path, *, invitation=False, reset_for=None):
    secret = secrets.token_urlsafe(18) if invitation else new_secret()
    path = private_path(path)
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "w", encoding="ascii") as output:
        output.write(secret + "\n")
        output.flush()
        os.fsync(output.fileno())
    # If Firestore reports an ambiguous error, keep this operator-only file
    # so the operator can revoke the code before attempting a fresh issue.
    if invitation:
        Members(ledger).invite(secret, reset_for)
    else:
        ledger.register(secret)


def revoke(ledger, path):
    path = private_path(path)
    with os.fdopen(
        os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "r", encoding="ascii"
    ) as source:
        meta = os.fstat(source.fileno())
        if (
            not stat.S_ISREG(meta.st_mode)
            or meta.st_mode & 0o077
            or meta.st_uid != os.getuid()
            or meta.st_size > 45
        ):
            raise ValueError("Private code file required")
        code = source.read().strip()
        if len(code) == 24:
            Members(ledger).withdraw(code)
        else:
            ledger.revoke(code)


def usage(client, day: date):
    start = datetime.combine(day, time.min, tzinfo=HK)
    query = client.collection("requests").where(filter=FieldFilter("started_at", ">=", start))
    query = query.where(filter=FieldFilter("started_at", "<", start + timedelta(days=1)))
    return summarize((doc.to_dict() for doc in query.stream()), day)


def summarize(rows, day: date):
    totals = Counter()
    statuses = Counter()
    for row in rows:
        statuses[row["status"]] += 1
        totals["reservations"] += 1
        totals["with_token_counts"] += int("input_tokens" in row and "output_tokens" in row)
        for metric in ("input_tokens", "output_tokens", "elapsed_ms"):
            totals[metric] += row.get(metric, 0)
    return {"date_hk": day.isoformat(), "statuses": dict(statuses), "totals": dict(totals)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("invite").add_argument("--out", type=Path, required=True)
    reset = commands.add_parser("reset-member")
    reset.add_argument("--name", required=True)
    reset.add_argument("--out", type=Path, required=True)
    commands.add_parser("disable-member").add_argument("--name", required=True)
    commands.add_parser("revoke").add_argument("--file", type=Path, required=True)
    commands.add_parser("usage").add_argument(
        "--date", type=date.fromisoformat, default=datetime.now(HK).date()
    )
    commands.add_parser("enable")
    commands.add_parser("disable")
    args = parser.parse_args()
    try:
        project, database = database_settings()
        store = Firestore.from_config(Settings(project=project, database=database))
        ledger = Ledger(store, Limits())
        if args.command in ("invite", "reset-member"):
            issue(ledger, args.out, invitation=True, reset_for=getattr(args, "name", None))
        elif args.command == "disable-member":
            Members(ledger).disable(args.name)
        elif args.command == "revoke":
            revoke(ledger, args.file)
        elif args.command == "usage":
            print(json.dumps(usage(store.client, args.date)))
            return
        else:
            store.run(lambda tx: tx.set("config/coach", {"enabled": args.command == "enable"}))
    except Exception:
        parser.exit(1, "Operation not confirmed. Check the database, access and private file settings.\n")
    print("Confirmed:", args.command)


if __name__ == "__main__":
    main()
