"""Exercise installation decisions with no Google account, model or external requests."""

import importlib.util
import json
import os
import sys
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
    def __init__(self, region=installer.REGION):
        super().__init__(PROJECT, region)
        self.calls = []
        self.admin = []
        self.trial = self.unknown = 0
        self.created = None
        self.linked = True
        self.versions = []
        self.extra = {}
        self.tag = self.repository + ":fake"

    def build(self):
        return self.tag

    def operator(self, *args, answers=(0,)):
        self.admin.append(args)
        outcome = {"try-ai": self.trial, "viewer": self.unknown}.get(args[0], 0)
        assert outcome in answers
        return outcome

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
            image = next(arg.split("=", 1)[1] for arg in args if arg.startswith("--image="))
            for arg in args:
                if arg.startswith("--set-secrets="):
                    ref, version = arg.split("=", 2)[-1].split(":")
                    values.append(
                        {
                            "name": "OPENAI_API_KEY",
                            "valueFrom": {"secretKeyRef": {"name": ref, "key": version}},
                        }
                    )
            self.created = {
                "metadata": {"labels": {"hiyori": "learning"}},
                "spec": {
                    "template": {
                        "spec": {
                            "serviceAccountName": self.actor,
                            "containers": [{"image": image, "env": values}],
                        }
                    }
                },
                "status": {
                    "url": URL,
                    "conditions": [
                        {"type": "RoutesReady", "status": "True"},
                        {"type": "Ready", "status": "True"},
                    ],
                    "latestCreatedRevisionName": "hiyori-coach-00001-abc",
                    "latestReadyRevisionName": "hiyori-coach-00001-abc",
                    "traffic": [
                        {"latestRevision": True, "revisionName": "hiyori-coach-00001-abc", "percent": 100}
                    ],
                },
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
    monkeypatch.setattr(installer, "fingerprint", lambda: "0123456789ab")
    monkeypatch.setattr("builtins.input", lambda message: "y")
    instance = Fake()

    def current_policy(url):
        latest = next((a[0] for a in reversed(instance.admin) if a[0] in {"enable", "disable"}), None)
        return "unlimited" if latest == "enable" else "disabled"

    monkeypatch.setattr(installer, "policy", current_policy)
    instance.format_ready = True
    monkeypatch.setattr(
        installer, "progress_policy", lambda url: (current_policy(url), instance.format_ready)
    )
    return instance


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
    assert any("COACH_QUOTA=unlimited" in arg for arg in deploy)
    assert not any(
        name in str(deploy)
        for name in ("COACH_TOTAL_DAILY", "COACH_DAILY", "COACH_PER_MINUTE", "COACH_TOTAL_PER_MINUTE")
    )
    assert "COACH_LOGINS_PER_MINUTE=12" in str(deploy)
    cloud.connect()
    assert cloud.admin == [("disable",), ("enable",)]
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


@pytest.mark.parametrize("fault", [None, "origin", "method", "headers", "firestore", "status", "bad_route"])
def test_no_billable_request_in_validation(monkeypatch, fault):
    requests = []

    class Http:
        def open(self, req, timeout):
            requests.append(req)
            assert req.data is None and req.full_url == URL + "/v1/progress"
            assert req.method in ("OPTIONS", "GET")
            self.headers = {}
            self.body = {}
            if req.method == "OPTIONS":
                self.headers = {
                    "Access-Control-Allow-Origin": installer.UI,
                    "Access-Control-Allow-Methods": "GET,POST,PUT" if fault != "method" else "GET,POST",
                    "Access-Control-Allow-Headers": "Authorization, Content-Type"
                    if fault != "headers"
                    else "Content-Type",
                }
                self.status = 200
            elif req.get_header("Origin") == installer.UI:
                self.headers = {"Access-Control-Allow-Origin": installer.UI}
                self.status = 401
                self.body = {"code": "session_expired"}
                if fault == "firestore" and req.get_header("Authorization"):
                    self.status = 503
                if fault == "status":
                    self.status = 404
                if fault == "bad_route":
                    self.body = {"code": "bad_route"}
            else:
                self.status = 403
                self.body = {"code": "origin_denied"}
                if fault == "origin":
                    self.headers = {"Access-Control-Allow-Origin": "*"}
            return self

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return None

        def read(self, n):
            return json.dumps(self.body).encode()

    monkeypatch.setattr(installer, "build_opener", lambda *_: Http())
    if fault:
        with pytest.raises(installer.Stop):
            installer.health(URL, "members", 1)
        return
    installer.health(URL, "live", 1)
    assert len(requests) == 4
    assert not requests[0].get_header("Authorization") and requests[-1].get_header("Authorization")
    with pytest.raises(installer.Stop):
        installer.health("https://untrusted.invalid", "live", 1)


@pytest.mark.parametrize("fault", ["old", "pending", "split", "stale"])
def test_admin_never_trusts_revision_not_serving(cloud, fault):
    cloud.setup()
    status = cloud.created["status"]
    if fault == "old":
        status["latestCreatedRevisionName"] = "hiyori-coach-00002-xyz"
    elif fault == "pending":
        status["conditions"][-1]["status"] = "Unknown"
    elif fault == "split":
        status["traffic"][0]["percent"] = 50
    else:
        status["traffic"][0]["revisionName"] = "hiyori-coach-00000-xyz"
    with pytest.raises(installer.Stop, match="最新版本"):
        cloud.status()
    assert not cloud.admin


def test_management_mode_opens_with_status_without_setup(monkeypatch, capsys):
    actions = []
    answers = iter(["1", "11", "１２", "４", "３", "2", "0"])
    monkeypatch.setattr(
        installer.sys, "argv", ["hiyori_cloud.py", PROJECT, "--region", "asia-northeast1", "--manage"]
    )
    monkeypatch.setattr(installer.os, "umask", lambda _: None)
    monkeypatch.setattr("builtins.input", lambda _: next(answers))
    monkeypatch.setattr(installer.Cloud, "command", lambda c, action, *args: actions.append(action))
    installer.main()
    assert actions == ["status", "status", "invite", "connect"]
    assert "接續安裝" not in capsys.readouterr().out
    installer.sys.argv.insert(2, "setup")
    with pytest.raises(installer.Stop, match="其他操作"):
        installer.main()


@pytest.mark.parametrize(
    "names",
    [
        "",
        "person",
        "a1,A1",
        "ok,x",
        "ab,,cd",
        "ab,cd;exit",
        "x1,$HOME",
        "ab,cc/dd",
        "x1,--model",
        ",".join(f"x{i}" for i in range(31)),
    ],
)
def test_team_rejects_invalid_or_ambiguous_names(names):
    with pytest.raises(installer.Stop):
        installer.team_labels(names)


def legacy_service(cloud, monkeypatch):
    cloud.setup()
    env = cloud.created["spec"]["template"]["spec"]["containers"][0]["env"]
    env[:] = [e for e in env if e["name"] != "COACH_QUOTA"]
    cloud.versions = [{"state": "ENABLED", "name": "versions/7"}]
    cloud.calls.clear()
    monkeypatch.setattr(installer, "public_revision", lambda: REVISION)
    job = remote_job(cloud)
    cloud.extra[("builds", "list")] = [job]
    cloud.extra[("builds", "describe")] = job


def test_migrate_existing_members_then_enable_for_team(cloud, monkeypatch, tmp_path):
    legacy_service(cloud, monkeypatch)
    cloud.home = tmp_path / "home"
    labels = installer.team_labels("Aya,Ben,chi,dai,emi,fei")
    files = []
    monkeypatch.setattr(cloud, "download", files.append)
    cloud.launch_team(labels)
    assert cloud.admin[0][:3] == ("invite-team", "--names", ",".join(labels))
    assert cloud.admin[1:] == [("disable",), ("enable",)]
    assert len(files) == 1 and files[0].suffix == ".txt"
    assert files[0].with_suffix(".secret") == Path(cloud.admin[0][-1])
    assert cloud.service()["unlimited"] and cloud.service()["version"] == "7"
    assert cloud.service()["image"].endswith("@sha256:" + "4" * 64)
    assert not any(a[0] == "firestore" or "access" in a or a[:2] == ("builds", "submit") for a in cloud.calls)
    assert not any("aya" in str(a) for a in cloud.calls)
    cloud.launch_team(list(reversed(labels)))
    assert files == [files[0]] * 2
    assert len([a for a in cloud.calls if a[:2] == ("run", "deploy")]) == 1


def test_team_can_skip_paid_activation_and_cancel(cloud, tmp_path, monkeypatch):
    legacy_service(cloud, monkeypatch)
    cloud.home = tmp_path / "home"
    labels = ["peer01", "peer02"]
    monkeypatch.setattr("builtins.input", lambda _: "")
    with pytest.raises(installer.Stop):
        cloud.launch_team(labels)
    assert not cloud.admin
    monkeypatch.setattr("builtins.input", lambda _: "Ｉ")
    cloud.launch_team(labels)
    assert len(cloud.admin) == 1 and cloud.admin[0][0] == "invite-team"
    assert not any(a[0] in ("builds", "secrets", "billing") or "deploy" in a for a in cloud.calls)


def test_never_enable_a_stale_or_failed_upgrade(cloud, monkeypatch):
    legacy_service(cloud, monkeypatch)

    def raced(rev, *, upgrade):
        assert upgrade and rev == REVISION
        cloud.versions.append({"state": "ENABLED", "name": "versions/8"})
        return cloud.tag

    monkeypatch.setattr(cloud, "cloud_build", raced)
    with pytest.raises(installer.Stop, match="有變更"):
        cloud.connect()
    assert not cloud.admin and not any("deploy" in a for a in cloud.calls)


def test_connecting_ai_replaces_an_image_from_before_the_studio(cloud, monkeypatch):
    # Quota and group links are already set, so only the record format tells.
    legacy_service(cloud, monkeypatch)
    cloud.connect()
    cloud.calls.clear()
    cloud.connect()
    assert not any(a[:2] in (("run", "deploy"), ("builds", "describe")) for a in cloud.calls)
    cloud.format_ready = False
    cloud.connect()
    assert any(a[:2] == ("builds", "describe") for a in cloud.calls)
    assert any(a[:2] == ("run", "deploy") for a in cloud.calls)


def test_reconnecting_keeps_optional_settings_from_the_owner(cloud, monkeypatch):
    legacy_service(cloud, monkeypatch)
    cloud.connect()
    env = cloud.created["spec"]["template"]["spec"]["containers"][0]["env"]
    env += [{"name": "COACH_BUDGET_USD", "value": "50"}, {"name": "COACH_PRICE", "value": "1/0.1/6"}]
    cloud.versions = [{"state": "ENABLED", "name": "versions/9"}]
    cloud.calls.clear()
    cloud.connect()
    deploy = next(a for a in cloud.calls if a[:2] == ("run", "deploy"))
    settings = next(a for a in deploy if a.startswith("--set-env-vars="))
    assert "COACH_BUDGET_USD=50" in settings and "COACH_PRICE=1/0.1/6" in settings


@pytest.mark.parametrize(
    "record,made_of,ready",
    [("3", "same", True), ("3", None, False), ("3", "0123456789ab", False), ("2", "same", False)],
)
def test_any_change_to_the_service_is_installed_and_nothing_twice(monkeypatch, record, made_of, ready):
    import io

    from coach.progress import VERSION

    assert installer.RECORD == VERSION
    made_of = installer.fingerprint() if made_of == "same" else made_of
    headers = {
        "Access-Control-Allow-Origin": installer.UI,
        "Access-Control-Expose-Headers": "X-Hiyori-Progress, X-Hiyori-Studio, X-Hiyori-Build",
        "X-Hiyori-Progress": record,
        "X-Hiyori-Studio": "4",
        **({"X-Hiyori-Build": made_of} if made_of else {}),
    }

    class Reply(io.BytesIO):
        status = 200

    def opener(*_):
        reply = Reply(b'{"corrections":"unlimited"}')
        reply.headers = headers
        return SimpleNamespace(open=lambda request, timeout: reply)

    monkeypatch.setattr(installer, "build_opener", opener)
    assert installer.progress_policy(URL) == ("unlimited", ready)


def test_the_fingerprint_covers_exactly_what_goes_into_the_container(tmp_path, monkeypatch):
    import shutil
    import subprocess

    server = tmp_path / "server"
    shutil.copytree(
        root / "server", server, ignore=shutil.ignore_patterns(".venv", "__pycache__", ".*_cache")
    )
    monkeypatch.setattr(installer, "ROOT", tmp_path)
    monkeypatch.setattr(installer, "SERVER", server)

    def commit():
        who = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"]
        for command in (["add", "-A"], [*who, "commit", "-qm", "x"]):
            subprocess.run(["git", "-C", str(tmp_path), *command], check=True)
        return installer.fingerprint()

    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    seen = {commit()}
    # Operator tools, tests and guides are not part of the running service.
    for name in ("coach/admin.py", "tests/test_api.py", "DEPLOY.md"):
        (server / name).write_text((server / name).read_text() + "\n")
    assert commit() in seen
    for name in ("coach/voices.py", "coach/words.json", "requirements.txt", "Dockerfile"):
        (server / name).write_text((server / name).read_text() + "\n")
        made_of = commit()
        assert made_of not in seen and installer.re.fullmatch("[0-9a-f]{12}", made_of)
        seen.add(made_of)
    (server / "coach/voices.py").unlink()
    with pytest.raises(installer.Stop, match="唔齊"):
        commit()


@pytest.mark.parametrize("code,expected", [(404, ("unknown", False)), (503, None)])
def test_a_service_without_the_capability_route_is_old_not_broken(monkeypatch, code, expected):
    def opener(*_):
        def fail(request, timeout):
            raise installer.HTTPError(request.full_url, code, "x", {}, None)

        return SimpleNamespace(open=fail)

    monkeypatch.setattr(installer, "build_opener", opener)
    monkeypatch.setattr(installer.time, "sleep", lambda _: None)
    if expected:
        assert installer.progress_policy(URL) == expected
    else:
        with pytest.raises(installer.Stop):
            installer.progress_policy(URL)


def test_the_uploaded_folder_contains_everything_the_service_imports(tmp_path):
    """Only files named in .dockerignore reach Google. Run the real image check on exactly those."""
    server = root / "server"
    for name in (".dockerignore", ".gcloudignore"):
        lines = (server / name).read_text().split()
        folder = tmp_path / name.strip(".") / "coach"
        folder.mkdir(parents=True)
        for line in lines:
            if line.startswith("!coach/") and not line.endswith("/"):
                (folder / line.rsplit("/", 1)[1]).write_bytes((server / line[1:]).read_bytes())
        for check in (installer.PROGRESS_CHECK, "import coach.provider, coach.__main__, coach.firestore"):
            installer.subprocess.run(
                [installer.sys.executable, "-c", check],
                env={"COACH_MODE": "off", "COACH_CONTAINER": "1"},
                cwd=folder.parent,
                check=True,
                timeout=20,
            )


def test_failed_feature_check_pauses_billing(cloud, monkeypatch):
    legacy_service(cloud, monkeypatch)
    monkeypatch.setattr(installer, "policy", lambda u: "disabled")
    with pytest.raises(installer.Stop, match="已暫停"):
        cloud.connect()
    assert cloud.admin == [("disable",), ("enable",), ("disable",)]


def test_do_not_enable_altered_secret_reference(cloud, monkeypatch):
    legacy_service(cloud, monkeypatch)
    deploy = cloud.deploy

    def changed(*args):
        state = deploy(*args)
        return {**state, "version": "99"}

    monkeypatch.setattr(cloud, "deploy", changed)
    with pytest.raises(installer.Stop, match="設定未能確認"):
        cloud.connect()
    assert cloud.admin == [("disable",)]


@pytest.mark.parametrize("value", ["unlimited", "limited", "disabled", None, "", 0, "unlimted"])
def test_policy_uses_only_safe_capability_probe(monkeypatch, value):
    calls = []

    class Endpoint:
        status = 200
        headers = {"Access-Control-Allow-Origin": installer.UI}

        def open(self, request, timeout):
            assert request.get_method() == "GET" and request.data is None
            assert request.header_items() == [("Origin", installer.UI)]
            calls.append(request.full_url)
            return self

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self, size):
            assert size <= 512
            return json.dumps({"corrections": value}).encode()

    monkeypatch.setattr(installer, "build_opener", lambda handler: Endpoint())
    monkeypatch.setattr(installer.time, "sleep", lambda seconds: None)
    if value in {"unlimited", "limited", "disabled"}:
        assert installer.policy(URL) == value
    else:
        with pytest.raises(installer.Stop):
            installer.policy(URL)
    assert set(calls) == {URL + "/v1/capabilities"}
    with pytest.raises(installer.Stop):
        installer.policy(URL + "/unexpected")


