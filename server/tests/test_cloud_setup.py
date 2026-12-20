"""Exercise installation decisions with no Google account, model or external requests."""

import importlib.util
import json
import os
from pathlib import Path
from types import SimpleNamespace

import pytest

root = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("hiyori_cloud", root / "scripts/hiyori_cloud.py")
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)
PROJECT = "demo-hiyori"
URL = "https://hiyori-coach-123456789012.asia-east2.run.app"


class Fake(installer.Cloud):
    def __init__(self):
        super().__init__(PROJECT)
        self.calls = []
        self.admin = []
        self.created = None
        self.linked = True
        self.versions = []
        self.extra = {}
        self.tag = self.repository + ":fake"

    def build(self):
        return self.tag

    def operator(self, *args):
        self.admin.append(args)

    def g(self, *args, optional=False):
        self.calls.append(args)
        for prefix, value in self.extra.items():
            if args[: len(prefix)] == prefix:
                return value
        if args[:2] == ("projects", "describe"):
            return {"lifecycleState": "ACTIVE", "projectId": PROJECT}
        if args[:3] == ("billing", "projects", "describe"):
            return {"billingEnabled": self.linked}
        if args[:3] == ("run", "services", "describe"):
            return self.created
        if args[:2] == ("run", "deploy"):
            env = next(arg.split("=", 1)[1] for arg in args if arg.startswith("--set-env-vars="))
            values = [{"name": s.split("=", 1)[0], "value": s.split("=", 1)[1]} for s in env.split(",")]
            self.created = {
                "metadata": {"labels": {"hiyori": "learning"}},
                "spec": {
                    "template": {
                        "spec": {
                            "serviceAccountName": self.actor,
                            "containers": [{"image": self.tag, "env": values}],
                        }
                    }
                },
                "status": {"url": URL},
            }
        if args[:2] == ("secrets", "describe"):
            return {"labels": {"hiyori": "learning"}} if self.created else None
        if args[:3] == ("secrets", "versions", "list"):
            return self.versions
        if optional:
            return None
        return []


@pytest.fixture
def cloud(monkeypatch):
    monkeypatch.setattr(installer.shutil, "which", lambda n: n)
    monkeypatch.setattr(installer.subprocess, "run", lambda *args, **kwargs: SimpleNamespace(returncode=0))
    monkeypatch.setattr(installer, "health", lambda url, mode: None)
    monkeypatch.setattr("builtins.input", lambda message: "y")
    return Fake()


def test_separate_account_setup_and_explicit_activation(cloud):
    cloud.setup()
    assert cloud.service()["mode"] == "members"
    assert not cloud.admin
    deploy = next(a for a in cloud.calls if a[:2] == ("run", "deploy"))
    assert "--clear-secrets" in deploy and "--min=0" in deploy and "--max=2" in deploy
    assert not any("OPENAI_" in item for item in deploy)
    assert len([c for c in cloud.calls if "--enable-ttl" in c]) == 4
    assert any("--condition=" + cloud.condition in args for args in cloud.calls)
    assert not any("roles/editor" in str(args) for args in cloud.calls)
    with pytest.raises(installer.Stop, match="密鑰版本"):
        cloud.connect()
    assert not cloud.admin
    cloud.versions = [
        {"name": "versions/4", "state": "ENABLED"},
        {"name": "versions/17", "state": "DISABLED"},
    ]
    cloud.connect()
    assert cloud.admin == [("disable",), ("enable",)]
    assert cloud.service()["mode"] == "live"
    deploy = [a for a in cloud.calls if a[:2] == ("run", "deploy")][-1]
    assert "--set-secrets=OPENAI_API_KEY=" + installer.SECRET + ":4" in deploy
    assert all("access" not in args for args in cloud.calls)
    assert any("COACH_TOTAL_DAILY=40" in arg for arg in deploy)
    cloud.setup()
    assert len([a for a in cloud.calls if a[:2] == ("run", "deploy")]) == 2
    cloud.command("pause")
    assert cloud.admin[-1] == ("disable",)


