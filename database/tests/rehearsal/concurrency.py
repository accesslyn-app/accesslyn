import json
import os
import subprocess
import sys
import time
from pathlib import Path

psql = ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"]
repo = Path(__file__).resolve().parents[3]
if not os.environ.get("PGHOST", "").startswith("/tmp/accesslyn-rehearsal."):
    raise SystemExit("Use the disposable rehearsal runner.")
actor = "d2500025-0000-4000-8000-000000000002"
facility = "d2500025-0000-4000-8000-000000000004"


def run(sql):
    return subprocess.run(
        psql, input=sql, text=True, capture_output=True, check=True, timeout=15
    ).stdout.strip()


def race(first_sql, second_sql, expected_conflict=False):
    with subprocess.Popen(
        psql,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    ) as first:
        first.stdin.write(
            f"BEGIN;\nSET LOCAL ROLE service_role;\n{first_sql};\n\\echo holding\n"
        )
        first.stdin.flush()
        result = first.stdout.readline().strip()
        assert first.stdout.readline().strip() == "holding"
        with subprocess.Popen(
            psql + ["-c", f"SET ROLE service_role; {second_sql}"],
            env=os.environ | {"PGAPPNAME": "accesslyn-second-writer"},
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        ) as second:
            end = time.monotonic() + 5
            while (
                run(
                    "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='accesslyn-second-writer' AND wait_event_type='Lock');"
                )
                != "t"
            ):
                assert second.poll() is None and time.monotonic() < end, (
                    "Second writer did not wait"
                )
                time.sleep(0.05)
            first.stdin.write("COMMIT;\n")
            first.stdin.close()
            assert first.wait(timeout=5) == 0, first.stderr.read()
            out, err = second.communicate(timeout=5)
            if expected_conflict:
                assert second.returncode and "PT409" in err, err
            else:
                assert second.returncode == 0, err
                assert json.loads(result) == json.loads(out.strip())


if sys.argv[1] == "prepare":
    fixture = (repo / "database/tests/day25_facility_reconciliation.sql").read_text()
    fixture = fixture[
        : fixture.index(" PERFORM set_config('accesslyn.day25_fail_audit','on',true);")
    ]
    fixture = (
        fixture[: fixture.index("-- Inject")]
        + fixture[fixture.index("DO $$\nDECLARE") :]
    )

    run(fixture + "END $$;\nCOMMIT;")
    raise SystemExit(0)

proposal_id = run(
    "SELECT id FROM public.facility_correction_proposals WHERE revision=2;"
)
apply = f"""SELECT public.facility_reconciliation_action('{actor}','apply','{proposal_id}',
 '{{"expected_version":7,"confirmed":true,"confirmed_public_change":true}}')"""
race(apply, apply)
assert (
    run(f"SELECT management_version FROM public.facilities WHERE id='{facility}';")
    == "2"
)
assert (
    run(
        f"SELECT count(*) FROM public.audit_logs WHERE entity_id='{facility}' AND action='facility_directory_updated';"
    )
    == "1"
)
assert (
    run(
        f"SELECT count(*) FROM public.facility_reconciliation_events WHERE operation_id='{proposal_id}';"
    )
    == "1"
)
print("Day 25 simultaneous apply: one update, one audit, identical responses")


def edit(name):
    data = json.dumps(
        {
            "expected_version": 2,
            "name": name,
            "description": "Synthetic",
            "address": "Synthetic 12 Street",
            "category": "clinic",
            "latitude": 41,
            "longitude": 44.51,
            "status": "verified",
            "reason": "Synthetic concurrent edit",
            "confirmed_public_change": True,
        }
    )
    return f"SELECT public.manage_facility('{actor}','{facility}','{data}')"


race(edit("Concurrent winner"), edit("Concurrent loser"), expected_conflict=True)
assert (
    run(
        f"SELECT management_version || ':' || name FROM public.facilities WHERE id='{facility}';"
    )
    == "3:Concurrent winner"
)
print("S04 simultaneous facility edits: one winner, one PT409")

escalation_fixture = (
    repo / "database/tests/day26_reconciliation_readiness.sql"
).read_text()
run(escalation_fixture.split("DO $$", 1)[0] + "COMMIT;")
investigator = "d2600026-0000-4000-8000-000000000001"
reviewer = "d2600026-0000-4000-8000-000000000003"
case_id = "d2600026-0000-4000-8000-000000000007"
run(
    f"SELECT public.reconciliation_readiness_action('{investigator}','evaluate','{{}}');"
)
event_id = run(
    "SELECT id FROM public.facility_reconciliation_escalation_events "
    f"WHERE case_id='{case_id}' AND level='critical';"
)


def acknowledge(who, reason):
    return f"""SELECT public.reconciliation_readiness_action('{who}','acknowledge',
    jsonb_build_object('event_id','{event_id}','reason','{reason}'))"""


race(
    acknowledge(investigator, "First review"),
    acknowledge(reviewer, "Second review"),
    expected_conflict=True,
)
assert (
    run(
        "SELECT count(*) FROM public.facility_reconciliation_escalation_acknowledgments "
        f"WHERE escalation_event_id='{event_id}';"
    )
    == "1"
)
print("Day 26 simultaneous acknowledgments: one immutable record, one PT409")