def test_activation_cli_accepts_mobile_command_and_keeps_region(monkeypatch):
    args = [
        "hiyori_cloud.py",
        PROJECT,
        "--region",
        "asia-northeast1",
        "--team",
        "peer01,peer02,peer03,peer04,peer05,peer06",
    ]
    monkeypatch.setattr(installer.sys, "argv", args)
    monkeypatch.setattr(installer.os, "umask", lambda _: None)
    calls = []
    monkeypatch.setattr(
        installer.Cloud,
        "launch_team",
        lambda c, names, model: calls.append((c.project, c.region, names, model)),
    )
    installer.main()
    assert calls == [(PROJECT, "asia-northeast1", args[-1].split(","), installer.MODEL)]
    args.append("--manage")
    with pytest.raises(installer.Stop, match="其他操作"):
        installer.main()


def test_invite_file_outside_git(cloud, tmp_path):
    cloud.home = tmp_path / "private"
    cloud.setup()
    cloud.issue()
    cmd, flag, path = cloud.admin[-1]
    assert cmd == "invite" and flag == "--out" and Path(path).suffix == ".secret"
    assert Path(path).parent.stat().st_mode & 0o077 == 0


def test_tokyo_setup_is_consistent(cloud, capsys, monkeypatch):
    monkeypatch.setattr("builtins.input", lambda _: " Ｙ ")
    jp = Fake("asia-northeast1")
    jp.setup()
    assert "--location=asia-northeast1" in next(a for a in jp.calls if "databases" in a and "create" in a)
    assert "--locations=asia-northeast1" in next(a for a in jp.calls if a[:2] == ("secrets", "create"))
    deploy = next(a for a in jp.calls if a[:2] == ("run", "deploy"))
    assert "--region=asia-northeast1" in deploy
    assert "--image=" + jp.tag in deploy
    assert jp.tag.startswith("asia-northeast1-docker.pkg.dev/")
    output = capsys.readouterr().out
    assert "東京 asia-northeast1" in output and "香港" not in output


