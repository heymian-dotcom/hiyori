"""Separate operator CLI. No HTTP endpoints or model credentials."""

import argparse
import json
import os
import re
import secrets
import stat
import tempfile
from collections import Counter
from datetime import date, datetime, time, timedelta
from pathlib import Path

from google.cloud.firestore_v1.base_query import FieldFilter

from .firestore import Firestore
from .ledger import HK, SHARDS, Ledger, digest, new_secret
from .members import Members, NoSuchLearner, group_key, group_marker, invite_key, member_key
from .progress import Progress
from .settings import Limits, Settings, database_settings
from .trial import try_ai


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


def read_private(path, max_size):
    path = private_path(path)
    with os.fdopen(
        os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "r", encoding="ascii"
    ) as source:
        meta = os.fstat(source.fileno())
        if (
            not stat.S_ISREG(meta.st_mode)
            or meta.st_mode & 0o077
            or meta.st_uid != os.getuid()
            or meta.st_size > max_size
        ):
            raise ValueError("Private code file required")
        return source.read().strip()


def revoke(ledger, path):
    code = read_private(path, 45)
    if len(code) == 24:
        Members(ledger).withdraw(code)
    else:
        ledger.revoke(code)


def write_private(path, content, *, replace=False):
    """Publish a full 0600 file without ever following or truncating an existing link."""
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as file:
        temp = Path(file.name)
        try:
            file.write(content.encode("utf-8"))
            file.flush()
            os.fsync(file.fileno())
            if replace:
                os.replace(temp, path)
            else:
                os.link(temp, path)
        finally:
            temp.unlink(missing_ok=True)


def issue_team(ledger, path, names, *, group_id=None):
    """Resumable invitation batch. Only the operator has the labelled secret files."""
    if (
        not 2 <= len(names) <= 30
        or any(not re.fullmatch(r"[a-z0-9][a-z0-9_-]{1,23}", name) for name in names)
        or len(set(names)) != len(names)
    ):
        raise ValueError("Invalid team labels")
    path = private_path(path)
    link = group_key(group_id) if group_id is not None else None
    group = digest(",".join(sorted(names)))
    if path.name != f"team-{group[:16]}.secret":
        raise ValueError("Invalid batch file")
    marker = "config/invite-batch-" + group
    if not path.exists():
        if ledger.store.run(lambda tx: tx.get(marker)):
            raise ValueError("Original private file missing")
        stamp = ledger.clock().strftime("%Y%m%d-%H%M")
        record = {
            name: [f"invite-{stamp}-{secrets.token_hex(3)}.secret", secrets.token_urlsafe(18)]
            for name in names
        }
        write_private(path, json.dumps(record, sort_keys=True))
    manifest = read_private(path, 8192)
    record = json.loads(manifest)
    if set(record) != set(names):
        raise ValueError("Labels changed")
    keys = []
    files = set()
    for name in names:
        filename, code = record[name]
        if not re.fullmatch(r"invite-[0-9]{8}-[0-9]{4}-[0-9a-f]{6}\.secret", filename):
            raise ValueError("Unexpected invitation file")
        files.add(filename)
        keys.append(invite_key(code))
    if len(files) != len(names) or len(set(keys)) != len(keys):
        raise ValueError("Duplicate invitation")
    # Preserve one original per invite so the normal withdrawal menu still works.
    for filename, code in record.values():
        entry = path.with_name(filename)
        if not entry.exists():
            write_private(entry, code + "\n")
        if read_private(entry, 45) != code:
            raise ValueError("Private file changed")

    def commit(tx):
        old = tx.get(marker)
        previous = tx.get(link) if link else None
        retired = link and not previous and tx.get(group_marker(group_id))
        rows = [tx.get(k) for k in keys]
        now = ledger.clock()
        seats = {member_key(n).split("/")[1]: k for n, k in zip(names, keys, strict=True)}
        if retired and (not old or old.get("group_id") != group_id):
            raise ValueError("Expired group link")
        if previous and (not old or previous["seats"] != seats):
            raise ValueError("Group link already bound")
        if old:
            if old["digest"] != digest(manifest):
                raise ValueError("Different batch already issued")
            if link and old.get("group_id", group_id) != group_id:
                raise ValueError("Team already bound to a different group")
            # A used, withdrawn or expired invitation can never be reactivated
            # by repeating the download, even after Firestore TTL cleanup.
            expires = old["expires_at"]
            active = [bool(row and row.get("target") is None and row["expires_at"] > now) for row in rows]
        else:
            if any(row is not None for row in rows):
                raise ValueError("Duplicate invitation")
            expires = now + timedelta(days=7)
            active = [True] * len(keys)
            for name, key in zip(names, keys, strict=True):
                row = {"target": None, "expires_at": expires}
                if link:
                    row["member"] = member_key(name)
                tx.set(key, row)
        if not old or (link and not old.get("group_id")):
            entry = {"digest": digest(manifest), "expires_at": expires}
            if link:
                entry["group_id"] = group_id
                tx.set(group_marker(group_id), {"issued": True})
                # A group is an alias over the same single-use invitations,
                # including any already issued or withdrawn by the operator.
                if expires > now:
                    tx.set(link, {"seats": seats, "expires_at": expires})
            tx.set(marker, entry)
        return expires, active

    expires, active = ledger.store.run(commit)
    if link:
        return sum(active)
    lines = [
        "日本語日和  ·  管理員私人名單",
        "每人只收自己嗰個碼。請勿將成份檔案轉發或上載。",
        "有效期至香港時間 " + expires.astimezone(HK).strftime("%Y-%m-%d %H:%M"),
        "https://heymian-dotcom.github.io/hiyori/#play",
        "首次揀「招待コードで新規登録」，之後揀「ログイン」。",
    ]
    for name, usable in zip(names, active, strict=True):
        filename, code = record[name]
        lines.extend(["", name, code if usable else "已使用、已撤回或已過期", "撤回檔名 " + filename])
    write_private(path.with_suffix(".txt"), "\n".join(lines) + "\n", replace=True)
    return sum(active)


