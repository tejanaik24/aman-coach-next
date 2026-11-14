import assert from "node:assert"
import { normalizeMealOptions, copyItemsToMeal } from "../src/lib/plan/meal-options.ts"

function runTests() {
  console.log("=== Testing Diet Meal Options Normalization & Copy ===")

  // (a) Option1 + OR + Option2, delete Option2 -> no tag, no OR banner
  {
    const initialRows = [
      { id: "m1", type: "meal", label: "MEAL 1", sub: "", option: "Option 1", items: [{ text: "Eggs" }], supplements: [] },
      { id: "b-or", type: "banner", label: "*OR (Either Complete Option 1 OR Complete Option 2)*", sub: "", option: "", items: [], supplements: [] },
      { id: "m2", type: "meal", label: "MEAL 1", sub: "", option: "Option 2", items: [{ text: "Tofu" }], supplements: [] },
    ]
    // User deletes Option 2 (m2):
    const rowsAfterDelete = initialRows.filter((r) => r.id !== "m2")
    const normalized = normalizeMealOptions(rowsAfterDelete)

    assert.strictEqual(normalized.length, 1, "Should only have 1 row left (the meal)")
    assert.strictEqual(normalized[0].id, "m1", "Remaining meal is m1")
    assert.strictEqual(normalized[0].option, "", "Option tag should be cleared")
    assert.strictEqual(normalized[0].label, "MEAL 1", "Label is preserved")
    console.log("✔ PASS: (a) Option1+OR+Option2, delete Option2 -> no tag, no OR banner")
  }

  // (b) 3 options delete the middle -> Option 1, Option 2, banner says "Option 1 OR Complete Option 2"
  {
    const initialRows = [
      { id: "m1", type: "meal", label: "MEAL 3", sub: "Lunch", option: "Option 1", items: [{ text: "Chicken" }], supplements: [] },
      { id: "b-or1", type: "banner", label: "*OR (Either Complete Option 1 OR Complete Option 2 OR Complete Option 3)*", sub: "", option: "", items: [], supplements: [] },
      { id: "m2", type: "meal", label: "MEAL 3", sub: "Lunch", option: "Option 2", items: [{ text: "Fish" }], supplements: [] },
      { id: "b-or2", type: "banner", label: "*OR (Either Complete Option 1 OR Complete Option 2 OR Complete Option 3)*", sub: "", option: "", items: [], supplements: [] },
      { id: "m3", type: "meal", label: "MEAL 3", sub: "Lunch", option: "Option 3", items: [{ text: "Paneer" }], supplements: [] },
    ]
    // User deletes the middle option (m2):
    const rowsAfterDelete = initialRows.filter((r) => r.id !== "m2")
    const normalized = normalizeMealOptions(rowsAfterDelete)

    assert.strictEqual(normalized.length, 3, "Should have m1, 1 OR banner, and m3")
    assert.strictEqual(normalized[0].id, "m1")
    assert.strictEqual(normalized[0].option, "Option 1")
    assert.strictEqual(normalized[1].type, "banner")
    assert.strictEqual(normalized[1].label, "*OR (Either Complete Option 1 OR Complete Option 2)*")
    assert.strictEqual(normalized[2].id, "m3")
    assert.strictEqual(normalized[2].option, "Option 2", "Option 3 renumbered to Option 2")
    console.log("✔ PASS: (b) 3 options delete middle -> Option 1, Option 2, banner updated to 2 options")
  }

  // (c) A normal red note banner is kept
  {
    const initialRows = [
      { id: "m1", type: "meal", label: "MEAL 2", sub: "", option: "Option 1", items: [{ text: "Oats" }], supplements: [] },
      { id: "b-or", type: "banner", label: "*OR (Either Complete Option 1 OR Complete Option 2)*", sub: "", option: "", items: [], supplements: [] },
      { id: "b-note", type: "banner", label: "*Important: Drink 1L water before noon*", sub: "", option: "", items: [], supplements: [] },
      { id: "m2", type: "meal", label: "MEAL 2", sub: "", option: "Option 2", items: [{ text: "Poha" }], supplements: [] },
    ]
    // User deletes Option 2 (m2):
    const rowsAfterDelete = initialRows.filter((r) => r.id !== "m2")
    const normalized = normalizeMealOptions(rowsAfterDelete)

    assert.strictEqual(normalized.length, 2, "Should have m1 and the normal note banner")
    assert.strictEqual(normalized[0].id, "m1")
    assert.strictEqual(normalized[0].option, "", "Option tag cleared")
    assert.strictEqual(normalized[1].id, "b-note", "Normal note banner kept")
    assert.strictEqual(normalized[1].label, "*Important: Drink 1L water before noon*")
    console.log("✔ PASS: (c) normal red note banner is kept")
  }

  // Copy Assert 1: Copy 1 food item from Meal 1 to Meal 4
  {
    const rows = [
      { id: "m1", type: "meal", label: "MEAL 1", sub: "Breakfast", option: "", items: [{ text: "200 g vegetables" }, { text: "4 egg whites" }], supplements: [] },
      { id: "m4", type: "meal", label: "MEAL 4", sub: "Dinner", option: "", items: [{ text: "150 g chicken" }], supplements: [] },
    ]

    const updated = copyItemsToMeal(rows, "m1", 0, "m4")
    assert.strictEqual(updated.find((r) => r.id === "m1").items.length, 2, "Meal 1 items unchanged")
    const m4 = updated.find((r) => r.id === "m4")
    assert.strictEqual(m4.items.length, 2, "Meal 4 received the copied item")
    assert.strictEqual(m4.items[1].text, "200 g vegetables", "Appended 200 g vegetables")
    assert.strictEqual(m4.label, "MEAL 4", "Target meal name preserved")
    assert.strictEqual(m4.sub, "Dinner", "Target meal time preserved")
    console.log("✔ PASS: Copy Assert 1 (copy single item to another meal)")
  }

  // Copy Assert 2: Copy whole meal (all items + supplements) from Meal 1 to Meal 2
  {
    const rows = [
      {
        id: "m1",
        type: "meal",
        label: "MEAL 1",
        sub: "Breakfast",
        option: "",
        items: [{ text: "Oats 50g" }, { text: "Almonds 10g" }],
        supplements: [{ text: "1 Fish Oil" }, { text: "1 Multivitamin" }],
      },
      {
        id: "m2",
        type: "meal",
        label: "MEAL 2",
        sub: "Snack",
        option: "",
        items: [{ text: "Green Tea" }],
        supplements: [],
      },
    ]

    const updated = copyItemsToMeal(rows, "m1", "all", "m2")
    const m2 = updated.find((r) => r.id === "m2")
    assert.strictEqual(m2.items.length, 3, "Meal 2 has initial item + 2 copied items")
    assert.strictEqual(m2.items[0].text, "Green Tea")
    assert.strictEqual(m2.items[1].text, "Oats 50g")
    assert.strictEqual(m2.items[2].text, "Almonds 10g")
    assert.strictEqual(m2.supplements.length, 2, "Meal 2 received 2 copied supplements")
    assert.strictEqual(m2.supplements[0].text, "1 Fish Oil")
    assert.strictEqual(m2.supplements[1].text, "1 Multivitamin")
    assert.strictEqual(m2.label, "MEAL 2", "Target meal name preserved")
    assert.strictEqual(m2.sub, "Snack", "Target meal time preserved")
    console.log("✔ PASS: Copy Assert 2 (copy whole meal all items + supplements)")
  }

  console.log("\nALL MEAL OPTIONS & COPY TESTS PASSED!")
}

runTests()
