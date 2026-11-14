import assert from "node:assert"
import { finalAmount, amountDue } from "../src/lib/fee-math.ts"

/**
 * Pure decision logic matching reconcileFeeRows in src/lib/server/payment-target.ts
 */
export async function reconcileFeeRows(rows, fetchOrder, fetchPayments, markPaid) {
  let markedCount = 0
  for (const row of rows.slice(0, 20)) {
    try {
      if (row.status === "paid" || !row.razorpay_order_id) continue
      const order = await fetchOrder(row.razorpay_order_id)
      if (order.status === "paid") {
        const expectedPaise = Math.round(amountDue(row) * 100)
        if (Number(order.amount) === expectedPaise) {
          const payments = await fetchPayments(row.razorpay_order_id)
          const captured = payments.items?.find((p) => p.status === "captured")
          const paymentId = captured?.id || `pay_${row.razorpay_order_id}`
          const target = {
            id: row.id,
            kind: "fee",
            clientId: row.client_id,
            amount: amountDue(row),
            fullAmount: finalAmount(row),
            status: row.status,
            razorpayOrderId: row.razorpay_order_id,
          }
          const success = await markPaid(target, row.razorpay_order_id, paymentId)
          if (success) markedCount++
        }
      }
    } catch (err) {
      console.error(`Error reconciling fee ${row.id}:`, err?.message || err)
    }
  }
  return markedCount
}

async function runTests() {
  console.log("=== Testing Razorpay Fee Reconciliation ===")

  // 1. Paid order -> marked once
  {
    const fakeDb = [
      { id: "fee-1", client_id: "c-1", amount: 20000, amount_paid: 0, status: "pending", razorpay_order_id: "order_paid_123" },
    ]
    const markedCalls = []
    const fakeOrders = {
      order_paid_123: { id: "order_paid_123", status: "paid", amount: 2000000 },
    }
    const fakePayments = {
      order_paid_123: { items: [{ id: "pay_xyz", status: "captured" }] },
    }

    const markedCount = await reconcileFeeRows(
      fakeDb,
      async (orderId) => fakeOrders[orderId],
      async (orderId) => fakePayments[orderId],
      async (target, orderId, paymentId) => {
        markedCalls.push({ target, orderId, paymentId })
        return true
      }
    )

    assert.strictEqual(markedCount, 1, "Should report 1 fee marked paid")
    assert.strictEqual(markedCalls.length, 1, "Should call markPaid once")
    assert.strictEqual(markedCalls[0].target.id, "fee-1")
    assert.strictEqual(markedCalls[0].orderId, "order_paid_123")
    assert.strictEqual(markedCalls[0].paymentId, "pay_xyz")
    console.log("✔ PASS: paid order -> marked once")
  }

  // 2. Unpaid order -> not marked
  {
    const fakeDb = [
      { id: "fee-2", client_id: "c-2", amount: 15000, amount_paid: 0, status: "pending", razorpay_order_id: "order_attempted_456" },
    ]
    const markedCalls = []
    const fakeOrders = {
      order_attempted_456: { id: "order_attempted_456", status: "attempted", amount: 1500000 },
    }

    const markedCount = await reconcileFeeRows(
      fakeDb,
      async (orderId) => fakeOrders[orderId],
      async (orderId) => ({ items: [] }),
      async (target, orderId, paymentId) => {
        markedCalls.push({ target, orderId, paymentId })
        return true
      }
    )

    assert.strictEqual(markedCount, 0, "Should report 0 fees marked paid for unpaid order")
    assert.strictEqual(markedCalls.length, 0, "markPaid should not be called")
    console.log("✔ PASS: unpaid order -> not marked")
  }

  // 3. Wrong amount -> not marked
  {
    const fakeDb = [
      { id: "fee-3", client_id: "c-3", amount: 25000, amount_paid: 0, status: "pending", razorpay_order_id: "order_wrong_amt" },
    ]
    const markedCalls = []
    const fakeOrders = {
      order_wrong_amt: { id: "order_wrong_amt", status: "paid", amount: 1000000 }, // 10,000 instead of 25,000
    }

    const markedCount = await reconcileFeeRows(
      fakeDb,
      async (orderId) => fakeOrders[orderId],
      async (orderId) => ({ items: [{ id: "pay_bad", status: "captured" }] }),
      async (target, orderId, paymentId) => {
        markedCalls.push({ target, orderId, paymentId })
        return true
      }
    )

    assert.strictEqual(markedCount, 0, "Should report 0 fees marked for mismatched amount")
    assert.strictEqual(markedCalls.length, 0, "markPaid should not be called for mismatched amount")
    console.log("✔ PASS: wrong amount -> not marked")
  }

  // 4. One throwing fee doesn't stop the next
  {
    const fakeDb = [
      { id: "fee-err", client_id: "c-err", amount: 5000, amount_paid: 0, status: "pending", razorpay_order_id: "order_crash" },
      { id: "fee-good", client_id: "c-good", amount: 8000, amount_paid: 0, status: "pending", razorpay_order_id: "order_good" },
    ]
    const markedCalls = []
    const fakeOrders = {
      order_good: { id: "order_good", status: "paid", amount: 800000 },
    }
    const fakePayments = {
      order_good: { items: [{ id: "pay_good", status: "captured" }] },
    }

    const markedCount = await reconcileFeeRows(
      fakeDb,
      async (orderId) => {
        if (orderId === "order_crash") throw new Error("Razorpay network timeout")
        return fakeOrders[orderId]
      },
      async (orderId) => fakePayments[orderId],
      async (target, orderId, paymentId) => {
        markedCalls.push({ target, orderId, paymentId })
        return true
      }
    )

    assert.strictEqual(markedCount, 1, "Should successfully reconcile second fee despite first one throwing")
    assert.strictEqual(markedCalls.length, 1, "markPaid should be called for the good fee")
    assert.strictEqual(markedCalls[0].target.id, "fee-good")
    console.log("✔ PASS: one throwing fee doesn't stop the next")
  }

  console.log("\nALL RECONCILE TESTS PASSED!")
}

runTests().catch((err) => {
  console.error("Test failed:", err)
  process.exit(1)
})
