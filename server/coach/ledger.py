"""Short-lived sessions and the single transactional boundary before any model call.

The transaction callback can run more than once. It performs only reads and writes
in the learning database, never provider requests or other external actions.
"""

import hashlib
import secrets
from collections.abc import Callable
from datetime import UTC, datetime, timedelta, timezone
from threading import Lock
from typing import Literal, NamedTuple, Protocol, TypeVar

from .contracts import Login, Problem
from .settings import Limits

HK = timezone(timedelta(hours=8))
# Running cost lives in a few small documents, so finishing two requests at the
# same moment rarely touches the same one.
SHARDS = 8
# A conversation needs many short requests: reply, speech, transcript. Where
# request limits apply, the studio has its own, larger allowance.
STUDIO_DAILY = 20
STUDIO_MINUTE = 10
Balance = int | Literal["unlimited"]


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def new_secret() -> str:
    return secrets.token_urlsafe(32)


class Transaction(Protocol):
    def get(self, key: str) -> dict | None: ...
    def set(self, key: str, data: dict) -> None: ...
    def delete(self, key: str) -> None: ...


T = TypeVar("T")


class Store(Protocol):
    def run(self, op: Callable[[Transaction], T]) -> T: ...
    def read(self, keys: list[str]) -> dict[str, dict | None]: ...


class Reservation(NamedTuple):
    key: str
    remaining: Balance
    # The learner whose spending this is. None for a temporary code.
    person: str | None = None


class _MemoryTransaction:
    def __init__(self, docs):
        self.docs = docs

    def get(self, key):
        return self.docs.get(key)

    def set(self, key, data):
        self.docs[key] = data

    def delete(self, key):
        self.docs.pop(key, None)


class MemoryStore:
    """Mock and tests only. Roll back on exceptions, like the real transaction."""

    def __init__(self):
        self.lock = Lock()
        self.docs = {"config/coach": {"enabled": True}}

    def run(self, op):
        with self.lock:
            tx = _MemoryTransaction(self.docs.copy())
            result = op(tx)
            self.docs = tx.docs
            return result

    def read(self, keys):
        with self.lock:
            return {key: self.docs.get(key) for key in keys}


def utc_now() -> datetime:
    return datetime.now(UTC)


def _enabled(tx: Transaction):
    if (tx.get("config/coach") or {}).get("enabled") is not True:
        raise Problem(503, "disabled")


def _recent(row: dict, now: datetime) -> list:
    return [at for at in row.get("recent", []) if at > now - timedelta(minutes=1)]


def _count(row: dict, now: datetime) -> int:
    return row["count"] if row.get("day") == now.astimezone(HK).date().isoformat() else 0


def book(row: dict | None, now: datetime, cost: int) -> dict:
    """Add a cost to one learner's account. Amounts only: no activity, no content."""
    row = row or {}
    today = now.astimezone(HK).date().isoformat()
    month = today[:7]
    months = row.get("months") or {}
    return {
        "total": row.get("total", 0) + cost,
        "months": {**months, month: months.get(month, 0) + cost},
        "day": today,
        "today": (row.get("today", 0) if row.get("day") == today else 0) + cost,
    }


def sums(row: dict | None, now: datetime) -> dict:
    """Millionths of a US dollar spent today, this month and since the count began, in Hong Kong time."""
    row = row or {}
    today = now.astimezone(HK).date().isoformat()
    return {
        "today": row.get("today", 0) if row.get("day") == today else 0,
        "month": (row.get("months") or {}).get(today[:7], 0),
        "total": row.get("total", 0),
    }