def test_menu_fullwidth_numbers_and_blank_line(monkeypatch):
    answers = iter(["", "４", "０"])
    selected = []
    monkeypatch.setattr(installer.sys, "argv", ["hiyori_cloud.py", PROJECT, "--region", "asia-northeast1"])
    monkeypatch.setattr(installer.os, "umask", lambda _: None)
    monkeypatch.setattr("builtins.input", lambda _: next(answers))
    monkeypatch.setattr(installer.Cloud, "command", lambda c, action, _: selected.append((c.region, action)))
    installer.main()
    assert selected == [("asia-northeast1", "status")]


def test_api_activation_hint_only_links_to_known_service(monkeypatch):
    app = installer.Cloud(PROJECT)
    for service in ("cloudbilling", "firestore", "other"):
        sample = f"SERVICE_DISABLED {service}.googleapis.com fakeprivate"
        monkeypatch.setattr(
            installer.subprocess,
            "run",
            lambda *a, msg=sample, **kw: SimpleNamespace(returncode=1, stderr=msg),
        )
        with pytest.raises(installer.Stop) as error:
            app.g("billing", "projects", "describe", PROJECT)
        msg = str(error.value)
        assert "fakeprivate" not in msg
        assert ("https://" in msg) is (service != "other")
        if service != "other":
            assert f"apis/library/{service}.googleapis.com?project={PROJECT}" in msg