def snapshot_progress(client, path: Path, project: str, database: str):
    """Before release, validate every stored profile and save a private, progress-only snapshot."""
    path = private_path(path)
    rows = {}
    for doc in client.collection("progress").stream():
        row = doc.to_dict()
        if not re.fullmatch(r"[0-9a-f]{32}", doc.id) or doc.id in rows:
            raise ValueError("Unexpected progress ID")
        if type(row["revision"]) is not int or row["revision"] <= 0:
            raise ValueError("Unexpected progress version")
        profile = Progress.model_validate_json(row["data"])
        if profile.model_dump(exclude_unset=True) != json.loads(row["data"]):
            raise ValueError("A stored profile cannot be read losslessly")
        rows[doc.id] = {
            "revision": row["revision"],
            "updated_at": row["updated_at"].isoformat(),
            "data": row["data"],
        }
    snapshot = json.dumps(
        {
            "project": project,
            "database": database,
            "progress": rows,
            "created_at": datetime.now(HK).isoformat(),
        }
    )
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, "w", encoding="ascii") as output:
        output.write(snapshot)
        output.flush()
        os.fsync(output.fileno())
    if read_private(path, len(snapshot)) != snapshot:
        raise OSError("Snapshot verification failed")


def usage(client, day: date):
    start = datetime.combine(day, time.min, tzinfo=HK)
    query = client.collection("requests").where(filter=FieldFilter("started_at", ">=", start))
    query = query.where(filter=FieldFilter("started_at", "<", start + timedelta(days=1)))
    return summarize((doc.to_dict() for doc in query.stream()), day)


def summarize(rows, day: date):
    totals = Counter()
    statuses = Counter()
    features = Counter()
    for row in rows:
        statuses[row["status"]] += 1
        features[row.get("feature", "coach")] += 1
        totals["reservations"] += 1
        totals["with_token_counts"] += int("input_tokens" in row and "output_tokens" in row)
        for metric in ("input_tokens", "output_tokens", "elapsed_ms", "cost"):
            totals[metric] += row.get(metric, 0)
    dollars = round(totals.pop("cost", 0) / 1e6, 4)
    return {
        "date_hk": day.isoformat(),
        "statuses": dict(statuses),
        "features": dict(features),
        "totals": dict(totals),
        "estimated_usd": dollars,
    }