class Ledger:
    def __init__(self, store: Store, limits: Limits, clock=utc_now, *, everyone=False):
        self.store = store
        self.limits = limits
        self.clock = clock
        # The local demo has visitors without an account. They see their spending too.
        self.everyone = everyone
        self._spend = None
        self._missed = 0

    def register(self, code: str):
        """Operator only. This operation is never exposed by the HTTP service."""
        key = "codes/" + digest(Login(code=code).code)
        uid = secrets.token_hex(16)

        def add(tx):
            if tx.get(key):
                raise ValueError("already issued")
            tx.set(key, {"uid": uid})

        self.store.run(add)

    def revoke(self, code: str):
        key = "codes/" + digest(Login(code=code).code)
        self.store.run(lambda tx: tx.delete(key))

    def login_attempt(self):
        # One shared sliding limit for this small pilot, no IPs or plaintext identifiers.
        def check(tx):
            now = self.clock()
            key = "limits/logins"
            recent = _recent(tx.get(key) or {}, now)
            if len(recent) >= self.limits.logins_per_minute:
                raise Problem(429, "login_limit")
            tx.set(key, {"recent": [*recent, now], "expires_at": now + timedelta(minutes=5)})

        self.store.run(check)

    def corrections_enabled(self) -> bool:
        return self.store.run(lambda tx: (tx.get("config/coach") or {}).get("enabled") is True)

    def _balances(self, tx, uid, now) -> tuple[dict, Balance]:
        # No shared counter document or minute history in the uncapped mode.
        # The caller still authenticates and reserves one unique request ID.
        if self.limits.unlimited:
            return {}, "unlimited"
        keys = ["limits/" + uid, "limits/all"]
        rows = {key: tx.get(key) or {} for key in keys}
        available = min(
            self.limits.daily - _count(rows[keys[0]], now),
            self.limits.total_daily - _count(rows[keys[1]], now),
        )
        return rows, max(0, available)

    def login(self, code: str) -> dict:
        code_key = "codes/" + digest(code)
        token = new_secret()

        def issue(tx):
            _enabled(tx)
            person = tx.get(code_key)
            if not person:
                raise Problem(401, "invalid_code")
            now = self.clock()
            _, remaining = self._balances(tx, person["uid"], now)
            expires = now + timedelta(seconds=self.limits.session_seconds)
            tx.set(
                "sessions/" + digest(token),
                {"code_key": code_key, "uid": person["uid"], "expires_at": expires},
            )
            return {"token": token, "expires_at": expires.isoformat(), "remaining_today": remaining}

        return self.store.run(issue)

    def logout(self, token: str):
        self.store.run(lambda tx: tx.delete("sessions/" + digest(token)))

    def _identity(self, tx, token, now, *, member_only=False):
        return self._person(tx, token, now, member_only=member_only)[0]

    def _person(self, tx, token, now, *, member_only=False) -> tuple[str, bool]:
        """The learner behind a session, and whether it is a personal account."""
        session = tx.get("sessions/" + digest(token))
        if not session or session["expires_at"] <= now:
            raise Problem(401, "session_expired")
        # Revoking a code also invalidates every unexpired session on every instance.
        person = tx.get(session["code_key"])
        member = session["code_key"].startswith("members/")
        if (
            not person
            or person["uid"] != session["uid"]
            or person.get("blocked")
            or person.get("version") != session.get("version")
            or (member_only and not member)
        ):
            raise Problem(401, "session_expired")
        return person["uid"], member

    def balance(self, token: str) -> Balance:
        def read(tx):
            _enabled(tx)
            now = self.clock()
            uid = self._identity(tx, token, now)
            return self._balances(tx, uid, now)[1]

        return self.store.run(read)

    def budget(self, fresh=False) -> dict:
        """Estimated team spending in US dollars. An instance re-reads it twice a minute."""
        now = self.clock()
        if self._spend and not fresh and now - self._spend[0] < timedelta(seconds=30):
            return self._spend[1]

        def read(tx):
            limit = (tx.get("config/budget") or {}).get("usd", self.limits.budget_usd)
            rows = [tx.get(f"config/spend-{n}") or {} for n in range(SHARDS)]
            return {"limit_usd": limit, "used_usd": round(sum(r.get("micro", 0) for r in rows) / 1e6, 4)}

        value = self.store.run(read)
        self._spend = (now, value)
        return value

    def within_budget(self):
        value = self.budget()
        if value["used_usd"] + self._missed / 1e6 >= value["limit_usd"]:
            raise Problem(503, "budget_spent")

    def unrecorded(self, cost: int):
        """Spending the database could not store still counts on this instance."""
        self._missed += cost

    def reserve(self, token: str, request_id: str, feature: str = "coach") -> Reservation:
        self.within_budget()

        def take(tx, *, reconcile=False):
            _enabled(tx)
            now = self.clock()
            uid, member = self._person(tx, token, now)
            # A captured ID cannot be re-used after the deduplication TTL.
            # Allow clock skew on mobile devices in either direction.
            created_ms = int(request_id[:8] + request_id[9:13], 16)
            if abs(now.timestamp() * 1000 - created_ms) > 86_400_000:
                raise Problem(409, "request_expired")
            # Deliberately independent of day, exercise, session and server instance.
            key = "requests/" + digest(uid + "/" + request_id)
            if tx.get(key):
                raise Problem(409, "duplicate")
            coach = feature == "coach"
            rows, remaining = self._balances(tx, uid, now)
            if coach and remaining == 0:
                raise Problem(429, "daily_limit")
            if not coach and rows:
                rows = {k.replace("limits/", "limits/studio-"): None for k in rows}
                rows = {k: tx.get(k) or {} for k in rows}
            if reconcile:
                # A previous transaction was interrupted or its commit is uncertain.
                # Report a known duplicate or exhausted limit, never spend on an
                # ambiguous write. No second reservation or provider dispatch.
                raise Problem(503, "unavailable")
            for limit_key, row in rows.items():
                recent = _recent(row, now)
                shared = limit_key.endswith("all")
                limit = self.limits.total_per_minute if shared else self.limits.per_minute
                daily = self.limits.total_daily if shared else self.limits.daily
                if not coach and _count(row, now) >= daily * STUDIO_DAILY:
                    raise Problem(429, "daily_limit")
                if len(recent) >= (limit if coach else limit * STUDIO_MINUTE):
                    raise Problem(429, "minute_limit")
                tx.set(
                    limit_key,
                    {
                        "day": now.astimezone(HK).date().isoformat(),
                        "count": _count(row, now) + 1,
                        "recent": [*recent, now],
                        "expires_at": now + timedelta(days=2),
                    },
                )
            tx.set(
                key,
                {
                    "status": "reserved",
                    "feature": feature,
                    "started_at": now,
                    "expires_at": now + timedelta(days=7),
                },
            )
            left = remaining if remaining == "unlimited" or not coach else remaining - 1
            return Reservation(key, left, uid if member or self.everyone else None)

        try:
            return self.store.run(take)
        except Problem:
            raise
        except Exception:
            return self.store.run(lambda tx: take(tx, reconcile=True))

    def finish(self, key: str, status: str, elapsed_ms: int, usage: dict, person: str | None = None):
        """Record the outcome once. Returns what this learner has spent so far."""
        cost = usage.get("cost", 0)
        account = "spending/" + person if person else ""

        def record(tx):
            now = self.clock()
            row = tx.get(key)
            mine = tx.get(account) if account else None
            if row and row.get("status") == "reserved":
                totals = {k: usage[k] for k in ("input_tokens", "output_tokens", "cost") if k in usage}
                shard = f"config/spend-{int(digest(key)[:4], 16) % SHARDS}"
                spent = (tx.get(shard) or {}).get("micro", 0) if cost else None
                # Firestore wants every read before the first write.
                tx.set(key, {**row, "status": status, "elapsed_ms": elapsed_ms, **totals})
                if spent is not None:
                    tx.set(shard, {"micro": spent + cost})
                if account and cost:
                    mine = book(mine, now, cost)
                    tx.set(account, mine)
            return sums(mine, now) if account else None

        return self.store.run(record)