@pytest.mark.parametrize(
    "response,attempts,ok",
    [
        (["dial tcp 192.0.2.1:443: connect: connection refused", ""], 2, True),
        (["connection reset", "unexpected EOF", "503 service unavailable"], 3, False),
        (["denied: access", "connection refused"], 1, False),
        (["unknown"], 1, False),
    ],
)
def test_docker_retry_only_transient_same_tag(response, attempts, ok, monkeypatch, capsys):
    command = ["docker", "push", "same-tag"]
    calls, delays = [], []
    private = os.urandom(24).hex()

    def run(args, **kw):
        calls.append(args)
        assert kw["capture_output"]
        err = response.pop(0)
        return SimpleNamespace(returncode=int(bool(err)), stdout="", stderr=err + private)

    monkeypatch.setattr(installer.subprocess, "run", run)
    monkeypatch.setattr(installer.time, "sleep", delays.append)
    if ok:
        installer.push_image(command)
    else:
        with pytest.raises(installer.Stop) as err:
            installer.push_image(command)
        assert private not in str(err.value)
    assert calls == [command] * attempts and len(delays) == attempts - 1
    assert private not in str(capsys.readouterr())


REVISION = "b" * 40


def remote_job(c):
    return {
        "id": "synthetic-12345",
        "status": "SUCCESS",
        "source": {"gitSource": {"url": installer.SOURCE, "revision": REVISION, "dir": "server"}},
        "tags": ["hiyori-coach-" + REVISION],
        "serviceAccount": f"projects/{c.project}/serviceAccounts/{c.builder}",
        "results": {
            "images": [{"name": c.repository + ":build-" + REVISION, "digest": "sha256:" + "4" * 64}]
        },
    }


def test_remote_install_after_local_upload_failure_without_recreating_data(cloud, monkeypatch):
    app = Fake("asia-northeast1")
    monkeypatch.setattr(installer, "public_revision", lambda: REVISION)
    monkeypatch.setattr(installer.shutil, "which", lambda tool: tool if tool == "gcloud" else None)
    remote = remote_job(app)
    app.extra[("firestore", "databases", "list")] = [
        {
            "name": "projects/demo-hiyori/databases/hiyori-coach",
            "locationId": app.region,
            "type": "FIRESTORE_NATIVE",
        }
    ]
    app.extra[("artifacts", "repositories", "describe")] = {
        "format": "DOCKER",
        "labels": {"hiyori": "learning"},
    }
    app.extra[("iam", "service-accounts", "describe", app.actor)] = {
        "email": app.actor,
        "displayName": installer.SERVICE_TITLE,
    }
    app.extra[("secrets", "describe")] = {"labels": {"hiyori": "learning"}}
    app.extra[("iam", "roles", "describe")] = {"includedPermissions": sorted(installer.PERMISSIONS)}
    g = app.g
    captured = []
    waits = []
    monkeypatch.setattr(installer.time, "sleep", waits.append)

    def intercept(*args, **kwargs):
        if args[:2] == ("builds", "submit"):
            assert args[2] == installer.SOURCE
            assert "--git-source-dir=server" in args
            assert "--git-source-revision=" + REVISION in args
            assert "--service-account=" + remote["serviceAccount"] in args
            path = Path(next(a.split("=", 1)[1] for a in args if a.startswith("--config=")))
            plan = json.loads(path.read_text())
            assert plan["options"] == {"logging": "CLOUD_LOGGING_ONLY"}
            assert plan["images"] == [remote["results"]["images"][0]["name"]]
            assert [s["id"] for s in plan["steps"]] == [
                "check-context",
                "get-python",
                "build-service",
                "test-service",
            ]
            assert all(s["name"] == "gcr.io/cloud-builders/docker" for s in plan["steps"])
            assert "--network=none" in plan["steps"][-1]["args"]
            assert "DOCKER_BUILDKIT" not in str(plan)
            assert "--mount" not in (root / "server/Dockerfile").read_text()
            assert "OPENAI" not in str(plan) and "secret" not in str(plan)
            captured.append(path)
            return {"id": remote["id"]}
        if args[:2] == ("builds", "describe"):
            return remote if waits else {"status": "WORKING"}
        return g(*args, **kwargs)

    monkeypatch.setattr(app, "g", intercept)
    app.command("cloud-build")
    assert waits == [10] and len(captured) == 1 and not captured[0].exists()
    assert not any(
        a[:3] in [("firestore", "databases", "create"), ("secrets", "create", installer.SECRET)]
        for a in app.calls
    )
    grant = next(a for a in app.calls if a[:3] == ("artifacts", "repositories", "add-iam-policy-binding"))
    assert "--member=serviceAccount:" + app.builder in grant
    assert "--role=roles/artifactregistry.writer" in grant and grant[3] == installer.REPO
    assert not any(app.builder in str(a) for a in app.calls if a[0] in {"secrets", "firestore"})
    assert [a for a in app.calls if a[0] == "projects" and app.builder in str(a)] == [
        (
            "projects",
            "add-iam-policy-binding",
            app.project,
            "--member=serviceAccount:" + app.builder,
            "--role=roles/logging.logWriter",
            "--condition=None",
        )
    ]
    deployed = next(a for a in app.calls if a[:2] == ("run", "deploy"))
    assert "--image=" + app.repository + "@sha256:" + "4" * 64 in deployed
    assert "--clear-secrets" in deployed and not app.admin
    app.command("cloud-build")
    assert len(captured) == 1 and len([a for a in app.calls if a[:2] == ("run", "deploy")]) == 1


