import assert from "node:assert"
import { copyRowToDay } from "../src/lib/plan/workout-copy.ts"

function makeDays() {
  return [
    {
      id: "d1",
      title: "DAY 1 - PUSH",
      rest: false,
      leftNote: "",
      rightNote: "",
      rows: [
        {
          id: "r1",
          type: "exercise",
          name: "Incline Dumbbell Press",
          links: [{ label: "Video", url: "https://example.com/1" }],
          cues: [{ text: "Keep elbows at 45 deg" }],
          sets: "1 warm up + 3 × 8-12 Reps",
          kind: "strength",
          warmupSets: 1,
          workingSets: 3,
          reps: "8-12",
          restSec: 90,
          group: "g-superset-1",
        },
        {
          id: "r2",
          type: "exercise",
          name: "Cable Lateral Raise",
          links: [],
          cues: [],
          sets: "3 × 12-15 Reps",
          kind: "strength",
          group: "g-superset-1",
        },
      ],
    },
    {
      id: "d2",
      title: "DAY 2 - PULL",
      rest: false,
      leftNote: "",
      rightNote: "",
      rows: [
        {
          id: "r3",
          type: "exercise",
          name: "Lat Pulldown",
          links: [],
          cues: [],
          sets: "3 × 10-12 Reps",
          kind: "strength",
        },
      ],
    },
  ]
}

function runTests() {
  console.log("=== Testing Workout Copy Row to Day ===")

  // 1. Copy goes to the end of target day, new id, no group, source day unchanged, deep copy
  {
    const days = makeDays()
    const snapshotD1 = structuredClone(days[0])
    const result = copyRowToDay(days, "d1", "r1", "d2", "new-id-99")

    // Source day unchanged
    assert.deepStrictEqual(result[0], snapshotD1, "Source day must remain unchanged")
    assert.strictEqual(result[0].rows.length, 2, "Source day still has 2 rows")
    assert.strictEqual(result[0].rows[0].group, "g-superset-1", "Source row still has its group")

    // Target day has copied row at the end
    const d2 = result[1]
    assert.strictEqual(d2.rows.length, 2, "Target day should now have 2 rows")
    assert.strictEqual(d2.rows[0].id, "r3", "First row of target day is untouched")

    const copied = d2.rows[1]
    assert.strictEqual(copied.id, "new-id-99", "Copied row gets the new id")
    assert.strictEqual(copied.name, "Incline Dumbbell Press", "Copied row preserves name")
    assert.strictEqual(copied.sets, "1 warm up + 3 × 8-12 Reps", "Copied row preserves sets")
    assert.strictEqual(copied.group, undefined, "Superset group must be removed on copy")
    assert.ok(!("group" in copied), "group key should not be present on copied row")

    // Deep copy check: mutating copied nested arrays does not affect source
    copied.links.push({ label: "New", url: "https://example.com/2" })
    copied.cues[0].text = "Changed cue"
    assert.strictEqual(result[0].rows[0].links.length, 1, "Source row links not mutated")
    assert.strictEqual(result[0].rows[0].cues[0].text, "Keep elbows at 45 deg", "Source row cues not mutated")

    console.log("✔ PASS: (1) Copy appends to end of target day, new id, no group, deep cloned, source unchanged")
  }

  // 2. Unknown ids (unknown fromDayId, unknown toDayId, unknown rowId, or same day) return days unchanged
  {
    const days = makeDays()
    const snapshot = structuredClone(days)

    const resUnknownFrom = copyRowToDay(days, "unknown-day", "r1", "d2", "id1")
    assert.deepStrictEqual(resUnknownFrom, snapshot, "Unknown fromDayId returns days unchanged")

    const resUnknownTo = copyRowToDay(days, "d1", "r1", "unknown-day", "id2")
    assert.deepStrictEqual(resUnknownTo, snapshot, "Unknown toDayId returns days unchanged")

    const resUnknownRow = copyRowToDay(days, "d1", "unknown-row", "d2", "id3")
    assert.deepStrictEqual(resUnknownRow, snapshot, "Unknown rowId returns days unchanged")

    const resSameDay = copyRowToDay(days, "d1", "r1", "d1", "id4")
    assert.deepStrictEqual(resSameDay, snapshot, "Same fromDayId and toDayId returns days unchanged")

    console.log("✔ PASS: (2) Unknown ids and same-day return days unchanged")
  }

  console.log("\nALL WORKOUT COPY TESTS PASSED!")
}

runTests()
