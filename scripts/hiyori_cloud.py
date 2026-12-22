#!/usr/bin/env python3
"""Interactive, single-project installer and operator menu for Google Cloud Shell.

This file runs only on the owner's machine or Cloud Shell. No OpenAI credential,
Google token or learner password is accepted as input or printed by the installer.
"""

import argparse
import contextlib
import hashlib
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import HTTPRedirectHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "server"
NAME = "hiyori-coach"
ACTOR = "hiyori-coach-run"
SERVICE_TITLE = "Hiyori private learning runtime"
ROLE = "hiyoriCoachRuntime"
REPO = "hiyori-learning"
SOURCE = "https://github.com/heymian-dotcom/hiyori.git"
BUILDER = "hiyori-coach-build"
BUILD_TITLE = "Hiyori learning image builder"
PENDING = {"PENDING", "QUEUED", "WORKING"}
FINISHED = {"SUCCESS", "FAILURE", "INTERNAL_ERROR", "TIMEOUT", "CANCELLED", "EXPIRED"}
BUILD_PHASE = {
    "check-context": "核對服務檔案",
    "get-python": "下載 Python 基礎映像",
    "build-service": "建置服務容器",
    "test-service": "測試容器載入",
}
DOCKER_BUILDER = "gcr.io/cloud-builders/docker"
SECRET = "hiyori-coach-openai"
UI = "https://heymian-dotcom.github.io"
SERVICE_URL = r"https://(?:skills-[a-f0-9]{12}---)?hiyori-coach-[a-z0-9.-]+\.run\.app"
LABEL = "hiyori=learning"
REGION = "asia-east2"
REGION_NAMES = {"asia-east2": "香港", "asia-northeast1": "東京"}
MODEL = "gpt-5.4-mini-2026-03-17"
RECORD = "3"  # The newest record format, VERSION in server/coach/progress.py.
STAGED = r"skills-[0-9a-f]{12}"  # Tag of a version that has no traffic yet.
LOGIN = r"(?!-)[\w.-]{2,24}"  # A name in the game, as members.handle accepts it.
# Settings an owner may add in Cloud Run. Reconnecting OpenAI must not drop them.
OPTIONAL = ("COACH_BUDGET_USD", "COACH_PRICE", "OPENAI_SPEECH_MODEL", "OPENAI_LISTEN_MODEL")
API = ("iam", "cloudresourcemanager", "run", "artifactregistry", "firestore", "secretmanager")
# Upgrades that GitHub starts. A service account is measured by the APIs of its own project,
# so everything it calls has to be switched on there.
LINK_API = (*API, "cloudbuild", "logging", "cloudbilling", "serviceusage", "iamcredentials", "sts")
POOL = "hiyori-github"
PROVIDER = "github-main"
DEPLOYER = "hiyori-deploy"
LINK_TITLE = "Hiyori upgrades from GitHub"
WORKFLOW = ".github/workflows/backend.yml"
# Only this workflow file, on the main branch of this repository, and not for a pull request.
# The numbers belong to the repository and its owner for good, even if a name changes hands.
CLAIMS = {
    "repository_id": "1501979630",
    "repository_owner_id": "366602154",
    "ref": "refs/heads/main",
    "runner_environment": "github-hosted",
    "environment": "backend",
    "workflow_ref": f"heymian-dotcom/hiyori/{WORKFLOW}@refs/heads/main",
}
CALLER = "(assertion.event_name=='push' || assertion.event_name=='workflow_dispatch') && " + " && ".join(
    f"assertion.{name}=='{value}'" for name, value in CLAIMS.items()
)
PERMISSIONS = {
    "datastore.databases.get",
    "datastore.entities.get",
    "datastore.entities.create",
    "datastore.entities.update",
    "datastore.entities.delete",
}


class Stop(Exception):
    """A safe, operator-readable diagnostic. Do not dump CLI output or request bodies."""


class IdentityPending(Stop):
    """IAM hasn't propagated a newly created service identity yet."""


class NotThere(Stop):
    """Google does not know the resource, or not yet."""


def cleaned(text):
    """An error message without addresses of people or anything that could be a token."""
    text = re.sub(r"[\w.+-]+@(?!(?:[\w-]+\.)?(?:iam\.)?gserviceaccount\.com)[\w.-]+", "…", text)
    return " ".join(re.sub(r"[\w+=-]{40,}", "…", text).split())[:300]


def push_image(command):
    """Keep the same tag and Docker credential helper across bounded transport retries."""
    for attempt in range(3):
        print(f"上傳到 Google Artifact Registry（第 {attempt + 1} 次，最多 3 次）。", flush=True)
        result = subprocess.run(command, capture_output=True, text=True, errors="replace")
        if result.returncode == 0:
            return
        # CLI output may include a temporary URL or a credential-helper message.
        # Never echo it. Only retry transient upload problems, never access failures.
        info = (result.stdout + result.stderr).lower()
        if re.search(r"unauthorized|unauthenticated|permission|denied|forbidden|credential|x509:", info):
            raise Stop("容器未上傳。請核對 Google 登入、項目、容器倉庫寫入權限同憑證設定。")
        if not re.search(
            r"connection refused|connection reset|timed? ?out|timeout|unexpected eof|"
            r"temporary failure|network is unreachable|no such host|bad gateway|service unavailable|"
            r"\b(?:502|503|504)\b",
            info,
        ):
            raise Stop("容器上傳失敗。已保留原有資源。可用選項 11 改由 Google Cloud Build 接續。")
        if attempt < 2:
            print("暫時連唔到容器倉庫，稍後會重試同一個映像，唔會重新建置。", flush=True)
            time.sleep((3, 10)[attempt])
    raise Stop("容器倉庫連線仍然失敗。請揀 11，改由 Google Cloud Build 接續。唔使刪除任何資料。")


def git(*args):
    result = subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True, text=True)
    check(result.returncode == 0, "請用安裝指引重新下載公開版本，再揀 11。")
    return result.stdout.strip()


def fingerprint():
    """Fingerprint of everything that goes into the container. The service reports the one it
    was built with, so an upgrade is needed when they differ and complete when they agree."""
    kept = [line[1:] for line in (SERVER / ".dockerignore").read_text(encoding="utf-8").split()]
    files = ["server/" + name for name in kept if name and not name.endswith(("*", "/"))]
    listed = git("ls-tree", "-r", "HEAD", "--", *files)
    check(len(listed.splitlines()) == len(files), "服務檔案唔齊。請用安裝指引重新下載公開版本。")
    return hashlib.sha256(listed.encode()).hexdigest()[:12]


def public_revision():
    """The alternate path only builds an exact commit from the game's public main branch."""
    revision = git("rev-parse", "--verify", "HEAD^{commit}")
    check(
        re.fullmatch(r"[0-9a-f]{40}", revision)
        and git("rev-parse", "--verify", "refs/remotes/origin/main") == revision
        and git("config", "--get", "remote.origin.url").removesuffix(".git") == SOURCE.removesuffix(".git")
        and not git("status", "--porcelain", "--", "server", "scripts/hiyori_cloud.py"),
        "只可以用未改動過嘅日語遊戲 GitHub 版本。請跟手機指引重新下載，再揀 11。",
    )
    # An old copy that was left lying around must not replace a newer service.
    check(
        git("ls-remote", "origin", "refs/heads/main").split("\t")[0] == revision,
        "GitHub 已經有更新嘅版本。請重貼成條指令，佢會自動下載最新版。",
    )
    return revision


def check(test, message):
    if not test:
        raise Stop(message)


# Runs inside the exact new container with networking disabled, before it may be published.
PROGRESS_CHECK = """
import os
from coach.api import create_app
from coach.contracts import Problem
from coach.ledger import Ledger, MemoryStore
from coach.members import Join, Members
from coach.progress import Save
from coach.settings import Limits, Settings
create_app(Settings.from_env())
members = Members(Ledger(MemoryStore(), Limits()))
invite = os.urandom(12).hex()
members.invite(invite)
token = members.join(Join(name="Check", password=os.urandom(16).hex(), invite=invite))["token"]
card = {"rank": 0, "due": "2026-12-20"}
old = dict(days={}, xp=4, level="N4", done=[], saved=[], memory={"55-0":card}, rewards=[], rounds=0)
new = dict(old, skillMemory={"55-0":{"listen":card, "speak":card}})
for n, profile in enumerate([old, new]):
    members.save(token, Save(revision=n, progress=profile))
    assert members.read(token) == dict(revision=n+1, progress=profile)
try:
    members.save(token, Save(revision=2, progress=old))
except Problem as e:
    assert (e.status, e.code) == (409, "progress_changed")
else:
    raise RuntimeError("Dropped skills were accepted")
assert members.read(token) == dict(revision=2, progress=new)
# Beginner lessons, kana and AI practice days.
latest = dict(new, level="N5", done=[79], kana={"h-a": 2}, ai={"talk": {"day": "2026-12-22", "count": 1}})
latest["skillMemory"]["79-0"] = {"match": card, "blank": card}
members.save(token, Save(revision=2, progress=latest))
assert members.read(token) == dict(revision=3, progress=latest)
"""


def build_plan(image, marker, made_of):
    """The Cloud Build identity can publish one repository and write build logs only."""
    return {
        "steps": [
            {
                "id": "check-context",
                "name": DOCKER_BUILDER,
                "entrypoint": "sh",
                "args": ["-ec", "test -s Dockerfile && test -s requirements.txt && test -s coach/api.py"],
            },
            {"id": "get-python", "name": DOCKER_BUILDER, "args": ["pull", "python:3.12-slim"]},
            {
                "id": "build-service",
                "name": DOCKER_BUILDER,
                "args": ["build", "--build-arg", "BUILD=" + made_of, "--tag", image, "."],
            },
            {
                "id": "test-service",
                "name": DOCKER_BUILDER,
                "args": [
                    "run",
                    "--rm",
                    "--network=none",
                    "--entrypoint=python",
                    image,
                    "-c",
                    PROGRESS_CHECK,
                ],
            },
        ],
        "images": [image],
        "tags": [marker],
        "options": {"logging": "CLOUD_LOGGING_ONLY"},
        "timeout": "900s",
    }


