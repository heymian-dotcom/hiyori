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
