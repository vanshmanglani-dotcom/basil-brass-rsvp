import test from "node:test"; import assert from "node:assert";
import { ruleParse, cleanReply } from "../lib/parse.js";
const c = (t) => ruleParse(t);
test("rules", () => {
  assert.equal(c("Yes, will bring my wife").intent, "yes"); assert.equal(c("Yes, will bring my wife").plus_ones, 1);
  assert.equal(c("maybe, let me check").intent, "maybe");
  assert.equal(c("Sorry, I can't make it").intent, "no");
  assert.equal(c("Not coming").intent, "no");
  assert.equal(c("Count me in! Bringing 2 kids. I'm vegetarian").plus_ones, 2);
  assert.deepEqual(c("Count me in! Bringing 2 kids. I'm vegetarian").dietary.map(d=>d.label), ["vegetarian"]);
  assert.equal(c("Please stop emailing me").stop_emails, true);
  assert.equal(c("Yes, just me").plus_ones, 0);
  assert.equal(c("We are 4, see you there").plus_ones, 3);
  assert.equal(c("what time does it start?").intent, "unclear");
  assert.equal(cleanReply("Yes coming\n\nOn Mon, 1 Dec 2026 at 10:00, X <x@y.com> wrote:\n> Will you come?"), "Yes coming");
});
test("groups", () => {
  assert.equal(ruleParse("Yes! I will bring my husband and 2 kids").plus_ones, 3);
  assert.equal(ruleParse("yes coming with my wife").plus_ones, 1);
  assert.equal(ruleParse("Yes, +2").plus_ones, 2);
});