def build_diagnosis(job, messages=()):
    """Return allowlisted observations only. Never echo a log line or a status detail."""
    state = job.get("status")
    if state in PENDING:
        return "建置仲進行緊。請保留原本畫面，唔好再開另一個建置。"
    if state == "SUCCESS":
        return "建置成功。揀 4 檢查服務。如果未部署，請用同一版本揀 11 接續。"
    failure = job.get("failureInfo") or {}
    reason = failure.get("type", "")
    steps = job.get("steps") or []
    failed = next(
        (
            s
            for s in steps
            if s.get("status") in FINISHED - {"SUCCESS", "CANCELLED"}
            or (type(s.get("exitCode")) is int and s["exitCode"] != 0)
        ),
        {},
    )
    timing = job.get("timing") or {}
    if reason == "FETCH_SOURCE_FAILED":
        phase = "讀取 GitHub 原始碼失敗"
    elif reason == "PUSH_NOT_AUTHORIZED":
        phase = "上傳映像時被拒。請核對建置帳戶喺日語容器倉庫嘅寫入權限"
    elif reason == "PUSH_IMAGE_NOT_FOUND":
        phase = "上傳時搵唔到指定映像"
    elif reason == "PUSH_FAILED":
        phase = "上傳到 Artifact Registry 未完成"
    elif reason == "LOGGING_FAILURE":
        phase = "Google 寫入建置日誌失敗"
    elif failed:
        phase = BUILD_PHASE.get(failed.get("id"), "執行建置步驟") + "未完成"
        code = failed.get("exitCode")
        if type(code) is int and 0 <= code <= 255:
            phase += f"（退出碼 {code}）"
    elif "PUSH" in timing:
        phase = "最後記錄嘅階段係上傳到 Artifact Registry"
    elif reason == "USER_BUILD_STEP" or "BUILD" in timing:
        phase = "已進入建置階段，未能確認完成"
    elif "FETCHSOURCE" in timing:
        phase = "最後記錄嘅階段係讀取 GitHub 原始碼"
    else:
        phase = "未有詳細步驟記錄"
    hints = {
        "TIMEOUT": "建置超時。",
        "EXPIRED": "等候過久，建置已過期。",
        "INTERNAL_ERROR": "Google 回報內部錯誤。",
        "CANCELLED": "建置已取消。",
    }
    text = "\n".join(str(v)[:4096] for v in [failure.get("detail"), job.get("statusDetail"), *messages])
    for pattern, safe in (
        (r"requires buildkit|buildx component|unknown flag: mount", "請核對 Docker 建置工具兼容性。"),
        (r"toomanyrequests|pull rate limit|too many requests|429 Too Many", "下載次數受限，請先等限額恢復。"),
        (r"no space left on device", "建置環境磁碟空間不足。"),
        (r"certificate[_ ]verify[_ ]failed|x509:", "連線憑證未能核實。"),
        (
            r"permission.denied|unauthori[sz]ed|forbidden|access denied|denied:|unauthenticated",
            "記錄顯示身份或權限問題，請先核對建置帳戶。",
        ),
        (
            r"could not resolve host|connection refused|connection reset|i/o timeout|timed out|network is unreachable|"
            r"temporary failure in name resolution|failed to establish a new connection|no such host|unexpected eof",
            "記錄顯示網絡連線失敗。",
        ),
        # pip can report "No matching distribution" after exhausting network retries.
        (
            r"no matching distribution|could not find a version|resolutionimpossible",
            "Python 套件版本未能配對。",
        ),
        (
            r"no such file or directory|failed to read dockerfile|unable to prepare context",
            "未能讀取建置檔案。",
        ),
        (r"failed to fetch|couldn't find remote ref|not our ref", "未能下載指定版本。"),
    ):
        if re.search(pattern, text, re.I):
            return phase + "。" + safe
    return phase + "。" + hints.get(state, "")


def menu_input(prompt):
    # Japanese iPhone keyboards can produce full-width digits or Y.
    return unicodedata.normalize("NFKC", input(prompt)).strip().lower()


def confirm(what):
    check(menu_input(what + "  輸入 y 確認，其他鍵退出 > ") == "y", "已停止，冇繼續執行。")


def private_directory(path):
    path.mkdir(parents=True, exist_ok=True, mode=0o700)
    check(
        not path.is_symlink() and path.stat().st_uid == os.getuid() and not (path.stat().st_mode & 0o077),
        "管理員目錄需要只限你本人讀寫。",
    )
    return path.resolve()


def team_labels(raw):
    # A group link binds each invitation to the corresponding login name.
    labels = raw.lower().split(",")
    check(
        2 <= len(labels) <= 30
        and len(set(labels)) == len(labels)
        and all(re.fullmatch(r"[a-z0-9][a-z0-9_-]{1,23}", label) for label in labels),
        "名單要有 2 至 30 個唔重複嘅英文代號，用半形逗號分隔。唔好輸入密鑰或邀請碼。",
    )
    return labels


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def health(url, mode, attempts=12):
    """Unauthenticated, synthetic checks. No model, learner account or paid reservation."""
    check(
        mode in ("members", "live") and re.fullmatch(SERVICE_URL, url),
        "Google 未回傳預期嘅 Cloud Run 網址，請核對服務。",
    )
    opener = build_opener(NoRedirect())

    def request(path, method="GET", **headers):
        req = Request(url + path, method=method, headers=headers)
        try:
            result = opener.open(req, timeout=15)
        except HTTPError as err:
            result = err
        with result:
            return result.status, result.headers, result.read(1024)

    stage = "Cloud Run"
    for iteration in range(attempts):
        try:
            stage = "Cloud Run"
            # The Cloud Run frontend can answer /healthz itself with a 404.
            # Test the same guarded route used by the game. The serving
            # revision and expected mode are checked in service() via gcloud.
            code, headers, body = request("/v1/progress", Origin=UI)
            if (
                code != 401
                or headers.get("Access-Control-Allow-Origin") != UI
                or json.loads(body) != {"code": "session_expired"}
            ):
                raise ValueError
            stage = "GitHub Pages 來源驗證"
            code, headers, _ = request(
                "/v1/progress",
                "OPTIONS",
                Origin=UI,
                **{
                    "Access-Control-Request-Method": "PUT",
                    "Access-Control-Request-Headers": "authorization,content-type",
                },
            )
            if (
                code != 200
                or headers.get("Access-Control-Allow-Origin") != UI
                or not {"GET", "POST", "PUT"}.issubset(
                    item.strip() for item in headers.get("Access-Control-Allow-Methods", "").split(",")
                )
                or not {"authorization", "content-type"}.issubset(
                    item.strip().lower()
                    for item in headers.get("Access-Control-Allow-Headers", "").split(",")
                )
            ):
                raise ValueError
            code, headers, body = request("/v1/progress", Origin="https://untrusted.invalid")
            if (
                code != 403
                or headers.get("Access-Control-Allow-Origin")
                or json.loads(body) != {"code": "origin_denied"}
            ):
                raise ValueError
            stage = "Firestore 存取權限"
            # A random synthetic session must be looked up, then rejected by the application.
            code, headers, body = request(
                "/v1/progress", Origin=UI, Authorization="Bearer " + secrets.token_urlsafe(32)
            )
            if (
                code != 401
                or headers.get("Access-Control-Allow-Origin") != UI
                or json.loads(body) != {"code": "session_expired"}
            ):
                raise ValueError
            return
        except (URLError, TimeoutError, OSError, ValueError, AttributeError):
            if iteration + 1 < attempts:
                time.sleep(min(15, 2**iteration))
    raise Stop(stage + " 檢查未通過。IAM 授權可能仲生效緊，稍後用選項 4 再查。")


def policy(url):
    return progress_policy(url)[0]


def progress_policy(url):
    """Read the service's quota policy and live database switch without a paid call."""
    check(re.fullmatch(SERVICE_URL, url), "請核對 Cloud Run 網址。")
    request = Request(url + "/v1/capabilities", headers={"Origin": UI})
    for attempt in range(3):
        try:
            with build_opener(NoRedirect()).open(request, timeout=12) as response:
                value = json.loads(response.read(512)).get("corrections")
                if (
                    response.status == 200
                    and response.headers.get("Access-Control-Allow-Origin") == UI
                    and value in ("disabled", "limited", "unlimited")
                ):
                    return value, (
                        response.headers.get("X-Hiyori-Progress") == RECORD
                        and response.headers.get("X-Hiyori-Build") == fingerprint()
                        and "x-hiyori-progress"
                        in re.split(
                            r"[,\s]+", response.headers.get("Access-Control-Expose-Headers", "").lower()
                        )
                    )
        except HTTPError as err:
            # The first account services had no such route. They are simply old.
            if err.code == 404:
                return "unknown", False
        except (OSError, ValueError, AttributeError):
            pass
        if attempt < 2:
            time.sleep(2**attempt)
    raise Stop("暫時核對唔到批改開關，請用新版管理選單揀 4 再查。")


def verify_group(url, group_id):
    """The identifier can check activation, but cannot redeem a seat."""
    check(re.fullmatch(r"https://hiyori-coach-[a-z0-9.-]+\.run\.app", url), "請核對 Cloud Run 網址。")
    request = Request(
        url + "/v1/groups/status",
        data=json.dumps({"group_id": group_id}).encode(),
        headers={"Origin": UI, "Content-Type": "application/json"},
    )
    for attempt in range(3):
        try:
            with build_opener(NoRedirect()).open(request, timeout=12) as response:
                if response.status == 200 and response.headers.get("Access-Control-Allow-Origin") == UI:
                    state = json.loads(response.read(512)).get("state")
                    check(state != "expired", "原有呢批邀請已到期。已註冊嘅同事可以照常登入。")
                    if state == "ready":
                        return
        except (OSError, ValueError, AttributeError):
            pass
        if attempt < 2:
            time.sleep(2**attempt)
    raise Stop("暫時確認唔到群組連結。重貼同一條指令可以再查，唔會重開名額。")


