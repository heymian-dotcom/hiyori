"""Retry only transaction outcomes that Firestore explicitly aborted."""

from unittest.mock import Mock

import pytest
from google.api_core.exceptions import Aborted, DeadlineExceeded, ServiceUnavailable

from coach.firestore import Firestore


@pytest.mark.parametrize("kind", ["read", "commit", "unknown", "validation", "timeout", "still-contested"])
def test_transaction_contention_is_bounded(kind, monkeypatch):
    client = Mock()
    document = {"revision": 1}
    cause = Aborted("commit not applied")
    wrapped = ValueError("SDK exhausted commit attempts")
    wrapped.__cause__ = cause
    first = {
        "read": Aborted("read aborted"),
        "commit": wrapped,
        "still-contested": wrapped,
        "unknown": ServiceUnavailable("outcome unknown"),
        "validation": ValueError("incorrect input"),
        "timeout": DeadlineExceeded("outcome unknown"),
    }[kind]
    invoke = Mock(side_effect=[first, cause if kind == "still-contested" else document])
    delay = Mock()
    monkeypatch.setattr("coach.firestore.firestore.transactional", lambda op: invoke)
    monkeypatch.setattr("coach.firestore.time.sleep", delay)
    storage = Firestore(client)
    if kind in ("read", "commit"):
        assert storage.run(Mock()) == document
    else:
        with pytest.raises(Aborted if kind == "still-contested" else type(first)):
            storage.run(Mock())
    retried = kind in ("read", "commit", "still-contested")
    assert invoke.call_count == client.transaction.call_count == 1 + int(retried)
    assert delay.call_count == int(retried)
    if retried:
        assert 0 < delay.call_args.args[0] < 0.25