@pytest.mark.parametrize("alter", ["ok", "identity", "source", "digest", "failed", "name"])
def test_resume_build_never_repeats_submission_or_accepts_another_image(cloud, alter):
    job = remote_job(cloud)
    cloud.extra[("builds", "list")] = [{**job, "status": "QUEUED"}]
    cloud.extra[("builds", "describe")] = job
    if alter == "identity":
        job["serviceAccount"] = cloud.actor
    elif alter == "source":
        job["source"]["gitSource"]["revision"] = "a" * 40
    elif alter == "digest":
        job["results"]["images"][0]["digest"] = "latest"
    elif alter == "failed":
        job["status"] = "FAILURE"
    elif alter == "name":
        job["results"]["images"][0]["name"] = "unrelated"
    if alter == "ok":
        assert cloud.cloud_build(REVISION) == cloud.repository + "@sha256:" + "4" * 64
    else:
        with pytest.raises(installer.Stop):
            cloud.cloud_build(REVISION)
    assert not any(a[:2] in (("builds", "submit"), ("run", "deploy")) for a in cloud.calls)


def test_cloud_build_declined_or_unknown_service_account(cloud, monkeypatch):
    monkeypatch.setattr(installer, "public_revision", lambda: REVISION)
    monkeypatch.setattr("builtins.input", lambda _: "n")
    with pytest.raises(installer.Stop):
        cloud.command("cloud-build")
    assert not any(a[0] in ("services", "builds", "run") for a in cloud.calls)
    cloud.extra[("iam", "service-accounts", "describe", cloud.builder)] = {
        "email": cloud.builder,
        "displayName": "Unrelated",
    }
    with pytest.raises(installer.Stop):
        cloud.cloud_build(REVISION)
    assert not any("add-iam-policy-binding" in a for a in cloud.calls)


@pytest.mark.parametrize(
    "failure,phrase",
    [
        ("PUSH_FAILED", "Artifact Registry"),
        ("PUSH_NOT_AUTHORIZED", "寫入權限"),
        ("PUSH_IMAGE_NOT_FOUND", "搵唔到指定映像"),
        ("FETCH_SOURCE_FAILED", "GitHub"),
        ("LOGGING_FAILURE", "日誌失敗"),
        ("USER_BUILD_STEP", "建置階段"),
        (None, "未有詳細步驟記錄"),
    ],
)
def test_diagnose_old_build_only_reads_own_project(cloud, failure, phrase, capsys):
    sample = os.urandom(24).hex()
    job = dict(remote_job(cloud), status="FAILURE", options={"logging": "NONE"})
    job["failureInfo"] = {"type": failure, "detail": sample}
    other = dict(job, serviceAccount=cloud.actor, status="SUCCESS")
    cloud.extra[("builds", "list")] = [other, job]
    cloud.command("diagnose")
    assert [(a[0], a[1]) for a in cloud.calls] == [("projects", "describe"), ("builds", "list")]
    assert cloud.location in cloud.calls[-1]
    out = capsys.readouterr().out
    assert phrase in out and "舊版" in out and sample not in out and "SUCCESS" not in out
    assert f"region={cloud.region}/{job['id']}?project={cloud.project}" in out


@pytest.mark.parametrize(
    "detail,hint",
    [
        ("ERROR: No matching distribution found for sample", "套件版本"),
        ("ERROR: BuildKit is enabled but the buildx component is missing", "兼容性"),
        ("denied: access forbidden", "權限問題"),
        ("TOOMANYREQUESTS", "下載次數"),
        ("failed to read dockerfile", "建置檔案"),
        ("TLS connection refused", "網絡連線"),
        ("[Errno 101] Network is unreachable\nNo matching distribution found", "網絡連線"),
        ("CERTIFICATE_VERIFY_FAILED\nNo matching distribution found", "連線憑證"),
        ("Error processing request", "未完成"),
    ],
)
def test_check_build_logs_limited_to_one_job_and_hidden(cloud, detail, hint, capsys):
    job = dict(remote_job(cloud), status="FAILURE", options={"logging": "CLOUD_LOGGING_ONLY"})
    job["steps"] = [{"status": "SUCCESS"}, {"id": "build-service", "status": "FAILURE", "exitCode": 1}]
    sample = os.urandom(24).hex()
    job["statusDetail"] = sample
    cloud.extra[("builds", "list")] = [job]
    cloud.extra[("logging", "read")] = [{"textPayload": detail + " " + sample}, {"jsonPayload": sample}]
    cloud.command("diagnose")
    assert len(cloud.calls) == 3 and cloud.calls[-1][:2] == ("logging", "read")
    assert cloud.calls[-1][2] == 'resource.type="build" AND resource.labels.build_id="synthetic-12345"'
    out = capsys.readouterr().out
    assert "建置服務容器未完成（退出碼 1）" in out and hint in out and sample not in out


def test_old_missing_step_status_and_partial_timing():
    job = {"status": "FAILURE", "steps": [{"exitCode": 1}], "timing": {"BUILD": {}}}
    assert "退出碼 1" in installer.build_diagnosis(job)
    job["steps"] = [{"status": "SUCCESS"}]
    job["timing"]["PUSH"] = {}
    assert "最後記錄嘅階段係上傳" in installer.build_diagnosis(job)


def test_unknown_build_is_not_queried_or_printed(cloud, capsys):
    job = dict(remote_job(cloud), status="FAILURE", options={"logging": "CLOUD_LOGGING_ONLY"})
    job["id"] = 'something" OR "invalid'
    other = remote_job(cloud)
    other["source"]["gitSource"]["url"] = "https://invalid.example/other.git"
    cloud.extra[("builds", "list")] = [job, other]
    with pytest.raises(installer.Stop, match="未搵到日語建置"):
        cloud.command("diagnose")
    assert len(cloud.calls) == 2 and "invalid" not in capsys.readouterr().out


def test_retry_failed_same_revision_requires_confirmation(cloud, monkeypatch):
    cloud.extra[("builds", "list")] = [dict(remote_job(cloud), status="FAILURE")]
    monkeypatch.setattr("builtins.input", lambda _: "n")
    with pytest.raises(installer.Stop, match="停止"):
        cloud.cloud_build(REVISION)
    assert not any(
        a[:2] in [("builds", "submit"), ("run", "deploy")] or "add-iam-policy-binding" in a
        for a in cloud.calls
    )


def test_different_version_in_progress_does_not_start_a_second_build(cloud):
    cloud.extra[("builds", "list")] = [dict(remote_job(cloud), status="WORKING")]
    with pytest.raises(installer.Stop, match="另一個日語版本"):
        cloud.cloud_build("a" * 40)
    assert not any(a[:2] in [("builds", "submit"), ("run", "deploy")] for a in cloud.calls)