class Cloud:
    def __init__(self, project, region=REGION):
        check(
            re.fullmatch(r"[a-z][a-z0-9-]{4,28}[a-z0-9]", project), "請用 Project ID，唔好用數字編號或網址。"
        )
        check(re.fullmatch(r"[a-z]+-[a-z]+[0-9]", region), "請核對地區代號。")
        self.project = project
        self.region = region
        self.actor = f"{ACTOR}@{project}.iam.gserviceaccount.com"
        self.builder = f"{BUILDER}@{project}.iam.gserviceaccount.com"
        self.deployer = f"{DEPLOYER}@{project}.iam.gserviceaccount.com"
        self.unattended = False  # Started by GitHub: nobody can answer a question.
        self.explain = False  # Show the cleaned error of Google as well.
        self.build_page = "https://console.cloud.google.com/cloud-build/builds?project=" + project
        self.principal = "--member=serviceAccount:" + self.actor
        self.location = "--region=" + region
        self.repo = region + "-docker.pkg.dev"
        self.repository = f"{self.repo}/{project}/{REPO}/coach"
        self.role = f"projects/{project}/roles/{ROLE}"
        self.condition = (
            f"expression=resource.name=='projects/{project}/databases/{NAME}',title=HiyoriLearningOnly"
        )
        self.home = Path.home() / ".hiyori" / project
        self.billing_url = "https://console.cloud.google.com/billing/linkedaccount?project=" + project
        self.secret_url = f"https://console.cloud.google.com/security/secret-manager/secret/{SECRET}/versions?project={project}"

    def g(self, *args, optional=False):
        # Bind every invocation, including Artifact Registry and IAM, to a single project.
        command = [
            "gcloud",
            *args,
            "--project=" + self.project,
            "--quiet",
            "--format=json",
            "--verbosity=error",
        ]
        result = subprocess.run(command, capture_output=True, text=True)
        if result.returncode:
            err = result.stderr
            if optional and re.search(
                r"NOT_FOUND|not found|does not exist|Cannot find service|could not be found", err, re.I
            ):
                return None
            # Only show constant command words. The CLI error itself can include
            # an email address, sensitive configuration or credential details.
            job = " ".join(args[:2])
            if args[1] in (
                "projects",
                "repositories",
                "roles",
                "service-accounts",
                "fields",
                "databases",
                "versions",
                "services",
            ):
                job = " ".join(args[:3])
            if "active account" in err or "reauthenticat" in err.lower() or "UNAUTHENTICATED" in err:
                raise Stop("請喺 Google Cloud Shell 登入同授權 gcloud，然後再試。")
            if "SERVICE_DISABLED" in err or "has not been used in project" in err:
                name = re.search(r"\b([a-z][a-z0-9-]+\.googleapis\.com)\b", err)
                allowed = {"cloudbilling", "serviceusage", "cloudbuild", "logging", *API}
                if name and name[1].split(".")[0] in allowed:
                    link = f"https://console.cloud.google.com/apis/library/{name[1]}?project={self.project}"
                    raise Stop(
                        f"{job} 需要先啟用 {name[1]}。核對項目同費用後撳「有効にする」，再重試。\n{link}"
                    )
                raise Stop(f"{job} 需要啟用相關服務。請核對 Google Cloud 項目嘅 API 設定後重試。")
            if "add-iam-policy-binding" in args and re.search(
                r"(?:service account|identity pool).*?(?:does not exist|not found)|unknown service account",
                err,
                re.I | re.S,
            ):
                raise IdentityPending("新身份嘅授權仍未生效，請等幾分鐘，再行一次同一個步驟。")
            if "BILLING" in err or "billing account" in err.lower():
                raise Stop("請檢查項目嘅帳單連結，完成後再試。\n" + self.billing_url)
            if "PERMISSION_DENIED" in err or "permission" in err.lower():
                note = "\n" + cleaned(err) if self.explain else ""
                raise Stop(f"Google 拒絕 {job}。請核對專案同登入身份，或搵項目管理員協助。" + note)
            if "already exists" in err.lower() or "ALREADY_EXISTS" in err:
                raise Stop(f"{job} 遇到同名資源，請用選項 4 核對再試。")
            hint = next(
                (
                    term
                    for term in (
                        "NOT_FOUND",
                        "INVALID_ARGUMENT",
                        "FAILED_PRECONDITION",
                        "RESOURCE_EXHAUSTED",
                        "UNAVAILABLE",
                        "UNAUTHENTICATED",
                    )
                    if term in err
                ),
                "",
            )
            note = "\n" + cleaned(err) if self.explain else ""
            raise (NotThere if hint == "NOT_FOUND" else Stop)(
                f"{job} 未完成 {hint}。請核對項目 ID、地區、服務配額同權限。" + note
            )
        return json.loads(result.stdout) if result.stdout.strip() else {}

    def verify(self, billing=False):
        check(shutil.which("gcloud"), "請喺已登入嘅 Google Cloud Shell 執行。")
        data = self.g("projects", "describe", self.project)
        check(
            data.get("projectId") == self.project and data.get("lifecycleState") == "ACTIVE",
            "項目 ID 或狀態唔符合，未建立資源。",
        )
        print("已核對項目", self.project, "  地區", REGION_NAMES.get(self.region, ""), self.region)
        if billing:
            check(
                self.g("billing", "projects", "describe", self.project).get("billingEnabled") is True,
                "請先喺 Google Cloud 連結帳單帳戶。\n" + self.billing_url,
            )
            print("帳單已連結。")
        return data

    def service(self, *, stage=None):
        row = self.g("run", "services", "describe", NAME, self.location, optional=True)
        if row is None:
            return None
        spec = row.get("spec", {}).get("template", {}).get("spec", {})
        containers = spec.get("containers", [])
        check(
            row.get("metadata", {}).get("labels", {}).get("hiyori") == "learning"
            and spec.get("serviceAccountName") == self.actor
            and len(containers) == 1
            and re.fullmatch(
                re.escape(self.repository) + r"(?::[a-zA-Z0-9._-]+|@sha256:[0-9a-f]{64})",
                containers[0].get("image", ""),
            ),
            "同名服務嘅標籤、容器或身份唔符合。為免改到其他服務，已停止。",
        )
        variables = containers[0].get("env", [])
        env = {item["name"]: item.get("value") for item in variables}
        secret = next(
            (
                item.get("valueFrom", {}).get("secretKeyRef", {})
                for item in variables
                if item["name"] == "OPENAI_API_KEY"
            ),
            {},
        )
        check(
            env.get("COACH_PROJECT") == self.project
            and env.get("COACH_DATABASE") == NAME
            and env.get("COACH_ORIGIN") == UI
            and env.get("COACH_MODE") in ("live", "members"),
            "現有服務嘅資料庫或來源唔符合，已停止。",
        )
        status = row.get("status") or {}
        ready = next((c for c in status.get("conditions", []) if c.get("type") == "Ready"), {})
        revision = status.get("latestReadyRevisionName")
        traffic = [t for t in status.get("traffic", []) if t.get("percent") not in (None, 0, "0")]
        candidate = {}
        # An update that was interrupted, or tried and not accepted.
        waiting = [t for t in status.get("traffic", []) if re.fullmatch(STAGED, t.get("tag") or "")]
        pinned = len(traffic) == 1 and traffic[0].get("revisionName") not in (None, revision)
        if pinned and (stage or waiting):
            tagged = waiting[0] if len(waiting) == 1 else {}
            url = tagged.get("url", "")
            check(
                re.fullmatch(SERVICE_URL, url)
                and url.startswith("https://" + tagged["tag"] + "---")
                and tagged.get("revisionName") == revision
                and tagged.get("percent") in (None, 0, "0")
                and re.fullmatch(r"hiyori-coach-[a-z0-9-]+", traffic[0].get("revisionName", "")),
                "另一個版本仲未完成部署，原有流量保持不變。請核對 Cloud Run。",
            )
            check(stage, "上次更新未完成，同事照用緊舊版。請重貼更新指令，會接住做或者還原。")
            candidate = {"serving": traffic[0]["revisionName"]}
            # One staged by another commit cannot be continued. It has to go first.
            candidate |= {"preview": url} if tagged["tag"] == stage else {"stale": tagged["tag"]}
        check(
            ready.get("status") == "True"
            and revision
            and revision == status.get("latestCreatedRevisionName")
            and len(traffic) == 1
            and str(traffic[0].get("percent")) == "100"
            and (
                bool(candidate)
                or traffic[0].get("revisionName") == revision
                or (traffic[0].get("latestRevision") is True and not traffic[0].get("revisionName"))
            ),
            "Cloud Run 最新版本未就緒或未接收全部流量。請先睇服務狀態，稍後揀 4 再查。\n"
            + f"https://console.cloud.google.com/run?project={self.project}",
        )
        return {
            "mode": env["COACH_MODE"],
            "url": status.get("url", ""),
            "image": containers[0]["image"],
            "model": env.get("OPENAI_MODEL"),
            "unlimited": env.get("COACH_QUOTA") == "unlimited",
            "groups": env.get("COACH_GROUP_LINKS") == "1",
            "optional": {
                key: env[key]
                for key in OPTIONAL
                if re.fullmatch(r"[A-Za-z0-9._:/-]{1,128}", env.get(key) or "")
            },
            "version": str(secret.get("key", "")) if secret.get("name") == SECRET else "",
            "revision": revision,
            **candidate,
        }

    def status(self):
        state = self.service()
        check(state, f"{self.region} 未搵到日語服務。先核對安裝地區，未安裝就揀選項 1。")
        health(state["url"], state["mode"])
        print("已通過 Cloud Run、網頁來源同 Firestore 認證檢查。")
        print("部署模式", state["mode"], "  未執行任何付費模型測試。")
        # A service from before this release keeps its settings, but has no AI studio.
        state["current"] = progress_policy(state["url"])[1]
        if state["mode"] == "live" and state["unlimited"]:
            state["policy"] = policy(state["url"])
            print(
                "AI 批改",
                {"unlimited": "已啟用，遊戲唔限次數", "limited": "仍有限額", "disabled": "已暫停"}.get(
                    state["policy"], "舊版服務，未能查詢"
                ),
            )
        print("公開服務網址")
        print(state["url"])
        return state

    def provision(self):
        print("1 / 4　啟用需要嘅 Google Cloud 服務。")
        self.g("services", "enable", *(name + ".googleapis.com" for name in API))
        current = self.service()
        if current:
            print("已經裝好服務，保留而家嘅設定同所有進度。")
            self.status()
            return False

        repo = self.g(
            "artifacts", "repositories", "describe", REPO, "--location=" + self.region, optional=True
        )
        svc = self.g("iam", "service-accounts", "describe", self.actor, optional=True)
        db = next(
            (x for x in self.g("firestore", "databases", "list") if x["name"].endswith("/databases/" + NAME)),
            None,
        )
        secret = self.g("secrets", "describe", SECRET, optional=True)
        role = self.g("iam", "roles", "describe", ROLE, optional=True)
        if repo:
            check(
                repo.get("format") == "DOCKER" and repo.get("labels", {}).get("hiyori") == "learning",
                "發現同名容器倉庫，未改動。",
            )
        if svc:
            check(
                svc.get("email") == self.actor
                and svc.get("displayName") == SERVICE_TITLE
                and not svc.get("disabled"),
                "同名服務帳戶未能確認或已停用，未改動。",
            )
        if db:
            check(
                repo and svc and db.get("type") == "FIRESTORE_NATIVE" and db.get("locationId") == self.region,
                "發現未能核實嘅同名資料庫。請核對地區或使用新項目。",
            )
        if secret:
            check(secret.get("labels", {}).get("hiyori") == "learning", "同名密鑰未能確認，未改動。")
        if role:
            check(
                not role.get("deleted") and set(role.get("includedPermissions", [])) == PERMISSIONS,
                "同名 IAM 角色嘅權限唔符合，未改動。",
            )

        print("2 / 4　建立獨立資料庫同服務身份，限制可存取範圍。")
        if not repo:
            self.g(
                "artifacts",
                "repositories",
                "create",
                REPO,
                "--location=" + self.region,
                "--repository-format=docker",
                "--labels=" + LABEL,
            )
        if not svc:
            self.g("iam", "service-accounts", "create", ACTOR, "--display-name=" + SERVICE_TITLE)
        if not db:
            self.g(
                "firestore",
                "databases",
                "create",
                "--database=" + NAME,
                "--location=" + self.region,
                "--type=firestore-native",
                "--delete-protection",
            )
        if not role:
            self.g(
                "iam",
                "roles",
                "create",
                ROLE,
                "--title=" + SERVICE_TITLE,
                "--permissions=" + ",".join(sorted(PERMISSIONS)),
                "--stage=GA",
            )
        self.g(
            "projects",
            "add-iam-policy-binding",
            self.project,
            self.principal,
            "--role=" + self.role,
            "--condition=" + self.condition,
        )
        rules = self.g("firestore", "fields", "ttls", "list", "--database=" + NAME)
        for group in ("invitations", "sessions", "limits", "requests"):
            match = "/collectionGroups/" + group + "/fields/"
            existing = next((r for r in rules if match in r.get("name", "")), None)
            if (
                existing
                and existing["name"].endswith("/expires_at")
                and existing.get("ttlConfig", {}).get("state") in {"ACTIVE", "CREATING"}
            ):
                continue
            check(not existing or existing["name"].endswith("/expires_at"), "已有另一個清理欄位，未改動。")
            self.g(
                "firestore",
                "fields",
                "ttls",
                "update",
                "expires_at",
                "--database=" + NAME,
                "--collection-group=" + group,
                "--enable-ttl",
                "--async",
            )
        if not secret:
            self.g(
                "secrets",
                "create",
                SECRET,
                "--replication-policy=user-managed",
                "--locations=" + self.region,
                "--labels=" + LABEL,
            )
        return True

    def build(self):
        print("3 / 4　只上傳學習服務嘅容器。準備過程可能需要幾分鐘。")
        tag = secrets.token_hex(8)
        image = self.repository + ":" + tag
        made_of = ["--build-arg", "BUILD=" + fingerprint()]
        subprocess.run(
            ["docker", "build", "--platform=linux/amd64", *made_of, "--tag", image, str(SERVER)], check=True
        )
        with tempfile.TemporaryDirectory() as config:
            # Credential helper only. No login file or OAuth token in Git or the Docker context.
            check(
                shutil.which("docker-credential-gcloud"), "Google Docker 登入工具未就緒，請改用 Cloud Shell。"
            )
            Path(config, "config.json").write_text(json.dumps({"credHelpers": {self.repo: "gcloud"}}))
            push_image(["docker", "--config", config, "push", image])
        return image

    def prepare_builder(self):
        row = self.g("iam", "service-accounts", "describe", self.builder, optional=True)
        if row is None:
            self.g("iam", "service-accounts", "create", BUILDER, "--display-name=" + BUILD_TITLE)
        else:
            check(
                row.get("email") == self.builder
                and row.get("displayName") == BUILD_TITLE
                and not row.get("disabled"),
                "同名建置帳戶未能核實，未更改權限。",
            )
        for attempt in range(4):
            try:
                self.g(
                    "artifacts",
                    "repositories",
                    "add-iam-policy-binding",
                    REPO,
                    "--location=" + self.region,
                    "--member=serviceAccount:" + self.builder,
                    "--role=roles/artifactregistry.writer",
                    "--condition=None",
                )
                self.g(
                    "projects",
                    "add-iam-policy-binding",
                    self.project,
                    "--member=serviceAccount:" + self.builder,
                    "--role=roles/logging.logWriter",
                    "--condition=None",
                )
                return
            except IdentityPending:
                if attempt == 3:
                    raise
                time.sleep(5 * (attempt + 1))

    def build_matches(self, job):
        source = (job.get("source") or {}).get("gitSource") or {}
        rev = source.get("revision") or ""
        return bool(
            re.fullmatch(r"[a-z0-9-]{5,100}", job.get("id") or "")
            and re.fullmatch(r"[0-9a-f]{40}", rev)
            and "hiyori-coach-" + rev in (job.get("tags") or [])
            and source.get("url") == SOURCE
            and source.get("dir") == "server"
            and (job.get("serviceAccount") or "").split("/serviceAccounts/")[-1] == self.builder
        )

    def build_report(self, job):
        check(self.build_matches(job), "未能核對日語建置身份同來源，請先檢查建置記錄。\n" + self.build_page)
        build_id = job["id"]
        state = job.get("status")
        check(state in PENDING | FINISHED, "未能核對 Google 建置狀態。\n" + self.build_page)
        rev = job["source"]["gitSource"]["revision"]
        url = (
            "https://console.cloud.google.com/cloud-build/builds;region="
            + self.region
            + "/"
            + build_id
            + "?project="
            + self.project
        )
        messages = []
        note = ""
        if state in FINISHED - {"SUCCESS"}:
            mode = (job.get("options") or {}).get("logging")
            if mode == "NONE":
                note = "舊版冇保存詳細日誌，依家只可以核對 Google 留低嘅狀態。"
            elif mode == "CLOUD_LOGGING_ONLY":
                try:
                    entries = self.g(
                        "logging",
                        "read",
                        f'resource.type="build" AND resource.labels.build_id="{build_id}"',
                        "--limit=100",
                        "--freshness=30d",
                        "--order=desc",
                    )
                    messages = [item["textPayload"] for item in entries if item.get("textPayload")]
                    if not messages:
                        note = "暫時未有日誌。稍後可以用選項 12 再查。"
                except Stop:
                    note = "未能讀取建置日誌。請喺 Google 建置記錄檢查。"
        return "\n".join(
            line
            for line in (
                f"日語建置 {rev[:10]}　{state}",
                build_diagnosis(job, messages),
                note,
                url,
            )
            if line
        )

    def recent_builds(self):
        jobs = self.g("builds", "list", self.location, "--sort-by=~createTime", "--limit=30")
        return [b for b in jobs if self.build_matches(b)]

    def diagnose(self):
        print("只查閱最近嘅日語建置，唔會安裝或重送。", flush=True)
        jobs = self.recent_builds()
        check(jobs, "最近 30 項記錄入面未搵到日語建置。請核對地區。\n" + self.build_page)
        print(self.build_report(jobs[0]))

    def cloud_build(self, revision, *, upgrade=False, existing_access=False):
        """No local Docker push, source bucket, API key or learner data. Resume an interrupted build."""
        print(
            "更新日語服務" if upgrade else "3 / 4",
            "由 Google Cloud Build 建置同上傳。請保留呢個畫面。",
            flush=True,
        )
        if not existing_access:
            self.g("services", "enable", "cloudbuild.googleapis.com", "logging.googleapis.com")
        marker = "hiyori-coach-" + revision
        image = self.repository + ":build-" + revision
        identity = f"projects/{self.project}/serviceAccounts/{self.builder}"
        # Submission uses Cloud Build's native gitSource support. It never sends the
        # operator's working directory, Google credentials, local changes or .secret files.
        builds = self.g("builds", "list", self.location, "--filter=tags=" + marker, "--limit=10")
        active = next(
            (b for b in builds if marker in b.get("tags", []) and b.get("status") in PENDING | {"SUCCESS"}),
            None,
        )
        if active:
            print("發現同一版本嘅建置記錄，繼續檢查，唔會再提交。", flush=True)
            build_id = active.get("id", "")
        else:
            ongoing = next((b for b in self.recent_builds() if b.get("status") in PENDING), None)
            if ongoing:
                raise Stop("另一個日語版本仲建置緊，冇再提交。\n" + self.build_report(ongoing))
            previous = next(
                (b for b in builds if marker in (b.get("tags") or []) and self.build_matches(b)), None
            )
            if previous:
                print(self.build_report(previous))
                if not self.unattended:  # Somebody asked GitHub to run it again.
                    confirm("同一版本上次未成功。再建置可能收費，確定已處理問題並重試一次？")
            if not existing_access:
                self.prepare_builder()
            plan = build_plan(image, marker, fingerprint())
            with tempfile.TemporaryDirectory() as folder:
                config = Path(folder, "build.json")
                config.write_text(json.dumps(plan), encoding="utf-8")
                result = self.g(
                    "builds",
                    "submit",
                    SOURCE,
                    self.location,
                    "--git-source-revision=" + revision,
                    "--git-source-dir=server",
                    "--config=" + str(config),
                    "--service-account=" + identity,
                    "--async",
                    "--suppress-logs",
                )
            build_id = result.get("id", "")
        check(
            re.fullmatch(r"[a-z0-9-]{5,100}", build_id),
            "未能核對建置編號。請先睇建置記錄。\n" + self.build_page,
        )
        resume = "重新執行同一條啟用指令或喺新版選單揀 2" if upgrade else "用相同地區再揀 11"
        if existing_access:
            resume = "重新執行同一條更新指令"
        print("建置編號", build_id, "　中途斷線可" + resume + "。", flush=True)
        print(self.build_page, flush=True)
        for attempt in range(100):
            job = self.g("builds", "describe", build_id, self.location)
            state = job.get("status")
            if state == "SUCCESS":
                images = job.get("results", {}).get("images", [])
                check(
                    job.get("id") == build_id
                    and self.build_matches(job)
                    and marker in job.get("tags", [])
                    and job["source"]["gitSource"]["revision"] == revision
                    and len(images) == 1
                    and images[0].get("name") == image
                    and re.fullmatch(r"sha256:[a-f0-9]{64}", images[0].get("digest", "")),
                    "建置來源、身份或映像未能核實，未部署。\n" + self.build_page,
                )
                return self.repository + "@" + images[0]["digest"]
            if state not in PENDING:
                raise Stop("未部署，冇重送。揀 12 可以再查。\n" + self.build_report(job))
            if attempt % 3 == 0:
                print(
                    "Google 正在建置容器，唔使再輸入指令。"
                    if state == "WORKING"
                    else "等候 Google 開始建置。",
                    flush=True,
                )
            time.sleep(10)
        raise Stop("建置仍然進行緊。可稍後" + resume + "，唔使再揀 1。\n" + self.build_page)

    def upgrade(self, viewer=None):
        self.upgrade_progress()
        if viewer:
            self.appoint(viewer)

    def appoint(self, name):
        """Let one game account see what everyone spends. Amounts only, never content."""
        outcome = self.operator("viewer", "--name", name, answers=(0, 5))
        check(
            outcome == 0,
            f"未搵到「{name}」呢個遊戲帳戶，或者佢而家登入唔到（停用咗，或者派咗重設碼未用）。\n"
            "邊個可以睇全隊使費冇改動，其他嘢亦冇受影響。請核對遊戲登入名，改返個名再試一次。",
        )
        print(f"已設定「{name}」可以睇全隊 AI 使費。重新登入遊戲，撳自己個頭像就見到入口。")

    def upgrade_progress(self, revision=None):
        """Image-only upgrade. No user registration, secret rotation, billing switch or IAM edits."""
        self.verify(billing=not self.unattended)
        revision = revision or public_revision()
        tag = "skills-" + revision[:12]
        state = self.service(stage=tag)
        check(state, "未搵到原有帳戶服務。請確認項目同地區。")
        if "stale" in state:
            print("上次有個更新未完成，先還原到而家用緊嘅版本。", flush=True)
            self.put_back(state["serving"], state["stale"])
            state = self.service(stage=tag)
        url, mode = state["url"], state["mode"]
        health(url, mode)
        previous_policy, ready = progress_policy(url)
        if ready and "preview" not in state:
            print("新版學習服務已上線，毋須重複建置。", url)
            return
        check(
            not ready and (mode == "members" or (state["version"] and state["model"])),
            "服務狀態或原有 Secret 參照未能核實，未切換流量。",
        )
        print("1 / 4　原有帳戶服務正常。使用原有建置權限，Cloud Build 同日誌可能收費。", flush=True)
        image = self.cloud_build(revision, upgrade=True, existing_access=True)
        check(self.service(stage=tag) == state, "建置期間設定有變更，未覆蓋現有服務。")
        print("2 / 4　核對未接收正式流量嘅新版，保留原有密鑰、帳戶同批改設定。", flush=True)
        if "preview" not in state:
            self.g(
                "run",
                "services",
                "update",
                NAME,
                self.location,
                "--image=" + image,
                "--tag=" + tag,
                "--no-traffic",
            )
        staged = self.service(stage=tag)
        check(
            staged
            and staged.get("preview")
            and staged["image"] == image
            and staged["serving"] == state.get("serving", state["revision"])
            and all(
                staged[k] == state[k] for k in ("url", "mode", "model", "version", "unlimited", "groups")
            ),
            "新映像、服務或原有設定未能核實，未切換流量。",
        )
        health(staged["preview"], mode)
        check(
            progress_policy(staged["preview"]) == (previous_policy, True),
            "新版本嘅存檔支援或批改設定未通過檢查，原有流量保持不變。",
        )
        filename = "progress-" + staged["serving"] + "-" + secrets.token_hex(5) + ".secret"
        if self.unattended:
            # The copy proves that the new version can read every record. It disappears with
            # this machine and is never uploaded. link_github() has switched on real backups.
            print("3 / 4　核對新版讀得返全部學習進度。資料庫有每日備份同 7 日內嘅還原點。", flush=True)
            with tempfile.TemporaryDirectory() as folder:
                self.operator("snapshot-progress", "--out", str(Path(folder, filename)))
        else:
            print("3 / 4　只讀核對學習進度，備份去 Cloud Shell 私人目錄。", flush=True)
            folder = private_directory(private_directory(self.home) / "private")
            self.operator("snapshot-progress", "--out", str(folder / filename))
            print("已備份。請私人保管，唔好分享。", folder / filename, flush=True)
        if mode == "live" and previous_policy != "disabled":
            self.try_ai(staged, tag)
        check(
            progress_policy(url) == (previous_policy, False) and self.service(stage=tag) == staged,
            "驗證期間原有設定有變更，未切換流量。",
        )
        print("4 / 4　切換同驗證新版。舊版本", staged["serving"], flush=True)
        self.g(
            "run",
            "services",
            "update-traffic",
            NAME,
            self.location,
            "--to-latest",
            "--remove-tags=" + tag,
        )
        current = self.service()
        check(
            current == {k: v for k, v in staged.items() if k not in ("preview", "serving")},
            "未能確認新版本接收全部流量，請重跑同一指令核對。",
        )
        health(url, mode)
        check(
            progress_policy(url) == (previous_policy, True),
            "未能核對正式網址，請重跑同一指令。保留已更新嘅存檔。",
        )
        print("新版學習服務已上線。請重新開啟遊戲。", url)

    def soon(self, *args):
        """Something that was created a moment ago is not known everywhere at once."""
        for attempt in range(8):
            try:
                return self.g(*args)
            except (IdentityPending, NotThere):
                if attempt == 7:
                    raise
                time.sleep(15)

    def link_github(self):
        """Let one workflow on the public main branch run the upgrade. No key is created. The
        new identity can neither change permissions nor touch the backups."""
        self.explain = True
        number = str(self.verify(billing=True).get("projectNumber", ""))
        plan = ROOT / WORKFLOW
        text = plan.read_text(encoding="utf-8") if plan.is_file() else ""
        check(
            re.fullmatch(r"[0-9]{6,20}", number)
            and all(f'"{value}"' in text for value in (self.project, self.region, number)),
            f"GitHub 嘅更新流程同呢個項目唔夾（編號 {number}，地區 {self.region}），未作任何改動。"
            "請影相俾開發者睇。",
        )
        check(self.service(), "未搵到日語服務。請確認項目同地區。")
        print("駁通之後")
        print("· GitHub 嘅 main 分支一有新版後端，就會自動試用同更新，唔使再貼指令。每次試用約 0.1 美元。")
        print("· 即係話，可以改到呢個 GitHub 倉庫嘅人同程式（你本人，同你授權嘅 Claude）就可以更新後端，")
        print("  亦即係接觸到學習資料同 OpenAI 密鑰。請為 GitHub 同 Google 帳戶開啟兩步驗證。")
        print("· 唔會產生任何密鑰檔。隨時可以喺管理選單揀 15 停用。")
        print("· 同時開啟資料庫每日備份（保留 30 日）同 7 日內任何一分鐘嘅還原點，收費極少。")
        confirm("確認駁通？")
        print("1 / 4　啟用需要嘅 Google 服務。", flush=True)
        self.g("services", "enable", *(name + ".googleapis.com" for name in LINK_API))
        print("2 / 4　開啟資料庫備份。", flush=True)
        self.protect_data()
        print("3 / 4　設定只認得呢個 GitHub 流程嘅入口。", flush=True)
        self.open_door()
        print("4 / 4　建立只可以更新日語服務嘅身份，逐項授權。可能要等一兩分鐘。", flush=True)
        self.prepare_deployer(number)
        print("已駁通 GitHub。以後後端有新版會自動試用同更新，唔使再貼指令。項目編號", number)

    def protect_data(self):
        """Backups that no upgrade can change or delete."""
        database = "--database=" + NAME
        state = self.g("firestore", "databases", "describe", database)
        if (
            state.get("pointInTimeRecoveryEnablement") != "POINT_IN_TIME_RECOVERY_ENABLED"
            or state.get("deleteProtectionState") != "DELETE_PROTECTION_ENABLED"
        ):
            self.g("firestore", "databases", "update", database, "--enable-pitr", "--delete-protection")
        schedules = self.g("firestore", "backups", "schedules", "list", database)
        if not any("dailyRecurrence" in row for row in schedules):
            self.g(
                "firestore",
                "backups",
                "schedules",
                "create",
                database,
                "--recurrence=daily",
                "--retention=30d",
            )

    def entrance(self):
        """The pool, also a deleted one, or None. Asking for one that never existed could be
        answered with a refusal instead of "not found". A list is clear in every case."""
        rows = self.g("iam", "workload-identity-pools", "list", "--location=global", "--show-deleted")
        return next((row for row in rows if row.get("name", "").endswith("/" + POOL)), None)

    def open_door(self):
        """Which statement of GitHub is accepted. A deleted pool keeps its name for 30 days."""
        pools, where = ("iam", "workload-identity-pools"), "--location=global"
        inside = "--workload-identity-pool=" + POOL
        pool = self.entrance()
        if pool is None:
            self.g(*pools, "create", POOL, where, "--display-name=" + LINK_TITLE)
        else:
            check(pool.get("displayName") == LINK_TITLE, "發現同名嘅入口設定，未改動。請影相俾開發者睇。")
            if pool.get("state") == "DELETED":
                self.g(*pools, "undelete", POOL, where)
            if pool.get("disabled"):
                self.g(*pools, "update", POOL, where, "--no-disabled")
        providers = self.soon(*pools, "providers", "list", where, inside, "--show-deleted")
        known = {row.get("name", "").rsplit("/", 1)[-1]: row.get("state") for row in providers}
        check(set(known) <= {PROVIDER}, "入口有其他設定，未授權。請影相俾開發者睇。")
        if known.get(PROVIDER) == "DELETED":
            self.g(*pools, "providers", "undelete", PROVIDER, where, inside)
        names = ("event_name", *CLAIMS)
        rule = [
            "--issuer-uri=https://token.actions.githubusercontent.com",
            "--attribute-mapping="
            + ",".join(["google.subject=assertion.sub", *(f"attribute.{n}=assertion.{n}" for n in names)]),
            "--attribute-condition=" + CALLER,
            "--display-name=" + LINK_TITLE,
        ]
        if known:
            self.g(*pools, "providers", "update-oidc", PROVIDER, where, inside, *rule, "--no-disabled")
        else:
            self.soon(*pools, "providers", "create-oidc", PROVIDER, where, inside, *rule)
        row = self.soon(*pools, "providers", "describe", PROVIDER, where, inside)
        check(
            row.get("attributeCondition") == CALLER
            and (row.get("oidc") or {}).get("issuerUri") == "https://token.actions.githubusercontent.com"
            and not (row.get("oidc") or {}).get("allowedAudiences")
            and not row.get("disabled"),
            "入口條件未能確認，未授權。請影相俾開發者睇。",
        )

    def prepare_deployer(self, number):
        """Enough to build, deploy and check this one service, and nothing about permissions,
        secrets or backups. Like anyone who deploys, it can act through the service itself."""
        row = self.g("iam", "service-accounts", "describe", self.deployer, optional=True)
        if row is None:
            self.g("iam", "service-accounts", "create", DEPLOYER, "--display-name=" + LINK_TITLE)
        else:
            check(
                row.get("email") == self.deployer and row.get("displayName") == LINK_TITLE,
                "同名帳戶未能核實，未更改權限。",
            )
            if row.get("disabled"):
                self.g("iam", "service-accounts", "enable", self.deployer)
        member = "--member=serviceAccount:" + self.deployer
        github = (
            f"--member=principalSet://iam.googleapis.com/projects/{number}/locations/global/"
            f"workloadIdentityPools/{POOL}/attribute.repository_id/{CLAIMS['repository_id']}"
        )
        bind, always = "add-iam-policy-binding", "--condition=None"
        grants = [
            ("projects", bind, self.project, member, "--role=roles/cloudbuild.builds.editor", always),
            (
                "projects",
                bind,
                self.project,
                member,
                "--role=roles/serviceusage.serviceUsageConsumer",
                always,
            ),
            # Waiting for a deployment and looking at one revision are rights on the project.
            ("projects", bind, self.project, member, "--role=roles/run.viewer", always),
            (
                "projects",
                bind,
                self.project,
                member,
                "--role=roles/datastore.user",
                "--condition=" + self.condition,
            ),
            ("run", "services", bind, NAME, self.location, member, "--role=roles/run.developer"),
            *(
                ("iam", "service-accounts", bind, who, member, "--role=roles/iam.serviceAccountUser", always)
                for who in (self.actor, self.builder)
            ),
            (
                "artifacts",
                "repositories",
                bind,
                REPO,
                "--location=" + self.region,
                member,
                "--role=roles/artifactregistry.reader",
                always,
            ),
            (
                "iam",
                "service-accounts",
                bind,
                self.deployer,
                github,
                "--role=roles/iam.workloadIdentityUser",
                always,
            ),
        ]
        for grant in grants:
            self.soon(*grant)

    def unlink_github(self):
        """Both ends, so that access which was handed out a moment ago ends as well."""
        pool = self.entrance()
        if pool is None or pool.get("state") == "DELETED":
            print("未駁通過 GitHub，冇嘢要停用。")
            return
        self.g("iam", "workload-identity-pools", "update", POOL, "--location=global", "--disabled")
        if self.g("iam", "service-accounts", "describe", self.deployer, optional=True) is not None:
            self.g("iam", "service-accounts", "disable", self.deployer)
        print("已停用 GitHub 自動更新，最遲一小時內完全失效。而家用緊嘅後端照常運作。")
        print("要恢復就再貼一次接駁指令。")
        print("如果懷疑有人用過你個 GitHub 帳戶，先唔好貼任何指令。即刻去 OpenAI 撤銷密鑰，再搵開發者核對。")

    @contextlib.contextmanager
    def signed_in(self, number):
        """Inside the workflow: GitHub vouches for this run, and Google answers with access that
        ends within the hour. gcloud and the Python tool fetch it through the same description."""
        url, token = (os.environ.get("ACTIONS_ID_TOKEN_REQUEST_" + part, "") for part in ("URL", "TOKEN"))
        check(
            os.environ.get("GITHUB_ACTIONS") == "true"
            and url.startswith("https://")
            and token
            and re.fullmatch(r"[0-9]{6,20}", number),
            "呢個模式只可以由 GitHub 嘅更新流程使用。",
        )
        provider = f"projects/{number}/locations/global/workloadIdentityPools/{POOL}/providers/{PROVIDER}"
        audience = quote("https://iam.googleapis.com/" + provider, safe="")
        how = {
            "universe_domain": "googleapis.com",
            "type": "external_account",
            "audience": "//iam.googleapis.com/" + provider,
            "subject_token_type": "urn:ietf:params:oauth:token-type:jwt",
            "token_url": "https://sts.googleapis.com/v1/token",
            "service_account_impersonation_url": "https://iamcredentials.googleapis.com/v1/projects/-/"
            f"serviceAccounts/{self.deployer}:generateAccessToken",
            "credential_source": {
                "url": url + "&audience=" + audience,
                "headers": {"Authorization": "Bearer " + token},
                "format": {"type": "json", "subject_token_field_name": "value"},
            },
        }
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder, "google.json")
            path.touch(mode=0o600)
            path.write_text(json.dumps(how), encoding="utf-8")
            os.environ["GOOGLE_APPLICATION_CREDENTIALS"] = str(path)
            os.environ["CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE"] = str(path)
            yield

    def missing_rights(self):
        """What Google says this identity may not do yet. Nothing is changed by asking."""
        answer = subprocess.run(["gcloud", "auth", "print-access-token"], capture_output=True, text=True)
        if answer.returncode:
            return ["sign-in: " + cleaned(answer.stderr)]
        region = f"projects/{self.project}/locations/{self.region}"
        accounts = f"iam.googleapis.com/v1/projects/{self.project}/serviceAccounts/"
        questions = {
            "cloudresourcemanager.googleapis.com/v1/projects/" + self.project: (
                "resourcemanager.projects.get",
                "cloudbuild.builds.create",
                "cloudbuild.builds.get",
                "cloudbuild.builds.list",
                "serviceusage.services.use",
                "run.operations.get",
                "run.revisions.get",
            ),
            f"run.googleapis.com/v2/{region}/services/{NAME}": ("run.services.get", "run.services.update"),
            f"artifactregistry.googleapis.com/v1/{region}/repositories/{REPO}": (
                "artifactregistry.repositories.downloadArtifacts",
            ),
            accounts + self.actor: ("iam.serviceAccounts.actAs",),
            accounts + self.builder: ("iam.serviceAccounts.actAs",),
        }
        missing = []
        for resource, wanted in questions.items():
            held = []
            request = Request(
                f"https://{resource}:testIamPermissions",
                data=json.dumps({"permissions": wanted}).encode(),
                headers={
                    "Authorization": "Bearer " + answer.stdout.strip(),
                    "Content-Type": "application/json",
                },
            )
            try:
                with build_opener(NoRedirect()).open(request, timeout=20) as reply:
                    held = json.loads(reply.read(4096)).get("permissions", [])
            except HTTPError as err:
                missing.append(f"HTTP {err.code} @ {resource.rsplit('/', 1)[-1]}")
            except (OSError, ValueError, AttributeError):
                missing.append("no answer @ " + resource.split("/", 1)[0])
            missing += [f"{right} @ {resource.rsplit('/', 1)[-1]}" for right in wanted if right not in held]
        return missing

    def upgrade_unattended(self, number):
        """The same upgrade, started by GitHub. New grants can take some minutes to arrive."""
        self.unattended = self.explain = True
        # Settled before the waiting. If a page is published meanwhile, this upgrade goes on.
        revision = public_revision()
        with self.signed_in(number):
            for attempt in range(20):
                missing = self.missing_rights()
                if not missing and self.operator("check-access", answers=(0, 1)):
                    missing = ["datastore.entities.list @ " + NAME]
                if not missing:
                    break
                if attempt == 0:
                    print("授權未齊，最多等十分鐘。", *missing, sep="\n  ", flush=True)
                time.sleep(30)
            check(not missing, "授權仍然未齊，未作任何改動。\n  " + "\n  ".join(missing))
            self.upgrade_progress(revision)

    def put_back(self, serving, tag):
        """Make the version that serves everyone the newest one again. Nobody notices."""
        row = self.g("run", "revisions", "describe", serving, self.location)
        containers = (row.get("spec") or {}).get("containers") or [{}]
        image = containers[0].get("image", "")
        check(
            row.get("metadata", {}).get("name") == serving
            and len(containers) == 1
            and re.fullmatch(
                re.escape(self.repository) + r"(?::[a-zA-Z0-9._-]+|@sha256:[0-9a-f]{64})", image
            ),
            "核對唔到而家用緊嘅映像，未作任何改動。同事照用舊版。",
        )
        self.g("run", "services", "update", NAME, self.location, "--image=" + image, "--no-traffic")
        self.g(
            "run", "services", "update-traffic", NAME, self.location, "--to-latest", "--remove-tags=" + tag
        )
        state = self.service()
        check(state and state["image"] == image, "還原未能確認，請重貼同一條指令。")
        health(state["url"], state["mode"])

    def try_ai(self, staged, tag):
        """Every AI feature once, for real, while colleagues still use the previous version."""
        preview, url = staged["preview"], staged["url"]
        print("用真 AI 逐樣試一次新版，大約一分鐘，成本約 0.1 美元。同事仲用緊舊版，唔受影響。", flush=True)
        outcome = self.operator("try-ai", "--url", preview, "--previous", url, answers=(0, 3, 4))
        if outcome == 4:
            self.put_back(staged["serving"], tag)
        check(
            outcome != 4,
            "上面有 ✕ 嘅功能喺舊版仲用得，所以冇切換，已經還原，同事照用舊版。\n"
            "如果係「朗讀同聽寫」，請喺 OpenAI 項目嘅 Limits 頁確認容許 gpt-realtime-2.1-mini 同 "
            "gpt-transcribe，再貼多次同一條指令。其他情況請影相俾開發者睇。\n"
            "https://platform.openai.com/settings/organization/projects",
        )
        if outcome:
            print(
                "有 ✕ 嘅功能喺舊版一樣用唔到，唔關今次更新事。繼續更新，完成後請影相俾開發者睇。", flush=True
            )
        else:
            print("AI 功能全部正常。", flush=True)

    def deploy(self, image, version=None, model=MODEL):
        values = {
            "COACH_MODE": "live" if version else "members",
            "COACH_PROJECT": self.project,
            "COACH_DATABASE": NAME,
            "COACH_ORIGIN": UI,
            "COACH_QUOTA": "unlimited",
            "COACH_GROUP_LINKS": "1",
        }
        secret = "--clear-secrets"
        if version:
            check(
                re.fullmatch(r"[1-9][0-9]*", str(version)) and re.fullmatch(r"[a-zA-Z0-9._:-]{1,128}", model),
                "請核對 Secret 版本號同模型名稱。",
            )
            values.update(
                COACH_ENABLE_LIVE="yes",
                OPENAI_MODEL=model,
                COACH_LOGINS_PER_MINUTE="12",
                COACH_SESSION_SECONDS="1800",
            )
            values.update((self.service() or {}).get("optional", {}))
            secret = "--set-secrets=OPENAI_API_KEY=" + SECRET + ":" + str(version)
        self.g(
            "run",
            "deploy",
            NAME,
            self.location,
            "--image=" + image,
            "--service-account=" + self.actor,
            "--allow-unauthenticated",
            "--min=0",
            "--max=2",
            "--cpu=1",
            "--memory=512Mi",
            "--concurrency=8",
            "--timeout=45s",
            "--port=8080",
            "--labels=" + LABEL,
            "--set-env-vars=" + ",".join(k + "=" + v for k, v in values.items()),
            secret,
        )
        return self.status()

    def setup(self, remote=False):
        self.verify(billing=True)
        if remote:
            revision = public_revision()
            print("替代方法會由 Google Cloud Build 喺所選地區讀取 GitHub 公開版本", revision[:10])
            print("專用建置帳戶可以寫入日語容器倉庫同項目日誌。Cloud Build 同 Cloud Logging 可能另收費。")
            print("已建立嘅日語資料庫同存檔會保留。毋須輸入任何密鑰。")
        else:
            check(shutil.which("docker"), "請用有 Docker 嘅 Google Cloud Shell，或者揀 11。")
            subprocess.run(
                ["docker", "info", "--format", "{{.ServerVersion}}"], check=True, stdout=subprocess.DEVNULL
            )
        print("呢個步驟會喺所選項目啟用服務，建立公開嘅 Cloud Run 入口、獨立 Firestore、")
        print("容器倉庫、一個空白 Secret 及專用權限。Google Cloud 可能收費。")
        print("Firestore 位置建立後唔可以直接改。今次地區", REGION_NAMES.get(self.region, ""), self.region)
        print("AI 保持關閉。")
        confirm("確認呢個係你嘅日文學習項目，並開始安裝？")
        if self.provision():
            image = self.cloud_build(revision) if remote else self.build()
            print("4 / 4　部署同檢查帳戶服務。")
            if remote and self.service():
                print("期間已有服務上線，保留原有部署。")
                self.status()
                return
            self.deploy(image)
        print("只喺 OpenAI 支援嘅地區先接駁。未支援地區可以直接去選項 3 建立團隊帳戶。")
        print("如適用，請喺下方 Google Secret Manager 頁面新增一個版本。")
        print(self.secret_url)
        print("只喺 Google 嘅 Secret 值欄輸入學習專用 OpenAI API Key，唔好貼入終端或對話。")
        print("加好之後用選項 2 接駁。未有密鑰亦可以先建立獨立帳戶。")

    def operator(self, *args, answers=(0,)):
        # Use the person's existing Google Application Default Credentials.
        # Never download a service-account key, clone credentials or print tokens.
        package_files = sorted(SERVER.glob("requirements*.txt"))
        stamp = hashlib.sha256(b"".join(f.read_bytes() for f in package_files)).hexdigest()[:16]
        base = private_directory(self.home)
        venv = base / ("tools-" + stamp)
        python = venv / "bin" / "python"
        if not (venv / "ready").is_file():
            print("首次使用管理功能，準備獨立工具，需時一兩分鐘。")
            candidates = [sys.executable, "python3.12", "python3.13", "python3.11", "python3.14"]
            sdk_bin = Path(shutil.which("gcloud")).resolve().parent.parent
            candidates.append(str(sdk_bin / "platform/bundledpythonunix/bin/python3"))
            for candidate in candidates:
                if not shutil.which(candidate):
                    continue
                valid = subprocess.run([candidate, "-c", "import sys;sys.exit(sys.version_info < (3,11))"])
                if (
                    valid.returncode == 0
                    and subprocess.run([candidate, "-m", "venv", str(venv)], capture_output=True).returncode
                    == 0
                ):
                    break
            else:
                raise Stop("管理功能需要 Python 3.11 或更新版本同 venv。")
            subprocess.run(
                [
                    str(python),
                    "-m",
                    "pip",
                    "install",
                    "--disable-pip-version-check",
                    "--only-binary=:all:",
                    "--quiet",
                    "-r",
                    str(SERVER / "requirements.txt"),
                ],
                check=True,
            )
            (venv / "ready").touch(mode=0o600)
        env = {
            **os.environ,
            "COACH_PROJECT": self.project,
            "COACH_DATABASE": NAME,
            "GOOGLE_CLOUD_PROJECT": self.project,
        }
        for key in list(env):
            if key.startswith(("OPENAI_", "FIRESTORE_EMULATOR", "GOOGLE_SDK_PYTHON_LOGGING")):
                del env[key]
        with subprocess.Popen([str(python), "-m", "coach.admin", *args], env=env, cwd=SERVER) as child:
            try:
                code = child.wait()
            except KeyboardInterrupt:
                # It received the same signal. Let it withdraw a temporary code first.
                try:
                    child.wait(10)
                except subprocess.TimeoutExpired:
                    child.kill()
                raise
        check(code in answers, "操作未確認。請核對 Google Cloud Shell 授權、帳戶名稱同資料庫權限。")
        return code

    def secret_version(self):
        meta = self.g("secrets", "describe", SECRET)
        check(meta.get("labels", {}).get("hiyori") == "learning", "密鑰唔屬於日語學習服務，已停止。")
        versions = self.g("secrets", "versions", "list", SECRET, "--filter=state=ENABLED")
        enabled = [int(v["name"].rsplit("/", 1)[1]) for v in versions if v["state"] == "ENABLED"]
        check(enabled, "未有可用嘅密鑰版本。請喺呢度撳「新增版本」後再試。\n" + self.secret_url)
        return max(enabled)

    def issue_team(self, labels, group_id=None):
        labels = team_labels(",".join(labels))
        folder = private_directory(private_directory(self.home) / "private")
        group = hashlib.sha256(",".join(sorted(labels)).encode()).hexdigest()[:16]
        path = folder / ("team-" + group + ".secret")
        extra = ["--group-id", group_id] if group_id else []
        self.operator("invite-team", "--names", ",".join(labels), *extra, "--out", str(path))
        if not group_id:
            self.download(path.with_suffix(".txt"))

    def download(self, path):
        if shutil.which("cloudshell"):
            print("請確認 Cloud Shell 嘅私人檔案下載提示。")
            done = subprocess.run(["cloudshell", "download", str(path)])
            if done.returncode == 0:
                return
        print("請喺自己嘅電腦安全下載私密檔案", path)

    @staticmethod
    def explain_access(model, upgrade):
        print("請先確認服務同所有使用者都喺 OpenAI 支援地區。")
        print("https://developers.openai.com/api/docs/supported-countries")
        print("接駁 OpenAI", model, "，使用 Secret Manager 最新已啟用版本，唔會讀出密鑰。")
        print("包括批改、會話、編課、作文、語音同相片。已註冊同事主動使用先會呼叫模型。")
        print("個人同全隊都唔設每日或每分鐘次數上限。全隊總預算預設 200 美元（估算），用選項 13 更改。")
        print("OpenAI API 按用量收費，供應商限制仍然適用。Google Cloud 另外計費。")
        if upgrade:
            print("舊版需要由 Google Cloud Build 更新容器，保留現有帳戶同存檔。建置同日誌可能收費。")

    def launch_team(self, labels, model=MODEL):
        self.verify()
        service = self.status()
        print(f"邀請 {len(labels)} 位同事", "、".join(labels))
        print("每人一個七日有效嘅一次性碼，只會下載一份私人文字檔。每人只可以收到自己嗰個碼。")
        print("代號只用嚟分辨邀請碼，唔會預先開帳戶。重跑同一名單會沿用原有邀請。")
        self.explain_access(model, self.outdated(service))
        action = menu_input("輸入 y 下載邀請碼同開放付費 AI，輸入 i 只下載邀請碼，其他鍵離開 > ")
        check(action in {"y", "i"}, "已停止，冇派碼或更改批改設定。")
        self.issue_team(labels)
        print("請喺「檔案」打開 team- 開頭嘅 .txt，每次只複製一位同事嘅碼。唔好轉發成份檔案。")
        if action == "y":
            print("邀請已處理。以下只更新 AI，斷線後可以重貼原指令。", flush=True)
            self.connect(model, confirmed=True)

    def launch_group(self, labels, group_id, model=MODEL):
        check(re.fullmatch(r"[0-9a-f]{64}", group_id), "請用群組指引複製完整指令。")
        labels = team_labels(",".join(labels))
        self.verify()
        service = self.status()
        print(f"一條群組連結，{len(labels)} 個獨立帳戶", "、".join(labels))
        print("持有連結嘅人可以認領未用嘅名字。每個名字只可註冊一次，請勿外傳。")
        print("邀請由首次發出起七日內有效。舊邀請沿用原有期限，唔需要下載或者分派檔案。")
        self.explain_access(model, self.outdated(service))
        action = menu_input("開通群組同付費 AI 請輸入 y。只開通群組輸入 i，其他鍵退出 > ")
        check(action in {"y", "i"}, "已停止，冇更改設定。")
        if action == "y":
            self.connect(model, confirmed=True)
        elif not service["groups"]:
            check(service["mode"] == "members", "現有 AI 版本需要同時更新。未更改現有服務。")
            self.verify(billing=True)
            image = self.upgrade_image(service)
            self.deploy(image)
        updated = self.service()
        check(updated and updated["groups"], "未能確認群組服務版本。請重貼啟用指令。")
        self.issue_team(labels, group_id)
        verify_group(updated["url"], group_id)
        print("群組連結已開通。只要將同一條遊戲邀請貼入內部 WhatsApp 群組就得。")

    @staticmethod
    def outdated(service):
        return not (service["unlimited"] and service["groups"] and service["current"])

    def upgrade_image(self, service, version=None):
        revision = public_revision()
        print("用 GitHub 版本", revision[:10], "更新日語服務。")
        image = self.cloud_build(revision, upgrade=True)
        check(
            self.service() == {k: v for k, v in service.items() if k not in ("policy", "current")}
            and (version is None or self.secret_version() == version),
            "建置期間服務或密鑰版本有變更，未覆蓋現有設定。請核對後重試。",
        )
        return image

    def connect(self, model=MODEL, *, confirmed=False):
        self.verify(billing=True)
        service = self.status()
        version = self.secret_version()
        print(f"選用 Secret Manager 版本 {version}。")
        upgrade = self.outdated(service)
        if not confirmed:
            self.explain_access(model, upgrade)
            confirm("確認接駁同開放不限次數嘅付費 AI 批改？")
        if (
            service["mode"] == "live"
            and not upgrade
            and service["version"] == str(version)
            and service["model"] == model
            and service.get("policy") == "unlimited"
        ):
            print("已啟用不限次數批改，保留現有版本。")
            return
        image = self.upgrade_image(service, version) if upgrade else service["image"]
        self.operator("disable")
        self.g(
            "secrets",
            "add-iam-policy-binding",
            SECRET,
            self.principal,
            "--role=roles/secretmanager.secretAccessor",
        )
        state = self.deploy(image, version, model)
        check(
            state["mode"] == "live"
            and state["model"] == model
            and state["image"] == image
            and state["version"] == str(version)
            and state["unlimited"]
            and state.get("policy") == "disabled",
            "新版設定未能確認。批改繼續暫停。",
        )
        self.operator("enable")
        try:
            check(policy(state["url"]) == "unlimited", "未能核對批改模式。")
        except Stop as error:
            self.operator("disable")
            raise Stop("未能確認無限次批改，已暫停。請重新執行啟用指令。") from error
        print("已啟用不限次數批改。未測試 OpenAI 餘額或真實回答。請重新登入，用虛構教材試一次。")

    def issue(self, reset=False):
        self.verify()
        self.status()
        target = []
        if reset:
            name = input("核實身份後，輸入同事原有嘅遊戲登入名 > ").strip()
            check(name and not name.startswith("-"), "請核對登入名。")
            confirm("會即時停用舊密碼同登出所有裝置，保留進度，重設碼有效一小時。繼續？")
            target = ["--name", name]
        folder = private_directory(private_directory(self.home) / "private")
        label = "reset" if reset else "invite"
        date = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M")  # noqa: UP017 - Cloud Shell may start on Python 3.10
        path = folder / (label + "-" + date + "-" + secrets.token_hex(3) + ".secret")
        self.operator("reset-member" if reset else "invite", *target, "--out", str(path))
        print("重設碼有效一小時，只限原有登入名。" if reset else "註冊邀請碼有效七日，只可以用一次。")
        print("只私下交畀一位同事。唔好貼入群組、網址、GitHub 或者 AI 對話。")
        print("檔案代號", path.name)
        self.download(path)

    def command(self, action, model=MODEL):
        if action == "setup":
            self.setup()
        elif action == "cloud-build":
            self.setup(remote=True)
        elif action == "connect":
            self.connect(model)
        elif action in ("invite", "reset"):
            self.issue(reset=action == "reset")
        else:
            self.verify()
            if action == "status":
                self.status()
            elif action == "diagnose":
                self.diagnose()
            elif action == "usage":
                self.operator("usage")
            elif action == "budget":
                amount = input("全隊 AI 總預算，美元整數（例如 200）> ").strip()
                check(re.fullmatch(r"[1-9][0-9]{0,4}", amount), "請輸入 1 至 99999 嘅整數。")
                restart = menu_input("由零重新計算已用金額請輸入 r，保留累計就直接按 Enter > ")
                check(restart in ("", "r"), "已停止，冇更改預算。")
                self.operator("budget", "--usd", amount, *(["--restart"] if restart else []))
                print("預算係按公開價目估算，最遲半分鐘後生效。請同時喺 OpenAI 項目設定用量上限。")
            elif action == "viewer":
                name = input("邊個遊戲帳戶可以睇全隊 AI 使費？直接按 Enter 就取消現有設定 > ").strip()
                if name:
                    check(re.fullmatch(LOGIN, name), "請核對登入名。")
                    self.appoint(name)
                    print("如果見唔到入口，請先用更新指令將後端更新到最新版。")
                else:
                    self.operator("viewer", "--nobody")
                    print("已取消。而家冇帳戶睇到全隊使費，每人仍然見到自己嗰份。")
            elif action == "unlink":
                confirm("停用之後，後端要你再貼指令先會更新。繼續？")
                self.unlink_github()
            elif action == "pause":
                self.operator("disable")
                print("已停止新嘅 AI 批改，登入同進度服務保留。")
            elif action == "resume":
                check(self.status()["mode"] == "live", "請先用選項 2 設定 OpenAI。")
                confirm("確認重新開放可能產生費用嘅 AI 批改？")
                self.operator("enable")
            elif action == "block":
                name = input("要停用嘅遊戲登入名 > ").strip()
                check(name and not name.startswith("-"), "請核對登入名。")
                confirm("會登出呢個帳戶所有裝置，停用登入並保留進度。繼續？")
                self.operator("disable-member", "--name", name)
            elif action == "withdraw":
                filename = input("未用嘅邀請或重設碼檔案代號，唔好輸入碼本身 > ").strip()
                check(
                    re.fullmatch(r"(?:invite|reset)-[0-9]{8}-[0-9]{4}-[0-9a-f]{6}\.secret", filename),
                    "請輸入原本下載時顯示嘅 .secret 檔名。",
                )
                self.operator("revoke", "--file", str(self.home / "private" / filename))
                print("已處理未使用嘅碼。已登記嘅帳戶請另用 block。")


