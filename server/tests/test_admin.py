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