def test_check_build_then_menu_never_calls_setup_on_its_own(monkeypatch):
    selected = []
    monkeypatch.setattr(
        installer.sys, "argv", ["hiyori_cloud.py", PROJECT, "--region", "asia-northeast1", "--check-build"]
    )
    monkeypatch.setattr(installer.os, "umask", lambda _: None)
    monkeypatch.setattr("builtins.input", lambda _: "0")
    monkeypatch.setattr(installer.Cloud, "command", lambda c, action, *_: selected.append((c.region, action)))
    installer.main()
    assert selected == [("asia-northeast1", "diagnose")]
    installer.sys.argv.insert(2, "cloud-build")
    with pytest.raises(installer.Stop, match="其他操作"):
        installer.main()
    assert selected == [("asia-northeast1", "diagnose")]


def test_group_activation_and_recovery_use_one_cloud_build(cloud, monkeypatch, tmp_path):
    legacy_service(cloud, monkeypatch)
    cloud.home = tmp_path / "owner"
    calls = []
    group_id = "c" * 64
    labels = installer.team_labels("T1,t2,t3,t4,t5,t6")
    monkeypatch.setattr(installer, "verify_group", lambda url, gid: calls.append((url, gid)))
    monkeypatch.setattr(cloud, "download", lambda path: pytest.fail("No file should be sent to the operator"))
    cloud.launch_group(labels, group_id)
    assert cloud.service()["groups"] and cloud.service()["unlimited"]
    assert [a[0] for a in cloud.admin] == ["disable", "enable", "invite-team"]
    assert cloud.admin[-1][1:5] == ("--names", ",".join(labels), "--group-id", group_id)
    cloud.launch_group(labels, group_id)
    assert cloud.admin[-1] == cloud.admin[-2]
    assert len([a for a in cloud.calls if a[:2] == ("run", "deploy")]) == 1
    assert calls == [(URL, group_id)] * 2
    assert not any(group_id in str(a) or "t1,t2" in str(a) for a in cloud.calls)


def test_group_legacy_unlimited_version_also_needs_upgrade(cloud, monkeypatch, tmp_path):
    legacy_service(cloud, monkeypatch)
    cloud.home = tmp_path / "owner"
    cloud.connect()
    env = cloud.created["spec"]["template"]["spec"]["containers"][0]["env"]
    env[:] = [e for e in env if e["name"] != "COACH_GROUP_LINKS"]
    assert cloud.status()["policy"] == "unlimited"
    cloud.calls.clear()
    monkeypatch.setattr(installer, "verify_group", lambda *a: None)
    cloud.launch_group(["teama", "teamb"], "d" * 64)
    assert cloud.service()["groups"]
    assert len([a for a in cloud.calls if a[:2] == ("run", "deploy")]) == 1


def test_group_activation_invalid_cancel_or_no_model(cloud, monkeypatch, tmp_path):
    legacy_service(cloud, monkeypatch)
    env = cloud.created["spec"]["template"]["spec"]["containers"][0]["env"]
    env[:] = [e for e in env if e["name"] != "COACH_GROUP_LINKS"]
    cloud.home = tmp_path / "owner"
    labels = ["aa", "bb"]
    for group_id in ["i" * 24, "z" * 64, "0" * 65, "", "f" * 64 + ";"]:
        with pytest.raises(installer.Stop):
            cloud.launch_group(labels, group_id)
    assert not cloud.calls
    monkeypatch.setattr("builtins.input", lambda _: "n")
    with pytest.raises(installer.Stop):
        cloud.launch_group(labels, "a" * 64)
    assert not cloud.admin
    monkeypatch.setattr("builtins.input", lambda _: "i")
    monkeypatch.setattr(installer, "verify_group", lambda *a: None)
    cloud.launch_group(labels, "a" * 64)
    assert cloud.service()["mode"] == "members" and cloud.service()["groups"]
    assert not any(a[0] == "secrets" for a in cloud.calls)
    assert [a[0] for a in cloud.admin] == ["invite-team"]


def test_group_activation_cli_keeps_exact_roster_and_project(monkeypatch):
    args = ["hiyori_cloud.py", PROJECT, "--region", "asia-northeast1", "--group-id", "b" * 64]
    calls = []
    monkeypatch.setattr(installer.sys, "argv", args)
    monkeypatch.setattr(installer.os, "umask", lambda _: None)
    monkeypatch.setattr(
        installer.Cloud,
        "launch_group",
        lambda c, names, gid, model: calls.append((c.project, c.region, names, gid, model)),
    )
    with pytest.raises(installer.Stop):
        installer.main()
    args.extend(["--team", "aa,bb"])
    installer.main()
    assert calls == [(PROJECT, "asia-northeast1", ["aa", "bb"], "b" * 64, installer.MODEL)]


@pytest.mark.parametrize("state", ["ready", "pending", "expired", "wrong"])
def test_group_check_requires_verified_state_only(monkeypatch, state):
    calls = []

    class Reply:
        status = 200
        headers = {"Access-Control-Allow-Origin": installer.UI}

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def read(self, limit):
            assert limit == 512
            return json.dumps({"state": state}).encode()

    def open_check(request, timeout):
        assert request.full_url == URL + "/v1/groups/status"
        assert json.loads(request.data) == {"group_id": "a" * 64}
        assert request.get_method() == "POST"
        calls.append(request)
        return Reply()

    monkeypatch.setattr(installer, "build_opener", lambda *_: SimpleNamespace(open=open_check))
    monkeypatch.setattr(installer.time, "sleep", lambda _: None)
    if state == "ready":
        installer.verify_group(URL, "a" * 64)
    else:
        with pytest.raises(installer.Stop):
            installer.verify_group(URL, "a" * 64)
    assert len(calls) == (1 if state in {"ready", "expired"} else 3)