def test_denied_or_missing_billing_never_deploys(cloud, monkeypatch):
    cloud.linked = False
    with pytest.raises(installer.Stop, match="帳單"):
        cloud.setup()
    assert len(cloud.calls) == 2
    cloud.linked = True
    monkeypatch.setattr("builtins.input", lambda _: "n")
    with pytest.raises(installer.Stop, match="停止"):
        cloud.setup()
    assert len(cloud.calls) == 4 and not cloud.admin
    for project in ("", "123456789", "project/path", "----", "anything?foo=bar"):
        with pytest.raises(installer.Stop):
            installer.Cloud(project)


@pytest.mark.parametrize(
    "prefix,other",
    [
        (
            ("firestore", "databases", "list"),
            [{"name": "projects/demo/databases/hiyori-coach", "locationId": "europe-west1"}],
        ),
        (("iam", "roles", "describe"), {"includedPermissions": ["datastore.entities.list"]}),
        (("run", "services", "describe"), {"metadata": {"labels": {}}}),
        (("secrets", "describe"), {"labels": {"other": "test"}}),
    ],
)
def test_no_takeover_of_unrelated_resources(cloud, prefix, other):
    cloud.extra[prefix] = other
    with pytest.raises(installer.Stop):
        cloud.setup()
    assert not any(
        "deploy" in cmd or "create" in cmd or "add-iam-policy-binding" in cmd for cmd in cloud.calls
    )


def test_connect_failure_leaves_model_switch_off(cloud, monkeypatch):
    cloud.setup()
    cloud.versions = [{"name": "versions/1", "state": "ENABLED"}]

    def refuse(url, mode):
        if mode == "live":
            raise installer.Stop("not ready")

    monkeypatch.setattr(installer, "health", refuse)
    with pytest.raises(installer.Stop):
        cloud.connect()
    assert cloud.admin == [("disable",)]


def test_cli_pins_explicit_project_and_never_prints_provider_data(monkeypatch, capsys):
    app = installer.Cloud(PROJECT)
    private = os.urandom(24).hex()

    def run(args, **kwargs):
        assert "--project=" + PROJECT in args
        assert "--quiet" in args and kwargs.get("capture_output")
        return SimpleNamespace(returncode=1, stderr="PERMISSION_DENIED " + private)

    monkeypatch.setattr(installer.subprocess, "run", run)
    with pytest.raises(installer.Stop) as error:
        app.g("projects", "describe", PROJECT)
    assert private not in str(error.value) + str(capsys.readouterr())


def test_no_billable_request_in_validation(monkeypatch):
    requests = []

    class Http:
        def open(self, req, timeout):
            requests.append(req)
            assert req.data is None and req.full_url in (URL + "/healthz", URL + "/v1/progress")
            if req.method == "OPTIONS":
                self.headers = {
                    "Access-Control-Allow-Origin": installer.UI,
                    "Access-Control-Allow-Methods": "GET,POST,PUT",
                }
                self.status = 200
            elif req.full_url.endswith("healthz"):
                self.status = 200
                self.headers = {}
            elif req.get_header("Origin") == installer.UI:
                self.status = 401
            else:
                self.status = 403
            return self

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return None

        def read(self, n):
            return json.dumps(
                {"mode": "live", "status": "ok"} if self.status == 200 else {"code": "session_expired"}
            ).encode()

    monkeypatch.setattr(installer, "build_opener", lambda *_: Http())
    installer.health(URL, "live", 1)
    assert len(requests) == 4
    with pytest.raises(installer.Stop):
        installer.health("https://untrusted.invalid", "live", 1)


def test_invite_file_outside_git(cloud, tmp_path):
    cloud.home = tmp_path / "private"
    cloud.setup()
    cloud.issue()
    cmd, flag, path = cloud.admin[-1]
    assert cmd == "invite" and flag == "--out" and Path(path).suffix == ".secret"
    assert Path(path).parent.stat().st_mode & 0o077 == 0