OPTIONS = {
    "setup": "安裝帳戶同進度服務",
    "connect": "接駁 OpenAI 同開放不限次數批改",
    "invite": "為一位同事下載一次性邀請碼",
    "status": "檢查服務、顯示可交畀開發者嘅網址",
    "usage": "睇今日團隊用量",
    "pause": "暫停 AI 批改",
    "resume": "重新開放 AI 批改",
    "reset": "為已核實身份嘅同事重設密碼",
    "block": "停用一個帳戶",
    "withdraw": "撤回未使用嘅邀請碼或重設碼",
    "cloud-build": "上傳失敗時由 Google Cloud Build 接續安裝",
    "diagnose": "只查上次建置結果，唔會重送",
    "budget": "設定全隊 AI 總預算",
    "viewer": "揀邊個帳戶可以睇全隊 AI 使費",
    "unlink": "停用 GitHub 自動更新",
}


def main():
    parser = argparse.ArgumentParser(description="日本語日和 · Google Cloud 安裝同管理")
    parser.add_argument("project", help="日語學習專用 Google Cloud Project ID")
    parser.add_argument("action", choices=OPTIONS, nargs="?")
    parser.add_argument("--region", default=REGION)
    parser.add_argument("--check-build", action="store_true", help="先檢查上次建置再開選單，唔會自動安裝")
    parser.add_argument("--manage", action="store_true", help="核對現有服務，開啟團隊管理選單")
    parser.add_argument(
        "--upgrade-progress", action="store_true", help="只更新現有服務嘅存檔格式同 AI 功能，保留所有設定"
    )
    parser.add_argument("--viewer", help="配合 --upgrade-progress，指定邊個遊戲帳戶可以睇全隊 AI 使費")
    parser.add_argument("--link-github", action="store_true", help="一次過駁通 GitHub，以後自動更新")
    parser.add_argument(
        "--unattended", metavar="PROJECT_NUMBER", help="只供 GitHub 流程配合 --upgrade-progress 使用"
    )
    parser.add_argument("--team", help="一次過下載全組邀請碼，可同時接駁 AI。輸入用逗號分隔嘅英文代號")
    parser.add_argument("--group-id", help="群組連結嘅 SHA-256 識別碼，必須配合 --team")
    parser.add_argument("--model", default=MODEL)
    args = parser.parse_args()
    check(re.fullmatch(r"gpt-[a-z0-9.-]{2,100}", args.model), "請指定支援結構化輸出嘅 OpenAI 模型名稱。")
    os.umask(0o077)
    cloud = Cloud(args.project, args.region)
    if args.link_github or args.unattended is not None:
        others = [args.action, args.manage, args.check_build, args.viewer, args.team, args.group_id]
        check(
            not any(others)
            and args.model == MODEL
            and args.link_github != (args.unattended is not None)
            and args.upgrade_progress == (args.unattended is not None),
            "接駁同自動更新唔可以同時做其他操作。",
        )
        if args.link_github:
            cloud.link_github()
        else:
            cloud.upgrade_unattended(args.unattended)
        return
    if args.upgrade_progress:
        check(
            not args.action
            and not args.manage
            and not args.check_build
            and args.team is None
            and args.group_id is None
            and args.model == MODEL,
            "存檔升級唔可以同時改動團隊或批改設定。",
        )
        check(args.viewer is None or re.fullmatch(LOGIN, args.viewer), "請核對 --viewer 嘅遊戲登入名。")
        cloud.upgrade(args.viewer)
        return
    check(args.viewer is None, "--viewer 需要配合 --upgrade-progress。")
    check(args.group_id is None or args.team is not None, "群組連結需要提供名單。")
    if args.team is not None:
        check(
            not args.action and not args.manage and not args.check_build,
            "團隊啟用指令唔可以同時指定其他操作。",
        )
        if args.group_id is not None:
            cloud.launch_group(team_labels(args.team), args.group_id, args.model)
        else:
            cloud.launch_team(team_labels(args.team), args.model)
        return
    if args.manage:
        check(not args.action and not args.check_build, "開啟管理選單時請勿同時指定其他操作。")
        cloud.command("status")
        print("團隊管理　3 派一個邀請碼，2 接駁 OpenAI。唔需要重新安裝。")
    if args.check_build:
        check(not args.action, "檢查建置時請勿同時指定其他操作。")
        cloud.command("diagnose")
    if args.action:
        cloud.command(args.action, args.model)
        return
    menu = {
        str(i): action
        for i, action in enumerate(OPTIONS, 1)
        if not args.manage or action not in ("setup", "cloud-build", "diagnose")
    }
    while True:
        print("\n日本語日和  ·  ", args.project, " / ", args.region)
        for number, action in menu.items():
            print(f"{number:>2}   {OPTIONS[action]}")
        choice = menu_input(" 0   離開\n請輸入數字 > ")
        if choice == "0":
            return
        if choice not in menu:
            continue
        try:
            cloud.command(menu[choice], args.model)
        except Stop as err:
            print(err, file=sys.stderr)
        except subprocess.CalledProcessError:
            print("本機安裝工具出錯，未確認成功。請核對上一個步驟。", file=sys.stderr)


if __name__ == "__main__":
    try:
        main()
    except Stop as error:
        sys.exit(str(error))
    except (EOFError, KeyboardInterrupt):
        sys.exit("\n已停止。已完成嘅設定會保留。")
    except (OSError, subprocess.CalledProcessError, ValueError, KeyError, TypeError):
        sys.exit("未確認操作成功。請檢查 Google Cloud Shell、項目同版本。")
