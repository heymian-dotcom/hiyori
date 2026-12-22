import os
import stat

import pytest

from coach.admin import issue, revoke
from coach.contracts import Problem

pytestmark = pytest.mark.skipif(os.name != "posix", reason="Operator CLI requires POSIX permissions")


def test_issue_to_owner_only_file_and_revoke(service, tmp_path, capsys):
    path = tmp_path / "learner.secret"
    tmp_path.chmod(0o700)
    issue(service.ledger, path)
    assert stat.S_IMODE(path.stat().st_mode) == 0o600
    secret = path.read_text().strip()
    assert len(secret) == 43 and secret not in str(service.store.docs)
    with pytest.raises(FileExistsError):
        issue(service.ledger, path)
    token = service.ledger.login(secret)["token"]
    revoke(service.ledger, path)
    with pytest.raises(Problem, match="session_expired"):
        service.ledger.balance(token)
    with pytest.raises(Problem, match="invalid_code"):
        service.ledger.login(secret)
    assert not any(capsys.readouterr())


def test_refuse_shared_directory_git_paths_and_symlinks(service, tmp_path):
    tmp_path.chmod(0o755)
    with pytest.raises(ValueError):
        issue(service.ledger, tmp_path / "code.secret")
    tmp_path.chmod(0o700)
    with pytest.raises(ValueError):
        issue(service.ledger, tmp_path / "code.txt")
    link = tmp_path / "bad.secret"
    link.symlink_to(tmp_path / "other.secret")
    with pytest.raises(FileExistsError):
        issue(service.ledger, link)
    with pytest.raises(OSError):
        revoke(service.ledger, link)
    (tmp_path / ".git").mkdir()
    with pytest.raises(ValueError):
        issue(service.ledger, tmp_path / "code.secret")


def test_progress_snapshot_is_private_validated_and_read_only(tmp_path, capsys):
    import json
    from datetime import UTC, datetime
    from types import SimpleNamespace

    from coach.admin import snapshot_progress

    tmp_path.chmod(0o700)
    target = tmp_path / "before.secret"
    progress = dict(days={}, xp=83, level="N4", done=[], saved=[], memory={}, rewards=[], rounds=1)
    row = dict(data=json.dumps(progress), updated_at=datetime.now(UTC), revision=2)
    item = SimpleNamespace(id="a" * 32, to_dict=lambda: row)

    def collection(name):
        assert name == "progress"
        return SimpleNamespace(stream=lambda: iter([item]))

    client = SimpleNamespace(collection=collection)
    snapshot_progress(client, target, "demo-hiyori", "hiyori-coach")
    assert stat.S_IMODE(target.stat().st_mode) == 0o600
    result = json.loads(target.read_text())
    assert result["project"] == "demo-hiyori" and result["database"] == "hiyori-coach"
    assert result["progress"][item.id]["data"] == row["data"]
    assert result["progress"][item.id]["revision"] == 2
    assert not any(capsys.readouterr())
    with pytest.raises(FileExistsError):
        snapshot_progress(client, target, "demo-hiyori", "hiyori-coach")
    row["data"] = '{"unexpected":"should never be backed up"}'
    other = tmp_path / "other.secret"
    with pytest.raises(ValueError):
        snapshot_progress(client, other, "demo-hiyori", "hiyori-coach")
    assert not other.exists()


def test_viewer_command_changes_nothing_for_an_unknown_account(monkeypatch, capsys):
    import sys

    from coach import admin
    from coach.ledger import Ledger, MemoryStore
    from coach.members import Join, Members
    from coach.settings import Limits

    store = MemoryStore()
    monkeypatch.setattr(admin, "database_settings", lambda: ("demo-hiyori", "hiyori-coach"))
    monkeypatch.setattr(admin.Firestore, "from_config", lambda _: store)

    def run(*args):
        monkeypatch.setattr(sys, "argv", ["admin", "viewer", *args])
        try:
            admin.main()
        except SystemExit as stop:
            return stop.code
        return 0

    assert run("--name", "Alex") == 5 and "config/viewers" not in store.docs
    members = Members(Ledger(store, Limits()))
    members.invite("a" * 24)
    members.join(Join(name="Alex", password="synthetic-password", invite="a" * 24))
    assert run("--name", "ＡＬＥＸ") == 0 and len(store.docs["config/viewers"]["uids"]) == 1
    # A slip in the name keeps the account that was chosen before.
    assert run("--name", "Alexx") == 5 and run("--name", "a b") == 5
    assert len(store.docs["config/viewers"]["uids"]) == 1
    assert run("--nobody") == 0 and store.docs["config/viewers"] == {"uids": []}
    assert run() == 2 and "uid" not in capsys.readouterr().out
    # Waiting for a new password: nobody can sign in with this account at the moment.
    members.invite("b" * 24, "Alex")
    assert run("--name", "Alex") == 5
    members.join(Join(name="Alex", password="synthetic-password", invite="b" * 24))
    assert run("--name", "Alex") == 0

    # The client reports a refused transaction as a ValueError. That is trouble with the
    # access and says nothing about the account.
    def refused(_):
        raise ValueError("The transaction has no transaction ID")

    monkeypatch.setattr(store, "run", refused)
    assert run("--name", "Alex") == 1 and "access" in capsys.readouterr().err