def update_fixture(cloud, monkeypatch, tmp_path, *, changed=False, broken=False):
    """A small Cloud Run: revisions, tags and one share of traffic."""
    import copy

    monkeypatch.setattr(installer, "public_revision", lambda: REVISION)
    cloud.setup()
    cloud.deploy(cloud.tag, 3)
    cloud.home = tmp_path / "private"
    cloud.admin.clear()
    cloud.calls.clear()
    base = cloud.created["status"]["latestReadyRevisionName"]
    before = cloud.created["spec"]["template"]["spec"]["containers"][0]["image"]
    images = {base: before}
    g = cloud.g

    def address(tag):
        return URL.replace("https://", "https://" + tag + "---")

    def serving():
        return next(t["revisionName"] for t in cloud.created["status"]["traffic"] if t.get("percent"))

    # The first deployment sends traffic to whatever is newest.
    cloud.created["status"]["traffic"] = [dict(revisionName=base, percent=100, latestRevision=True)]

    def intercept(*args, **kwargs):
        options = dict(a.split("=", 1) for a in args if a.startswith("--") and "=" in a)
        if args[:2] == ("builds", "list"):
            return [remote_job(cloud)]
        if args[:2] == ("builds", "describe"):
            return remote_job(cloud)
        if args[:3] == ("run", "revisions", "describe"):
            return {"metadata": {"name": args[3]}, "spec": {"containers": [{"image": images[args[3]]}]}}
        if args[:3] == ("run", "services", "update"):
            assert "--no-traffic" in args
            assert all("env-vars" not in a and "secret" not in a for a in args)
            name = f"hiyori-coach-0000{len(images) + 1}-abc"
            images[name] = options["--image"]
            old = cloud.created["status"]["traffic"]
            rows = [dict(revisionName=serving(), percent=100), *(t for t in old if t.get("tag"))]
            if "--tag" in options:
                tag = options["--tag"]
                rows.append(dict(revisionName=name, tag=tag, url=address(tag)))
            cloud.created = copy.deepcopy(cloud.created)
            container = cloud.created["spec"]["template"]["spec"]["containers"][0]
            container["image"] = images[name]
            if changed:
                container["env"].append({"name": "OPENAI_MODEL", "value": "changed"})
            cloud.created["status"].update(
                latestReadyRevisionName=name, latestCreatedRevisionName=name, traffic=rows
            )
        if args[:3] == ("run", "services", "update-traffic"):
            assert "--to-latest" in args
            name = cloud.created["status"]["latestReadyRevisionName"]
            if images[name] != before:
                # Never before a backup and a real trial of exactly this version.
                assert not broken and not changed
                staged = next(t["url"] for t in cloud.created["status"]["traffic"] if t.get("tag"))
                assert [a[0] for a in cloud.admin[-2:]] == ["snapshot-progress", "try-ai"]
                assert cloud.admin[-1][1:] == ("--url", staged, "--previous", URL)
            cloud.created["status"]["traffic"] = [
                dict(revisionName=name, percent=100, latestRevision=True),
                *(
                    t
                    for t in cloud.created["status"]["traffic"]
                    if t.get("tag") and t["tag"] != options.get("--remove-tags")
                ),
            ]
        return g(*args, **kwargs)

    def probe(url):
        rows = cloud.created["status"]["traffic"]
        name = serving() if url == URL else next(t["revisionName"] for t in rows if t.get("url") == url)
        return "unlimited", images[name] != before and not broken

    monkeypatch.setattr(cloud, "g", intercept)
    monkeypatch.setattr(installer, "progress_policy", probe, raising=False)


def test_safe_progress_rollout_has_no_invite_secret_or_iam_mutations(cloud, monkeypatch, tmp_path):
    update_fixture(cloud, monkeypatch, tmp_path)
    cloud.upgrade_progress()
    cloud.upgrade_progress()
    commands = [a[:3] for a in cloud.calls]
    assert commands.count(("run", "services", "update")) == 1
    assert commands.count(("run", "services", "update-traffic")) == 1
    assert not any("add-iam-policy-binding" in a or a[0] == "secrets" for a in cloud.calls)
    assert [a[0] for a in cloud.admin] == ["snapshot-progress", "try-ai"]
    assert cloud.service()["version"] == "3"


def moves(cloud, command):
    return sum(a[:3] == ("run", "services", command) for a in cloud.calls)


def test_a_feature_that_fails_in_both_versions_does_not_stop_the_update(cloud, monkeypatch, tmp_path, capsys):
    update_fixture(cloud, monkeypatch, tmp_path)
    cloud.trial = 3
    cloud.upgrade_progress()
    assert "舊版一樣用唔到" in capsys.readouterr().out
    assert moves(cloud, "update") == moves(cloud, "update-traffic") == 1


@pytest.mark.parametrize("fixed_by_a_new_commit", [True, False])
def test_a_feature_that_got_worse_puts_everything_back(cloud, monkeypatch, tmp_path, fixed_by_a_new_commit):
    update_fixture(cloud, monkeypatch, tmp_path)
    before = cloud.service()
    cloud.trial = 4
    with pytest.raises(installer.Stop, match="冇切換"):
        cloud.upgrade_progress()
    # Same image, settings and traffic as before: the menu works and nothing is left over.
    after = cloud.service()
    assert {**after, "revision": None} == {**before, "revision": None}
    assert [t.get("tag") for t in cloud.created["status"]["traffic"]] == [None]
    if fixed_by_a_new_commit:
        monkeypatch.setattr(installer, "public_revision", lambda: "c" * 40)
        monkeypatch.setattr(sys.modules[__name__], "REVISION", "c" * 40)
    cloud.trial = 0
    cloud.upgrade_progress()
    assert cloud.service()["image"] != before["image"]
    cloud.upgrade_progress()
    assert moves(cloud, "update") == 3


def test_an_update_interrupted_by_a_newer_commit_starts_again_cleanly(cloud, monkeypatch, tmp_path, capsys):
    update_fixture(cloud, monkeypatch, tmp_path)
    original = cloud.operator

    def interrupted(*_, **__):
        raise installer.Stop("line dropped")

    monkeypatch.setattr(cloud, "operator", interrupted)
    with pytest.raises(installer.Stop, match="line dropped"):
        cloud.upgrade_progress()
    # The menu says what to do instead of blaming the service.
    with pytest.raises(installer.Stop, match="重貼更新指令"):
        cloud.service()
    monkeypatch.setattr(cloud, "operator", original)
    monkeypatch.setattr(installer, "public_revision", lambda: "c" * 40)
    monkeypatch.setattr(sys.modules[__name__], "REVISION", "c" * 40)
    cloud.upgrade_progress()
    assert "先還原" in capsys.readouterr().out
    assert [t.get("tag") for t in cloud.created["status"]["traffic"]] == [None]
    assert cloud.service()["image"].endswith("c" * 40) or cloud.service()["image"] != cloud.tag


