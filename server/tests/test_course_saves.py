"""Check the actual game against both ends of the Firestore representation."""

import json
import subprocess
from pathlib import Path

from coach.ledger import Ledger, MemoryStore
from coach.members import Members
from coach.progress import MAP, Save
from coach.settings import Limits


def test_all_saved_game_variants():
    source = """
      import { gameStates } from './test/progress-fixtures.js'
      import { profileData } from './src/progress.js'
      for(const state of gameStates())console.log(JSON.stringify({revision:0,progress:profileData(state)}))
    """
    root = Path(__file__).resolve().parents[2]
    data = subprocess.check_output(["node", "--input-type=module", "-e", source], cwd=root)
    members = Members(Ledger(MemoryStore(), Limits()))
    resume = set()
    for raw in data.splitlines():
        assert len(raw) <= 512 * 1024
        save = Save.model_validate_json(raw)
        record = save.progress.record
        if record is not None and record.lesson is not None:
            resume.add(record.lesson)
        stored = json.dumps(
            save.progress.model_dump(exclude_unset=True), sort_keys=True, separators=(",", ":")
        )
        assert members._public({"revision": 0, "data": stored}) == json.loads(raw)
    assert resume == set(range(1, MAP["lessons"] + 1))


def test_skill_schema_is_optional_but_strict():
    import pytest
    from pydantic import ValidationError

    from coach.progress import Progress

    old = dict(days={}, xp=42, level="N4", done=[], saved=[], memory={}, rewards=[], rounds=0)
    card = {"rank": 0, "due": "2026-12-20"}
    assert Progress.model_validate(old).model_dump(exclude_unset=True) == old
    for bad in [
        None,
        [],
        {"55-0:listen": {"listen": card}},
        {"55-0": {}},
        {"55-0": {"unknown": card}},
        {"55-0": {"speak": {**card, "token": "private"}}},
        {"55-0": {"reply": {**card, "rank": 5}}},
        {"55-0": {"flash": {**card, "rank": True}}},
        {"55-0": {"speak": {**card, "due": "2026-02-29"}}},
        {"1-0": {"order": card}},
        {"55-0": {"ending": card}},
        {"67-0": {"read": card}},
        {"67-0": {"usage": card}},
    ]:
        with pytest.raises(ValidationError):
            Progress.model_validate({**old, "skillMemory": bad})
    current = {**old, "skillMemory": {"55-0": {"listen": card, "speak": card, "order": card}}}
    assert Progress.model_validate(current).model_dump(exclude_unset=True) == current