def set_budget(ledger, dollars: int, restart=False):
    """The cap covers the whole team and every AI feature. Spending is an estimate."""
    if not 1 <= dollars <= 99_999:
        raise ValueError("Choose a budget from 1 to 99999 US dollars")

    shards = [f"config/spend-{n}" for n in range(SHARDS)]

    def change(tx):
        # The overview still counts what was used before the budget started again.
        earlier = (tx.get("config/budget") or {}).get("earlier", 0)
        if restart:
            earlier += sum((tx.get(key) or {}).get("micro", 0) for key in shards)
        tx.set("config/budget", {"usd": dollars, "earlier": earlier})
        if restart:
            for key in shards:
                tx.set(key, {"micro": 0})

    ledger.store.run(change)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("invite").add_argument("--out", type=Path, required=True)
    batch = commands.add_parser("invite-team")
    batch.add_argument("--names", required=True)
    batch.add_argument("--out", type=Path, required=True)
    batch.add_argument("--group-id")
    reset = commands.add_parser("reset-member")
    reset.add_argument("--name", required=True)
    reset.add_argument("--out", type=Path, required=True)
    commands.add_parser("disable-member").add_argument("--name", required=True)
    commands.add_parser("revoke").add_argument("--file", type=Path, required=True)
    commands.add_parser("usage").add_argument(
        "--date", type=date.fromisoformat, default=datetime.now(HK).date()
    )
    budget = commands.add_parser("budget")
    budget.add_argument("--usd", type=int)
    budget.add_argument("--restart", action="store_true")
    commands.add_parser("enable")
    commands.add_parser("disable")
    commands.add_parser("snapshot-progress").add_argument("--out", type=Path, required=True)
    commands.add_parser("check-access")
    trial = commands.add_parser("try-ai")
    trial.add_argument("--url", required=True)
    trial.add_argument("--previous")
    viewer = commands.add_parser("viewer").add_mutually_exclusive_group(required=True)
    viewer.add_argument("--name", nargs="+")
    viewer.add_argument("--nobody", action="store_true")
    args = parser.parse_args()
    outcome = 0
    try:
        project, database = database_settings()
        store = Firestore.from_config(Settings(project=project, database=database))
        ledger = Ledger(store, Limits())
        if args.command == "try-ai":
            failed, lost = try_ai(ledger, args.url, args.previous)
            outcome = 4 if lost else 3 if failed else 0
        elif args.command == "viewer":
            try:
                Members(ledger).appoint([] if args.nobody else args.name)
            except NoSuchLearner:
                outcome = 5  # Nothing has changed.
        elif args.command == "snapshot-progress":
            snapshot_progress(store.client, args.out, project, database)
        elif args.command == "check-access":
            # Listing and transactions are separate rights. Nothing is shown, kept or changed.
            list(store.client.collection("progress").limit(1).stream())
            store.run(lambda tx: tx.get("config/coach"))
        elif args.command in ("invite", "reset-member"):
            issue(ledger, args.out, invitation=True, reset_for=getattr(args, "name", None))
        elif args.command == "invite-team":
            names = args.names.split(",")
            available = issue_team(ledger, args.out, names, group_id=args.group_id)
            if args.group_id:
                print(f"群組共 {len(names)} 位，仲有 {available} 份有效邀請。舊名額唔會重開或延期。")
            else:
                print(f"呢批共 {len(names)} 位，仲有 {available} 個碼可用。已使用或撤回嘅碼唔會重新生效。")
        elif args.command == "disable-member":
            Members(ledger).disable(args.name)
        elif args.command == "revoke":
            revoke(ledger, args.file)
        elif args.command == "usage":
            print(json.dumps({**usage(store.client, args.date), "budget": ledger.budget()}))
            return
        elif args.command == "budget":
            if args.usd is not None:
                set_budget(ledger, args.usd, args.restart)
            print(json.dumps(ledger.budget(fresh=True)))
            return
        else:
            store.run(lambda tx: tx.set("config/coach", {"enabled": args.command == "enable"}))
    except Exception:
        parser.exit(1, "Operation not confirmed. Check the database, access and private file settings.\n")
    if outcome:
        parser.exit(outcome)
    print("Confirmed:", args.command)


if __name__ == "__main__":
    main()