@pytest.mark.parametrize("error", ["changed", "broken", "snapshot"])
def test_safe_progress_rollout_refuses_invalid_service_or_failed_backup(cloud, monkeypatch, tmp_path, error):
    update_fixture(cloud, monkeypatch, tmp_path, changed=error == "changed", broken=error == "broken")
    if error == "snapshot":

        def fail(*_, **__):
            raise installer.Stop("no safe backup")

        monkeypatch.setattr(cloud, "operator", fail)
    with pytest.raises(installer.Stop):
        cloud.upgrade_progress()
    assert not any(a[:3] == ("run", "services", "update-traffic") for a in cloud.calls)


def test_built_image_runs_real_save_contract_offline():
    env = {"COACH_MODE": "off", "COACH_CONTAINER": "1"}
    plan = installer.build_plan("sample", "check", "0123456789ab")
    assert "BUILD=0123456789ab" in plan["steps"][2]["args"]
    step = plan["steps"][-1]["args"]
    assert "--network=none" in step and step[-2] == "-c"
    installer.subprocess.run(
        [installer.sys.executable, "-c", step[-1]], env=env, cwd=root / "server", check=True, timeout=20
    )


def test_cold_start_or_reconnect_reuses_staged_revision(cloud, monkeypatch, tmp_path):
    update_fixture(cloud, monkeypatch, tmp_path)
    original = cloud.operator

    def interrupted(*_, **__):
        raise installer.Stop("interrupted")

    monkeypatch.setattr(cloud, "operator", interrupted)
    with pytest.raises(installer.Stop, match="interrupted"):
        cloud.upgrade_progress()
    monkeypatch.setattr(cloud, "operator", original)
    cloud.upgrade_progress()
    assert sum(a[:3] == ("run", "services", "update") for a in cloud.calls) == 1
    assert sum(a[:3] == ("run", "services", "update-traffic") for a in cloud.calls) == 1


def test_admin_tool_answers_are_checked_and_ctrl_c_lets_it_clean_up(monkeypatch, tmp_path):
    import hashlib

    app = installer.Cloud(PROJECT)
    app.home = tmp_path / "private"
    files = sorted(installer.SERVER.glob("requirements*.txt"))
    stamp = hashlib.sha256(b"".join(f.read_bytes() for f in files)).hexdigest()[:16]
    tools = app.home / ("tools-" + stamp)
    (tools / "bin").mkdir(parents=True)
    app.home.chmod(0o700)
    (tools / "ready").touch()
    python = tools / "bin" / "python"
    python.write_text("#!/bin/sh\nexit 3\n")
    python.chmod(0o700)
    assert app.operator("try-ai", answers=(0, 3, 4)) == 3
    with pytest.raises(installer.Stop):
        app.operator("usage")
    waits = []

    class Child:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def wait(self, timeout=None):
            waits.append(timeout)
            if len(waits) == 1:
                raise KeyboardInterrupt
            return 1

    monkeypatch.setattr(installer.subprocess, "Popen", Child)
    with pytest.raises(KeyboardInterrupt):
        app.operator("try-ai")
    assert waits == [None, 10]


def test_an_upgrade_can_choose_who_sees_the_costs(cloud, monkeypatch, tmp_path, capsys):
    update_fixture(cloud, monkeypatch, tmp_path)
    cloud.unknown = 5
    # The update itself is finished by then. Only the choice has to be repeated.
    with pytest.raises(installer.Stop, match="未搵到「Alexx」"):
        cloud.upgrade("Alexx")
    assert "新版學習服務已上線" in capsys.readouterr().out
    cloud.unknown = 0
    cloud.upgrade("Alex")
    out = capsys.readouterr().out
    assert "毋須重複建置" in out and "已設定「Alex」" in out
    assert [a for a in cloud.admin if a[0] == "viewer"] == [
        ("viewer", "--name", "Alexx"),
        ("viewer", "--name", "Alex"),
    ]
    assert moves(cloud, "update") == moves(cloud, "update-traffic") == 1
    cloud.upgrade()
    assert sum(a[0] == "viewer" for a in cloud.admin) == 2


def test_the_menu_can_change_or_withdraw_who_sees_the_costs(cloud, monkeypatch, capsys):
    monkeypatch.setattr(cloud, "verify", lambda **_: None)
    answers = iter(["Mei", "", "a b"])
    monkeypatch.setattr("builtins.input", lambda _: next(answers))
    cloud.command("viewer")
    cloud.command("viewer")
    assert cloud.admin == [("viewer", "--name", "Mei"), ("viewer", "--nobody")]
    assert "已設定「Mei」" in (out := capsys.readouterr().out) and "已取消" in out
    # The menu may be newer than the service, which then has no such page yet.
    assert "後端更新到最新版" in out
    with pytest.raises(installer.Stop, match="核對登入名"):
        cloud.command("viewer")
    # Numbers that guides already mention keep their meaning.
    assert list(installer.OPTIONS)[12:] == ["budget", "viewer", "unlink"]


def test_viewer_option_belongs_to_the_upgrade_and_takes_a_game_name(monkeypatch):
    chosen = []
    monkeypatch.setattr(installer.Cloud, "upgrade", lambda self, viewer=None: chosen.append(viewer))
    monkeypatch.setattr(installer.os, "umask", lambda _: None)
    base = ["hiyori_cloud.py", PROJECT, "--region", "asia-northeast1"]
    for name in ("Alex", "美怡", "Jun.L"):
        monkeypatch.setattr(installer.sys, "argv", [*base, "--upgrade-progress", "--viewer", name])
        installer.main()
    assert chosen == ["Alex", "美怡", "Jun.L"]
    for extra in (
        ["--viewer", "Alex"],
        ["--upgrade-progress", "--viewer", "a b"],
        ["--upgrade-progress", "--viewer=-x"],
    ):
        monkeypatch.setattr(installer.sys, "argv", [*base, *extra])
        with pytest.raises((installer.Stop, SystemExit)):
            installer.main()
    assert len(chosen) == 3


def test_upgrade_cli_preserves_service_and_does_not_launch_setup(monkeypatch):
    got = []
    monkeypatch.setattr(
        installer.Cloud, "upgrade_progress", lambda self: got.append((self.project, self.region))
    )
    monkeypatch.setattr(installer.os, "umask", lambda _: None)
    args = ["hiyori_cloud.py", PROJECT, "--region", "asia-northeast1", "--upgrade-progress"]
    monkeypatch.setattr(installer.sys, "argv", args)
    installer.main()
    assert got == [(PROJECT, "asia-northeast1")]
    for extra in (["--team", "alice,bob"], ["--manage"], ["--check-build"], ["connect"]):
        monkeypatch.setattr(installer.sys, "argv", [*args, *extra])
        with pytest.raises((installer.Stop, SystemExit)):
            installer.main()
    assert len(got) == 1
